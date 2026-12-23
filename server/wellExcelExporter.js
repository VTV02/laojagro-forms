import JSZip from 'jszip';
import { WELL_MONITOR_TEMPLATE_BASE64 } from './templates/wellMonitorBase64.js';

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Columns for Wells 1..9 in Table 1:
// Well 1: B (meter), C (consumption)
// Well 2: D, E ... Well 9: R, S
const WELL_METER_COLS = ['B', 'D', 'F', 'H', 'J', 'L', 'N', 'P', 'R'];
const WELL_CONS_COLS = ['C', 'E', 'G', 'I', 'K', 'M', 'O', 'Q', 'S'];
// Columns for Wells 1..9 in Table 2 (Row 41 merged pairs A41:B41 .. Q41:R41):
const WELL_LEVEL_COLS = ['A', 'C', 'E', 'G', 'I', 'K', 'M', 'O', 'Q'];

/**
 * Replaces a single cell tag `<c r="REF" .../>` or `<c r="REF" ...>...</c>` inside sheet XML,
 * preserving its exact original style `s="..."` attribute so borders, yellow/blue fills,
 * fonts and alignments stay 100% identical to the official company Excel template.
 */
function patchCellXml(sheetXml, ref, { type = 'empty', value = null, formula = null } = {}) {
  const re = new RegExp(`<c\\s+r="${ref}"([^>]*?)(?:\\/>|>[\\s\\S]*?<\\/c>)`);
  return sheetXml.replace(re, (_match, rawAttrs) => {
    const sMatch = rawAttrs.match(/\bs="(\d+)"/);
    const styleAttr = sMatch ? ` s="${sMatch[1]}"` : '';

    if (type === 'empty' || (value === null && !formula)) {
      return `<c r="${ref}"${styleAttr}/>`;
    }

    if (type === 'str') {
      const text = escapeXml(value);
      const needsPreserve = /^\s|\s$|\n/.test(String(value));
      return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t${needsPreserve ? ' xml:space="preserve"' : ''}>${text}</t></is></c>`;
    }

    // Numeric cell (with optional formula + cached value so Excel, Numbers & WPS all display immediately)
    const numVal = Number(value);
    if (!Number.isFinite(numVal)) {
      return `<c r="${ref}"${styleAttr}/>`;
    }
    if (formula) {
      return `<c r="${ref}"${styleAttr}><f>${escapeXml(formula)}</f><v>${numVal}</v></c>`;
    }
    return `<c r="${ref}"${styleAttr}><v>${numVal}</v></c>`;
  });
}

/**
 * Generates an official-template .xlsx buffer for Well Monitoring (Phiếu theo dõi vận hành hệ giếng khoan)
 * for a computed monthly ledger returned by `computeWellMonthLedger`.
 */
export async function generateWellMonitorExcel(ledger) {
  const templateBuffer = Buffer.from(WELL_MONITOR_TEMPLATE_BASE64, 'base64');
  const zip = await JSZip.loadAsync(templateBuffer);

  let sheetXml = await zip.file('xl/worksheets/sheet1.xml').async('string');

  const monthStr = String(ledger.month).padStart(2, '0');
  const yearStr = String(ledger.year);

  // 1. Update Row 2 dynamic bilingual Month / Year title (preserving original A2 style s="23")
  const titleText =
    `PHIẾU THEO DÕI VẬN HÀNH HỆ GIẾNG KHOAN THÁNG ${monthStr}/${yearStr}\r\n` +
    `ໃບຕິດຕາມໃຊ້ງານລະບົບນ້ຳບາດານປະຈຳເດືອນ ${monthStr}/${yearStr}`;
  sheetXml = patchCellXml(sheetXml, 'A2', { type: 'str', value: titleText });

  // 2. Populate Row 6 (Opening meter baseline from end of previous month)
  for (let i = 0; i < 9; i++) {
    const k = String(i + 1);
    const val = ledger.openingMeters?.[k];
    if (val !== null && val !== undefined) {
      sheetXml = patchCellXml(sheetXml, `${WELL_METER_COLS[i]}6`, { type: 'num', value: val });
    }
  }

  // 3. Populate Rows 7..37 (Days 1..31)
  const dayMap = new Map();
  for (const d of ledger.days || []) {
    dayMap.set(d.day, d);
  }

  let lastOperatorKey = '';

  for (let dayNum = 1; dayNum <= 31; dayNum++) {
    const rowNum = 6 + dayNum;
    const d = dayMap.get(dayNum);
    if (!d) continue;

    // 9 Wells: meter reading + consumption (with exact Excel formula + cached value!)
    for (let i = 0; i < 9; i++) {
      const k = String(i + 1);
      const mCol = WELL_METER_COLS[i];
      const cCol = WELL_CONS_COLS[i];
      const meterVal = d.meters?.[k];
      const consVal = d.consumptions?.[k];
      const prevRow = d.prevRows?.[k];
      const resetObj = d.resets?.[k];

      if (meterVal !== null && meterVal !== undefined) {
        sheetXml = patchCellXml(sheetXml, `${mCol}${rowNum}`, { type: 'num', value: meterVal });
      }

      if (consVal !== null && consVal !== undefined) {
        let formula = null;
        if (resetObj && resetObj.enabled !== false) {
          if (resetObj.old_final !== null && resetObj.old_final !== undefined && prevRow) {
            formula = `(${Number(resetObj.old_final)}-${mCol}${prevRow})+${mCol}${rowNum}`;
          } else {
            formula = `${mCol}${rowNum}`;
          }
        } else if (prevRow) {
          formula = `${mCol}${rowNum}-${mCol}${prevRow}`;
        }
        sheetXml = patchCellXml(sheetXml, `${cCol}${rowNum}`, {
          type: 'num',
          value: consVal,
          formula,
        });
      }
    }

    // Column T: Daily Total Consumption (SUM of 9 yellow columns)
    if (d.totalConsumption !== null && d.totalConsumption !== undefined) {
      const sumFormula = WELL_CONS_COLS.map((c) => `${c}${rowNum}`).join('+');
      sheetXml = patchCellXml(sheetXml, `T${rowNum}`, {
        type: 'num',
        value: d.totalConsumption,
        formula: sumFormula,
      });
    }

    // Column U: Monthly Cumulative (SUM($T$7:T{rowNum}))
    if (d.cumulative !== null && d.cumulative !== undefined) {
      sheetXml = patchCellXml(sheetXml, `U${rowNum}`, {
        type: 'num',
        value: d.cumulative,
        formula: `SUM($T$7:T${rowNum})`,
      });
    }

    // Column V: Nhân viên thực hiện
    // 1. Deduplicate same person within the same day (e.g. saved 9 wells one-by-one)
    // 2. If multiple DIFFERENT people contributed on the same day, put each on its own line
    // 3. If consecutive days are done by the exact same operator(s), only write once
    const rawParts = String(d.operator_name || '')
      .split(/[,\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seenDay = new Set();
    const uniqueDayOps = [];
    for (const p of rawParts) {
      const k = p.toLowerCase();
      if (seenDay.has(k)) continue;
      seenDay.add(k);
      uniqueDayOps.push(p);
    }
    if (uniqueDayOps.length > 0) {
      const opKey = uniqueDayOps.map((s) => s.toLowerCase()).join('|');
      if (opKey !== lastOperatorKey) {
        sheetXml = patchCellXml(sheetXml, `V${rowNum}`, {
          type: 'str',
          value: uniqueDayOps.join('\r\n'),
        });
        lastOperatorKey = opKey;
      }
    }
  }

  // 4. Populate Row 41 (Table 2: Monthly Day-01 Water Level in meters for Wells 1..9)
  for (let i = 0; i < 9; i++) {
    const k = String(i + 1);
    const lvl = ledger.waterLevels?.[k];
    if (lvl !== null && lvl !== undefined) {
      sheetXml = patchCellXml(sheetXml, `${WELL_LEVEL_COLS[i]}41`, {
        type: 'num',
        value: lvl,
      });
    }
  }

  zip.file('xl/worksheets/sheet1.xml', sheetXml);

  // Force Excel to trust cached values cleanly while keeping formulas live
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

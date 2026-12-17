import JSZip from 'jszip';
import { TEMPLATE_BASE64 } from './templates/gLjTc08F1Base64.js';

function colToLetter(n) {
  let s = '';
  let num = n;
  while (num > 0) {
    const rem = (num - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    num = Math.floor((num - 1) / 26);
  }
  return s;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatExportDate(isoDate, dateFormat = 'dd/mm/yy') {
  if (!isoDate) return '';
  const trimmed = String(isoDate).trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return trimmed;
  const [, yyyy, mm, dd] = match;
  if (dateFormat === 'dd/mm/yyyy') {
    return `${dd}/${mm}/${yyyy}`;
  }
  return `${dd}/${mm}/${yyyy.slice(-2)}`;
}

function formatWhiteMold(val, moldFormat = 'both') {
  if (val !== 'yes') return '';
  if (moldFormat === 'lo') return 'ມີ';
  if (moldFormat === 'vi') return 'Có';
  return 'ມີ / Có';
}

function getBatchTemps(batch, phaseIdx) {
  if (!batch) return [];
  const arrKey = `t${phaseIdx}_temps`;
  if (Array.isArray(batch[arrKey])) return batch[arrKey];
  const maxFixed = phaseIdx === 2 ? 5 : 6;
  const arr = [];
  for (let d = 1; d <= maxFixed; d++) {
    arr.push(batch[`t${phaseIdx}_d${d}`] ?? null);
  }
  while (arr.length > 0 && (arr[arr.length - 1] === null || arr[arr.length - 1] === undefined)) {
    arr.pop();
  }
  return arr;
}

/**
 * Computes dynamic column geometry:
 * Default template has 6 / 6 / 5 days (25 columns A..Y).
 * If any batch has >6 days in phase 1 or 2, or >5 days in phase 3,
 * automatically expands columns and recalculates merges, widths, Print_Area, and Drawing Box anchor.
 */
function computeLayout(batches) {
  let p0Days = 6;
  let p1Days = 6;
  let p2Days = 5;

  for (const b of batches) {
    p0Days = Math.max(p0Days, getBatchTemps(b, 0).length);
    p1Days = Math.max(p1Days, getBatchTemps(b, 1).length);
    p2Days = Math.max(p2Days, getBatchTemps(b, 2).length);
  }

  const sttCol = 1;
  const startCol = 2;
  const p0Start = 3;
  const p0End = p0Start + p0Days - 1;
  const turn1Col = p0End + 1;
  const p1Start = turn1Col + 1;
  const p1End = p1Start + p1Days - 1;
  const moldCol = p1End + 1;
  const turn2Col = moldCol + 1;
  const p2Start = turn2Col + 1;
  const p2End = p2Start + p2Days - 1;
  const turn3Col = p2End + 1;
  const outputCol = turn3Col + 1;
  const notesCol = outputCol + 1;
  const totalCols = notesCol;

  return {
    p0Days, p1Days, p2Days,
    sttCol, startCol,
    p0Start, p0End,
    turn1Col,
    p1Start, p1End,
    moldCol, turn2Col,
    p2Start, p2End,
    turn3Col, outputCol, notesCol,
    totalCols,
    extraCols: totalCols - 25,
  };
}

function buildCellXml(colIdx, rowNum, styleId, rawVal, forceString = false) {
  const ref = `${colToLetter(colIdx)}${rowNum}`;
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    return `<c r="${ref}" s="${styleId}"/>`;
  }
  if (!forceString && typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    return `<c r="${ref}" s="${styleId}"><v>${rawVal}</v></c>`;
  }
  const str = String(rawVal);
  if (!forceString && /^-?\d+(\.\d+)?$/.test(str.trim())) {
    return `<c r="${ref}" s="${styleId}"><v>${Number(str.trim())}</v></c>`;
  }
  const preserve = /^\s|\s$|\n/.test(str) ? ' xml:space="preserve"' : '';
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t${preserve}>${escapeXml(str)}</t></is></c>`;
}

function buildColsXml(L) {
  return [
    `<col min="${L.sttCol}" max="${L.sttCol}" width="6.5703125" style="1" customWidth="1"/>`,
    `<col min="${L.startCol}" max="${L.startCol}" width="11.140625" style="3" customWidth="1"/>`,
    `<col min="${L.p0Start}" max="${L.p0End}" width="9.42578125" style="1" customWidth="1"/>`,
    `<col min="${L.turn1Col}" max="${L.turn1Col}" width="12.140625" style="2" customWidth="1"/>`,
    `<col min="${L.p1Start}" max="${L.p1End}" width="8.42578125" style="1" customWidth="1"/>`,
    `<col min="${L.moldCol}" max="${L.moldCol}" width="15.42578125" style="1" customWidth="1"/>`,
    `<col min="${L.turn2Col}" max="${L.turn2Col}" width="12.7109375" style="2" customWidth="1"/>`,
    `<col min="${L.p2Start}" max="${L.p2End}" width="9" style="1" customWidth="1"/>`,
    `<col min="${L.turn3Col}" max="${L.turn3Col}" width="16.5703125" style="1" customWidth="1"/>`,
    `<col min="${L.outputCol}" max="${L.outputCol}" width="24.28515625" style="1" customWidth="1"/>`,
    `<col min="${L.notesCol}" max="${L.notesCol}" width="32.42578125" style="1" customWidth="1"/>`,
    `<col min="${L.totalCols + 1}" max="16384" width="9.140625" style="1"/>`,
  ].join('');
}

function buildHeaderRowsXml(L) {
  const spans = `1:${L.totalCols}`;

  // Row 1 (logo & top-right textbox spacer)
  const row1 = `<row r="1" spans="${spans}" s="6" customFormat="1" ht="47.25" customHeight="1" x14ac:dyDescent="0.25"><c r="A1" s="14"/><c r="B1" s="7"/><c r="${colToLetter(L.turn1Col)}1" s="8"/><c r="${colToLetter(L.turn2Col)}1" s="8"/></row>`;

  // Row 2: Company Name A2 .. (notesCol - 3)
  const r2End = L.notesCol - 3;
  const r2Cells = [];
  for (let c = 1; c <= L.totalCols; c++) {
    const ref = `${colToLetter(c)}2`;
    if (c === 1) r2Cells.push(`<c r="${ref}" s="28" t="s"><v>0</v></c>`);
    else if (c <= r2End) r2Cells.push(`<c r="${ref}" s="28"/>`);
    else r2Cells.push(`<c r="${ref}" s="17"/>`);
  }
  const row2 = `<row r="2" spans="${spans}" s="6" customFormat="1" ht="20.25" customHeight="1" x14ac:dyDescent="0.25">${r2Cells.join('')}</row>`;

  // Row 3: Form Title A3 .. (notesCol - 1)
  const r3End = L.notesCol - 1;
  const r3Cells = [];
  for (let c = 1; c <= L.totalCols; c++) {
    const ref = `${colToLetter(c)}3`;
    if (c === 1) r3Cells.push(`<c r="${ref}" s="37" t="s"><v>1</v></c>`);
    else if (c <= r3End) r3Cells.push(`<c r="${ref}" s="37"/>`);
    else r3Cells.push(`<c r="${ref}" s="17"/>`);
  }
  const row3 = `<row r="3" spans="${spans}" ht="21.75" customHeight="1" x14ac:dyDescent="0.25">${r3Cells.join('')}</row>`;

  // Row 4: (NĂM/ປີ: YYYY) A4 .. (notesCol - 1)
  const r4Cells = [];
  for (let c = 1; c <= L.totalCols; c++) {
    const ref = `${colToLetter(c)}4`;
    if (c === 1) r4Cells.push(`<c r="${ref}" s="38" t="s"><v>26</v></c>`);
    else if (c <= r3End) r4Cells.push(`<c r="${ref}" s="38"/>`);
    else r4Cells.push(`<c r="${ref}" s="17"/>`);
  }
  const row4 = `<row r="4" spans="${spans}" ht="20.25" x14ac:dyDescent="0.5">${r4Cells.join('')}</row>`;

  // Row 5: Main Group Headers
  const r5Cells = [];
  for (let c = 1; c <= L.totalCols; c++) {
    const ref = `${colToLetter(c)}5`;
    if (c === L.sttCol) r5Cells.push(`<c r="${ref}" s="30" t="s"><v>2</v></c>`);
    else if (c === L.startCol) r5Cells.push(`<c r="${ref}" s="31" t="s"><v>3</v></c>`);
    else if (c === L.p0Start) r5Cells.push(`<c r="${ref}" s="32" t="s"><v>4</v></c>`);
    else if (c > L.p0Start && c < L.p0End) r5Cells.push(`<c r="${ref}" s="33"/>`);
    else if (c === L.p0End) r5Cells.push(`<c r="${ref}" s="34"/>`);
    else if (c === L.turn1Col) r5Cells.push(`<c r="${ref}" s="29" t="s"><v>5</v></c>`);
    else if (c === L.p1Start) r5Cells.push(`<c r="${ref}" s="32" t="s"><v>6</v></c>`);
    else if (c > L.p1Start && c < L.p1End) r5Cells.push(`<c r="${ref}" s="33"/>`);
    else if (c === L.p1End) r5Cells.push(`<c r="${ref}" s="34"/>`);
    else if (c === L.moldCol) r5Cells.push(`<c r="${ref}" s="39" t="s"><v>7</v></c>`);
    else if (c === L.turn2Col) r5Cells.push(`<c r="${ref}" s="29" t="s"><v>8</v></c>`);
    else if (c === L.p2Start) r5Cells.push(`<c r="${ref}" s="29" t="s"><v>9</v></c>`);
    else if (c > L.p2Start && c <= L.p2End) r5Cells.push(`<c r="${ref}" s="29"/>`);
    else if (c === L.turn3Col) {
      r5Cells.push(`<c r="${ref}" s="29" t="inlineStr"><is><t xml:space="preserve">ວັນທີສຳເລັດ/\nNgày hoàn thành\n(dd/mm/yy)</t></is></c>`);
    } else if (c === L.outputCol) {
      r5Cells.push(`<c r="${ref}" s="29" t="inlineStr"><is><t xml:space="preserve">ປະລິມານຝຸ່ນສົດ\nKhối lượng phân tươi\n(tấn)</t></is></c>`);
    } else if (c === L.notesCol) r5Cells.push(`<c r="${ref}" s="29" t="s"><v>12</v></c>`);
  }
  const row5 = `<row r="5" spans="${spans}" s="10" customFormat="1" ht="84.75" customHeight="1" x14ac:dyDescent="0.25">${r5Cells.join('')}</row>`;

  // Row 6: Sub-day Headers (Ngày 1..p0Days, Ngày 1..p1Days, Ngày 1..p2Days)
  const r6Cells = [];
  for (let c = 1; c <= L.totalCols; c++) {
    const ref = `${colToLetter(c)}6`;
    if (c === L.sttCol) r6Cells.push(`<c r="${ref}" s="29"/>`);
    else if (c === L.startCol) r6Cells.push(`<c r="${ref}" s="31"/>`);
    else if (c >= L.p0Start && c <= L.p0End) {
      const d = c - L.p0Start + 1;
      if (d <= 6) r6Cells.push(`<c r="${ref}" s="19" t="s"><v>${12 + d}</v></c>`);
      else r6Cells.push(`<c r="${ref}" s="19" t="inlineStr"><is><t>ມື້/Ngày ${d}</t></is></c>`);
    } else if (c === L.turn1Col) r6Cells.push(`<c r="${ref}" s="29"/>`);
    else if (c >= L.p1Start && c <= L.p1End) {
      const d = c - L.p1Start + 1;
      if (d <= 6) r6Cells.push(`<c r="${ref}" s="19" t="s"><v>${12 + d}</v></c>`);
      else r6Cells.push(`<c r="${ref}" s="19" t="inlineStr"><is><t>ມື້/Ngày ${d}</t></is></c>`);
    } else if (c === L.moldCol) r6Cells.push(`<c r="${ref}" s="40"/>`);
    else if (c === L.turn2Col) r6Cells.push(`<c r="${ref}" s="29"/>`);
    else if (c >= L.p2Start && c <= L.p2End) {
      const d = c - L.p2Start + 1;
      if (d <= 5) r6Cells.push(`<c r="${ref}" s="19" t="s"><v>${18 + d}</v></c>`);
      else r6Cells.push(`<c r="${ref}" s="19" t="inlineStr"><is><t>Ngày/ມື້ ${d}</t></is></c>`);
    } else {
      r6Cells.push(`<c r="${ref}" s="29"/>`);
    }
  }
  const row6 = `<row r="6" spans="${spans}" s="10" customFormat="1" ht="86.25" customHeight="1" x14ac:dyDescent="0.25">${r6Cells.join('')}</row>`;

  return row1 + row2 + row3 + row4 + row5 + row6;
}

function buildDataRowXml(rowNum, stt, batch, isLastRow, L, options) {
  const rowStyle = isLastRow ? '5' : '10';
  const { dateFormat = 'dd/mm/yy', moldFormat = 'both' } = options;

  const t0 = getBatchTemps(batch, 0);
  const t1 = getBatchTemps(batch, 1);
  const t2 = getBatchTemps(batch, 2);

  const cells = [];
  for (let c = 1; c <= L.totalCols; c++) {
    let styleId = isLastRow ? '22' : '19';
    let val = null;
    let forceString = false;

    if (c === L.sttCol) {
      styleId = '19';
      val = stt;
    } else if (c === L.startCol) {
      styleId = isLastRow ? '21' : '18';
      val = batch ? formatExportDate(batch.start_date, dateFormat) : null;
      forceString = true;
    } else if (c >= L.p0Start && c <= L.p0End) {
      styleId = isLastRow ? '22' : '19';
      val = batch ? (t0[c - L.p0Start] ?? null) : null;
    } else if (c === L.turn1Col) {
      styleId = isLastRow ? '21' : '19';
      val = batch ? formatExportDate(batch.turn1_date, dateFormat) : null;
      forceString = true;
    } else if (c >= L.p1Start && c <= L.p1End) {
      styleId = isLastRow ? '22' : '19';
      val = batch ? (t1[c - L.p1Start] ?? null) : null;
    } else if (c === L.moldCol) {
      styleId = isLastRow ? '22' : '20';
      val = batch ? formatWhiteMold(batch.white_mold, moldFormat) : null;
      forceString = true;
    } else if (c === L.turn2Col) {
      styleId = isLastRow ? '23' : '19';
      val = batch ? formatExportDate(batch.turn2_date, dateFormat) : null;
      forceString = true;
    } else if (c >= L.p2Start && c <= L.p2End) {
      styleId = isLastRow ? '22' : '19';
      val = batch ? (t2[c - L.p2Start] ?? null) : null;
    } else if (c === L.turn3Col) {
      styleId = isLastRow ? '23' : '19';
      val = batch ? formatExportDate(batch.turn3_date, dateFormat) : null;
      forceString = true;
    } else if (c === L.outputCol) {
      styleId = isLastRow ? '24' : '19';
      val = batch ? (batch.estimated_output ?? '') : null;
    } else if (c === L.notesCol) {
      styleId = isLastRow ? '23' : '19';
      val = batch ? (batch.notes ?? '') : null;
      forceString = true;
    }

    cells.push(buildCellXml(c, rowNum, styleId, val, forceString));
  }

  return `<row r="${rowNum}" spans="1:${L.totalCols}" s="${rowStyle}" customFormat="1" ht="35.25" customHeight="1" x14ac:dyDescent="0.25">${cells.join('')}</row>`;
}

function buildFooterRowsXml(spacerRowNum, footnoteRowNum, L) {
  const spans = `1:${L.totalCols}`;
  const spacerCells = [];
  for (let c = 1; c <= L.totalCols; c++) {
    const ref = `${colToLetter(c)}${spacerRowNum}`;
    if (c === L.startCol) spacerCells.push(`<c r="${ref}" s="26"/>`);
    else if (c === L.turn1Col || c === L.turn2Col) spacerCells.push(`<c r="${ref}" s="27"/>`);
    else if (c === L.notesCol) spacerCells.push(`<c r="${ref}" s="17" t="s"><v>24</v></c>`);
    else spacerCells.push(`<c r="${ref}" s="17"/>`);
  }
  const spacerRow = `<row r="${spacerRowNum}" spans="${spans}" ht="10.5" customHeight="1" x14ac:dyDescent="0.25">${spacerCells.join('')}</row>`;

  const noteCells = [];
  for (let c = 1; c <= L.totalCols; c++) {
    const ref = `${colToLetter(c)}${footnoteRowNum}`;
    if (c === 1) noteCells.push(`<c r="${ref}" s="41" t="s"><v>25</v></c>`);
    else noteCells.push(`<c r="${ref}" s="42"/>`);
  }
  const footnoteRow = `<row r="${footnoteRowNum}" spans="${spans}" ht="114" customHeight="1" x14ac:dyDescent="0.25">${noteCells.join('')}</row>`;

  return spacerRow + footnoteRow;
}

function buildMergeCellsXml(footnoteRowNum, L) {
  const merges = [
    `A2:${colToLetter(L.notesCol - 3)}2`,
    `A3:${colToLetter(L.notesCol - 1)}3`,
    `A4:${colToLetter(L.notesCol - 1)}4`,
    `A5:A6`,
    `B5:B6`,
    `${colToLetter(L.p0Start)}5:${colToLetter(L.p0End)}5`,
    `${colToLetter(L.turn1Col)}5:${colToLetter(L.turn1Col)}6`,
    `${colToLetter(L.p1Start)}5:${colToLetter(L.p1End)}5`,
    `${colToLetter(L.moldCol)}5:${colToLetter(L.moldCol)}6`,
    `${colToLetter(L.turn2Col)}5:${colToLetter(L.turn2Col)}6`,
    `${colToLetter(L.p2Start)}5:${colToLetter(L.p2End)}5`,
    `${colToLetter(L.turn3Col)}5:${colToLetter(L.turn3Col)}6`,
    `${colToLetter(L.outputCol)}5:${colToLetter(L.outputCol)}6`,
    `${colToLetter(L.notesCol)}5:${colToLetter(L.notesCol)}6`,
    `A${footnoteRowNum}:${colToLetter(L.notesCol)}${footnoteRowNum}`,
  ];
  return `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`;
}

function populateWorksheetXml(templateSheetXml, batches, options) {
  const L = computeLayout(batches);
  const totalDataRows = Math.max(20, batches.length);
  const spacerRowNum = 7 + totalDataRows;
  const footnoteRowNum = spacerRowNum + 1;
  const lastColLetter = colToLetter(L.totalCols);

  const headerRowsXml = buildHeaderRowsXml(L);
  const dataRowsXml = [];
  for (let i = 0; i < totalDataRows; i++) {
    dataRowsXml.push(
      buildDataRowXml(7 + i, i + 1, batches[i] || null, i === totalDataRows - 1, L, options)
    );
  }
  const footerRowsXml = buildFooterRowsXml(spacerRowNum, footnoteRowNum, L);

  let xml = templateSheetXml;
  // 1. Update dimension
  xml = xml.replace(/<dimension ref="[^"]+"\/>/, `<dimension ref="A1:${lastColLetter}${footnoteRowNum}"/>`);
  // 2. Replace <cols>...</cols>
  xml = xml.replace(/<cols>[\s\S]*?<\/cols>/, `<cols>${buildColsXml(L)}</cols>`);
  // 3. Replace <sheetData>...</sheetData>
  xml = xml.replace(
    /<sheetData>[\s\S]*?<\/sheetData>/,
    `<sheetData>${headerRowsXml}${dataRowsXml.join('')}${footerRowsXml}</sheetData>`
  );
  // 4. Replace <mergeCells>...</mergeCells>
  xml = xml.replace(/<mergeCells[^>]*>[\s\S]*?<\/mergeCells>/, buildMergeCellsXml(footnoteRowNum, L));
  // 5. Ensure A4 Landscape Fit-to-1-Page-Wide so dynamic extra columns always fit cleanly on A4 landscape
  xml = xml.replace(
    /<pageSetup\s+([^>]+)\/>/,
    (full, attrs) => {
      if (L.extraCols > 0) {
        // Remove fixed scale="50" and enforce fitToWidth="1" fitToHeight="0"
        const cleaned = attrs
          .replace(/\s*scale="\d+"/, '')
          .replace(/\s*fitToWidth="\d+"/, '')
          .replace(/\s*fitToHeight="\d+"/, '');
        return `<pageSetup ${cleaned.trim()} fitToWidth="1" fitToHeight="0"/>`;
      }
      return full;
    }
  );

  return {
    sheetXml: xml,
    printEndCol: lastColLetter,
    printEndRow: footnoteRowNum,
    extraCols: L.extraCols,
  };
}

export async function generateCompostExcel(batches, options = {}) {
  const {
    year = new Date().getFullYear(),
    formNo = '',
    effectiveDate = '14/02/2024',
    dateFormat = 'dd/mm/yy',
    moldFormat = 'both',
    pageMode = 'expand',
  } = options;

  const templateBuf = Buffer.from(TEMPLATE_BASE64, 'base64');
  const zip = await JSZip.loadAsync(templateBuf);

  let sharedStringsXml = await zip.file('xl/sharedStrings.xml').async('string');
  sharedStringsXml = sharedStringsXml.replace(
    /\(NĂM\/ປີ:\s*\d+\)/g,
    `(NĂM/ປີ: ${escapeXml(year)})`
  );
  zip.file('xl/sharedStrings.xml', sharedStringsXml);

  const baseDrawingXml = await zip.file('xl/drawings/drawing1.xml').async('string');
  const customizeDrawing = (noValue, extraCols = 0) => {
    let dXml = baseDrawingXml;
    if (effectiveDate && effectiveDate !== '14/02/2024') {
      dXml = dXml.replace(': 14/02/2024', `: ${escapeXml(effectiveDate)}`);
    }
    if (noValue && String(noValue).trim() !== '') {
      dXml = dXml.replace(
        'No.:...................................',
        `No.: ${escapeXml(String(noValue).trim())}`
      );
    }
    // Shift top-right Text Box 2 right by extraCols so it stays pinned above the last 2 columns!
    if (extraCols > 0) {
      dXml = dXml
        .replace('<xdr:from><xdr:col>23</xdr:col>', `<xdr:from><xdr:col>${23 + extraCols}</xdr:col>`)
        .replace('<xdr:to><xdr:col>24</xdr:col>', `<xdr:to><xdr:col>${24 + extraCols}</xdr:col>`);
    }
    return dXml;
  };

  const baseSheetXml = await zip.file('xl/worksheets/sheet1.xml').async('string');

  if (pageMode === 'paginate' && batches.length > 20) {
    const chunks = [];
    for (let i = 0; i < batches.length; i += 20) {
      chunks.push(batches.slice(i, i + 20));
    }

    const baseSheetRels = await zip.file('xl/worksheets/_rels/sheet1.xml.rels').async('string');
    const baseDrawingRels = await zip.file('xl/drawings/_rels/drawing1.xml.rels').async('string');
    let wbXml = await zip.file('xl/workbook.xml').async('string');
    let wbRelsXml = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    let contentTypesXml = await zip.file('[Content_Types].xml').async('string');

    const sheetEntries = [];
    const printAreas = [];

    chunks.forEach((chunk, idx) => {
      const pageNum = idx + 1;
      const sheetName = chunks.length === 1 ? 'F1' : `F1-${pageNum}`;
      const pageFormNo = formNo ? (chunks.length > 1 ? `${formNo}-${pageNum}` : formNo) : '';

      const { sheetXml, printEndCol, printEndRow, extraCols } = populateWorksheetXml(baseSheetXml, chunk, {
        dateFormat,
        moldFormat,
      });
      const drawingXml = customizeDrawing(pageFormNo, extraCols);

      if (idx === 0) {
        zip.file('xl/worksheets/sheet1.xml', sheetXml);
        zip.file('xl/drawings/drawing1.xml', drawingXml);
        sheetEntries.push(`<sheet name="${sheetName}" sheetId="4" r:id="rId1"/>`);
        printAreas.push(`<definedName name="_xlnm.Print_Area" localSheetId="0">&apos;${sheetName}&apos;!$A$1:$${printEndCol}$${printEndRow}</definedName>`);
      } else {
        const sFile = `sheet${pageNum}.xml`;
        const dFile = `drawing${pageNum}.xml`;
        const rId = `rIdPage${pageNum}`;
        const sheetXmlUnselected = sheetXml.replace('tabSelected="1" ', '').replace(/ r:id="rId1"(?=\/>)/, '');

        zip.file(`xl/worksheets/${sFile}`, sheetXmlUnselected);
        zip.file(`xl/drawings/${dFile}`, drawingXml);
        zip.file(`xl/drawings/_rels/${dFile}.rels`, baseDrawingRels);
        zip.file(
          `xl/worksheets/_rels/${sFile}.rels`,
          baseSheetRels
            .replace('drawing1.xml', dFile)
            .replace(/<Relationship[^>]+printerSettings[^>]+?\/>/g, '')
        );

        sheetEntries.push(`<sheet name="${sheetName}" sheetId="${4 + idx}" r:id="${rId}"/>`);
        printAreas.push(`<definedName name="_xlnm.Print_Area" localSheetId="${idx}">&apos;${sheetName}&apos;!$A$1:$${printEndCol}$${printEndRow}</definedName>`);

        wbRelsXml = wbRelsXml.replace(
          '</Relationships>',
          `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${sFile}"/></Relationships>`
        );
        contentTypesXml = contentTypesXml.replace(
          '</Types>',
          `<Override PartName="/xl/worksheets/${sFile}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/${dFile}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`
        );
      }
    });

    wbXml = wbXml.replace(/<sheets>[\s\S]*?<\/sheets>/, `<sheets>${sheetEntries.join('')}</sheets>`);
    wbXml = wbXml.replace(/<definedNames>[\s\S]*?<\/definedNames>/, `<definedNames>${printAreas.join('')}</definedNames>`);
    zip.file('xl/workbook.xml', wbXml);
    zip.file('xl/_rels/workbook.xml.rels', wbRelsXml);
    zip.file('[Content_Types].xml', contentTypesXml);
  } else {
    const { sheetXml, printEndCol, printEndRow, extraCols } = populateWorksheetXml(baseSheetXml, batches, {
      dateFormat,
      moldFormat,
    });
    zip.file('xl/worksheets/sheet1.xml', sheetXml);
    zip.file('xl/drawings/drawing1.xml', customizeDrawing(formNo, extraCols));

    let wbXml = await zip.file('xl/workbook.xml').async('string');
    wbXml = wbXml.replace(/\$A\$1:\$[A-Z]+\$\d+/, `$A$1:$${printEndCol}$${printEndRow}`);
    zip.file('xl/workbook.xml', wbXml);
  }

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

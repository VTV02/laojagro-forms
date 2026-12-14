import JSZip from 'jszip';

export function colToLetter(n) {
  let s = '';
  let num = n;
  while (num > 0) {
    const rem = (num - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    num = Math.floor((num - 1) / 26);
  }
  return s;
}

export function letterToCol(letters) {
  let col = 0;
  const clean = String(letters || '').toUpperCase().replace(/[^A-Z]/g, '');
  for (let i = 0; i < clean.length; i++) {
    col = col * 26 + (clean.charCodeAt(i) - 64);
  }
  return col;
}

function parseCellRef(ref) {
  const m = String(ref || '').match(/^([A-Z]+)(\d+)$/i);
  if (!m) return null;
  return { colLetter: m[1].toUpperCase(), col: letterToCol(m[1]), row: Number(m[2]) };
}

function decodeXmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanLabel(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const strings = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xml)) !== null) {
    const inner = m[1];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    let combined = '';
    while ((tm = tRe.exec(inner)) !== null) {
      combined += decodeXmlEntities(tm[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function resolveFirstSheet(workbookXml, relsXml) {
  const sheetMatch = workbookXml.match(/<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"[^>]*\/?>/i)
    || workbookXml.match(/<sheet\b[^>]*r:id="([^"]+)"[^>]*name="([^"]+)"[^>]*\/?>/i);
  if (!sheetMatch) {
    return { sheetName: 'Sheet1', sheetPath: 'xl/worksheets/sheet1.xml' };
  }
  let sheetName;
  let relId;
  if (/name="/i.test(sheetMatch[0].slice(0, sheetMatch[0].indexOf(sheetMatch[1]) + 2))) {
    sheetName = decodeXmlEntities(sheetMatch[1]);
    relId = sheetMatch[2];
  } else {
    relId = sheetMatch[1];
    sheetName = decodeXmlEntities(sheetMatch[2]);
  }

  let sheetPath = 'xl/worksheets/sheet1.xml';
  if (relsXml && relId) {
    const relRe = /<Relationship\b[^>]*>/gi;
    let rm;
    while ((rm = relRe.exec(relsXml)) !== null) {
      const tag = rm[0];
      const idM = tag.match(/Id="([^"]+)"/i);
      const tgtM = tag.match(/Target="([^"]+)"/i);
      if (idM && tgtM && idM[1] === relId) {
        let tgt = tgtM[1].replace(/^\/+/, '');
        if (!tgt.startsWith('xl/')) tgt = `xl/${tgt.replace(/^\.\.\//, '')}`;
        sheetPath = tgt;
        break;
      }
    }
  }
  return { sheetName, sheetPath };
}

function parseMergeCells(sheetXml) {
  const merges = [];
  const mergeRe = /<mergeCell\b[^>]*ref="([A-Z]+\d+):([A-Z]+\d+)"[^>]*\/?>/gi;
  let m;
  while ((m = mergeRe.exec(sheetXml)) !== null) {
    const a = parseCellRef(m[1]);
    const b = parseCellRef(m[2]);
    if (a && b) {
      merges.push({
        ref: `${m[1]}:${m[2]}`,
        r1: Math.min(a.row, b.row),
        c1: Math.min(a.col, b.col),
        r2: Math.max(a.row, b.row),
        c2: Math.max(a.col, b.col),
      });
    }
  }
  return merges;
}

function parseWorksheetCells(sheetXml, sharedStrings) {
  const rows = new Map(); // rowNum -> Map(colNum -> { val, style, ref, type })
  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(sheetXml)) !== null) {
    const rowAttrs = rm[1];
    const rMatch = rowAttrs.match(/\br="(\d+)"/);
    if (!rMatch) continue;
    const rowNum = Number(rMatch[1]);
    const rowInner = rm[2];
    const cellMap = new Map();

    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cellRe.exec(rowInner)) !== null) {
      const attrs = cm[1];
      const body = cm[2] || '';
      const refM = attrs.match(/\br="([A-Z]+\d+)"/i);
      if (!refM) continue;
      const parsed = parseCellRef(refM[1]);
      if (!parsed) continue;
      const typeM = attrs.match(/\bt="([^"]+)"/);
      const styleM = attrs.match(/\bs="(\d+)"/);
      const cellType = typeM ? typeM[1] : '';
      const styleId = styleM ? Number(styleM[1]) : null;

      let val = '';
      if (cellType === 's') {
        const vM = body.match(/<v>(\d+)<\/v>/);
        if (vM) val = sharedStrings[Number(vM[1])] ?? '';
      } else if (cellType === 'inlineStr') {
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm;
        while ((tm = tRe.exec(body)) !== null) {
          val += decodeXmlEntities(tm[1]);
        }
      } else {
        const vM = body.match(/<v>([\s\S]*?)<\/v>/);
        if (vM) val = decodeXmlEntities(vM[1]);
      }

      cellMap.set(parsed.col, {
        ref: refM[1].toUpperCase(),
        col: parsed.col,
        colLetter: parsed.colLetter,
        row: rowNum,
        val,
        style: styleId,
        type: cellType,
      });
    }

    rows.set(rowNum, { attrs: rowAttrs, cells: cellMap });
  }
  return rows;
}

function inferFieldType(label, group, subLabel, colIdx) {
  const full = `${group || ''} ${subLabel || ''} ${label || ''}`.toLowerCase();
  const cleanSelf = (subLabel || label || '').toLowerCase().trim();

  if (colIdx === 1 && /^(stt|no\.?|#|tt|số tt|ລດ\.?|ລຳດັບ)/.test(cleanSelf)) {
    return 'auto_stt';
  }
  if (/dd\/mm|ngày\s*(ủ|đảo|kiểm|nhập|xuất|bắt đầu|hoàn thành|thực hiện|lập|tạo|ghi)?\b|date|ວັນທີ|thời gian/.test(full)) {
    // Distinguish "Ngày 1", "Ngày 2" measurement subcolumns (which hold temperature/numbers) from actual dates
    if (/(ngày|day|ມື້)\s*\/?\s*(ngày|day|ມື້)?\s*\d+\b/i.test(cleanSelf) && !/dd\/mm|date|ວັນທີ/.test(cleanSelf)) {
      return 'number';
    }
    return 'date';
  }
  if (/có\s*\/?\s*không|mốc trắng|đạt\s*\/?\s*không|ok\s*\/?\s*ng|yes\s*\/?\s*no|ມີ\s*.*ບໍ່|ຫຼື\s*ບໍ່/.test(full)) {
    return 'boolean';
  }
  if (
    /nhiệt độ|°c|\(oc\)|số lượng|khối lượng|trọng lượng|sản lượng|lượng |kg\b|tấn|lít|độ ẩm|%|ph\b|tỷ lệ|chỉ số|kích thước|chiều |diện tích|tổng số|ອຸນຫະພູມ|ປະລິມານ|ນ້ຳໜັກ|ຈຳນວນ/.test(
      full
    )
  ) {
    return 'number';
  }
  return 'text';
}

function extractDrawingText(zip) {
  const texts = [];
  const promises = [];
  zip.forEach((relPath, file) => {
    if (/^xl\/drawings\/drawing\d+\.xml$/i.test(relPath)) {
      promises.push(
        file.async('string').then((xml) => {
          const tRe = /<a:t>([\s\S]*?)<\/a:t>/g;
          let m;
          const chunks = [];
          while ((m = tRe.exec(xml)) !== null) {
            chunks.push(decodeXmlEntities(m[1]));
          }
          if (chunks.length) texts.push(chunks.join(' '));
        })
      );
    }
  });
  return Promise.all(promises).then(() => texts.join('\n'));
}

export async function parseExcelTemplate(buffer, fileName = 'template.xlsx') {
  const zip = await JSZip.loadAsync(buffer);
  const workbookFile = zip.file('xl/workbook.xml');
  if (!workbookFile) {
    throw new Error('File không phải định dạng Excel .xlsx hợp lệ (thiếu xl/workbook.xml)');
  }
  const workbookXml = await workbookFile.async('string');
  const relsXml = zip.file('xl/_rels/workbook.xml.rels')
    ? await zip.file('xl/_rels/workbook.xml.rels').async('string')
    : '';
  const sharedStringsXml = zip.file('xl/sharedStrings.xml')
    ? await zip.file('xl/sharedStrings.xml').async('string')
    : '';

  const { sheetName, sheetPath } = resolveFirstSheet(workbookXml, relsXml);
  const sheetFile = zip.file(sheetPath) || zip.file('xl/worksheets/sheet1.xml');
  if (!sheetFile) {
    throw new Error('Không tìm thấy trang tính (worksheet) trong file Excel');
  }
  const actualSheetPath = sheetFile.name;
  const sheetXml = await sheetFile.async('string');
  const sharedStrings = parseSharedStrings(sharedStringsXml);
  const merges = parseMergeCells(sheetXml);
  const rows = parseWorksheetCells(sheetXml, sharedStrings);
  const drawingText = await extractDrawingText(zip);

  // Build quick lookup of cell text, resolving merges for header analysis
  const getRawVal = (r, c) => rows.get(r)?.cells.get(c)?.val ?? '';
  const getMergedVal = (r, c) => {
    const direct = getRawVal(r, c);
    if (direct !== '') return direct;
    const mg = merges.find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2);
    if (mg) return getRawVal(mg.r1, mg.c1);
    return '';
  };

  // Determine overall column bounds from rows 1..30
  let maxCol = 0;
  let maxRow = 0;
  for (const [rNum, rObj] of rows.entries()) {
    if (rNum > maxRow) maxRow = rNum;
    for (const cNum of rObj.cells.keys()) {
      if (cNum > maxCol && cNum <= 50) maxCol = cNum;
    }
  }
  for (const mg of merges) {
    if (mg.c2 > maxCol && mg.c2 <= 50) maxCol = mg.c2;
  }

  // Score rows 1..25 to locate table header rows (multiple distinct non-empty text columns)
  const rowStats = [];
  for (let r = 1; r <= Math.min(25, Math.max(maxRow, 15)); r++) {
    const rObj = rows.get(r);
    let distinctTextCols = 0;
    let nonEmptyCols = 0;
    let totalTextLen = 0;
    const sampleVals = [];

    for (let c = 1; c <= maxCol; c++) {
      const raw = cleanLabel(getRawVal(r, c));
      if (!raw) continue;
      nonEmptyCols++;
      // Ignore cells that are part of a full-width title banner (merge spanning >= 60% of sheet)
      const wideMerge = merges.find(
        (m) => m.r1 === r && m.c1 === c && m.c2 - m.c1 + 1 >= Math.max(4, Math.floor(maxCol * 0.6))
      );
      if (!wideMerge && !/^\d+(\.\d+)?$/.test(raw)) {
        distinctTextCols++;
        totalTextLen += raw.length;
        if (sampleVals.length < 5) sampleVals.push(raw);
      }
    }
    rowStats.push({ r, distinctTextCols, nonEmptyCols, totalTextLen, sampleVals });
  }

  // Pick header start row: first row with >= 3 distinct text header columns (or best candidate >= 2)
  let headerStartRow = rowStats.find((s) => s.distinctTextCols >= 3)?.r
    || rowStats.reduce((best, cur) => (cur.distinctTextCols > (best?.distinctTextCols || 0) ? cur : best), null)?.r
    || 1;

  let headerEndRow = headerStartRow;
  // Expand headerEndRow downward if vertical merges from headerStartRow span down, or next row also has >= 2 text headers
  for (const mg of merges) {
    if (mg.r1 === headerStartRow && mg.r2 > headerEndRow && mg.r2 <= headerStartRow + 3) {
      headerEndRow = mg.r2;
    }
  }
  while (headerEndRow < Math.min(25, headerStartRow + 3)) {
    const nextStat = rowStats.find((s) => s.r === headerEndRow + 1);
    if (nextStat && nextStat.distinctTextCols >= 2) {
      headerEndRow++;
    } else {
      break;
    }
  }

  const dataStartRow = headerEndRow + 1;

  // Determine exact active columns within headerStartRow..headerEndRow
  const activeCols = [];
  for (let c = 1; c <= maxCol; c++) {
    let topText = '';
    let bottomText = '';
    let groupText = '';
    const pieces = [];

    for (let r = headerStartRow; r <= headerEndRow; r++) {
      const v = cleanLabel(getMergedVal(r, c));
      if (!v) continue;
      const mg = merges.find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2);
      if (mg && mg.c2 - mg.c1 >= 1 && r === headerStartRow && !groupText) {
        groupText = v;
      }
      if (!pieces.includes(v)) pieces.push(v);
    }
    if (pieces.length === 0) continue;

    topText = pieces[0];
    bottomText = pieces.length > 1 ? pieces[pieces.length - 1] : '';

    // Build readable concise label
    let label = pieces.join(' · ');
    if (label.length > 64 && bottomText) {
      const groupParts = (groupText || '').split('/').map((s) => s.trim()).filter(Boolean);
      const preferredGroup = groupParts.find((s) => !/[\u0E80-\u0EFF]/.test(s)) || groupParts[0] || '';
      const shortGroup = preferredGroup.length > 34
        ? preferredGroup.slice(0, 34).replace(/\s+\S*$/, '').trim()
        : preferredGroup;
      label = shortGroup && shortGroup !== bottomText ? `${shortGroup} · ${bottomText}` : bottomText;
    }

    const colLetter = colToLetter(c);
    const sampleStyle = rows.get(dataStartRow)?.cells.get(c)?.style ?? null;
    const type = inferFieldType(label, groupText, bottomText || topText, c);

    activeCols.push({
      key: `col_${colLetter}`,
      colIndex: c,
      colLetter,
      label,
      group: groupText && groupText !== label ? groupText : '',
      subLabel: bottomText || topText,
      type,
      required: false,
      styleId: sampleStyle,
    });
  }

  if (activeCols.length === 0) {
    throw new Error('Không đọc được cột dữ liệu nào trong file Excel này. Vui lòng kiểm tra lại sheet đầu tiên!');
  }

  // Detect footer start row (first row after dataStartRow with non-empty text in a wide merge or note keyword)
  let footerStartRow = null;
  for (let r = dataStartRow + 1; r <= maxRow; r++) {
    const rObj = rows.get(r);
    if (!rObj) continue;
    let hasNote = false;
    for (const [c, cell] of rObj.cells.entries()) {
      const txt = cleanLabel(cell.val);
      if (!txt) continue;
      // Skip STT numbers 1, 2, 3...
      if (c === activeCols[0]?.colIndex && /^\d+$/.test(txt)) continue;
      const isWide = merges.some((m) => m.r1 === r && m.c1 === c && m.c2 - m.c1 >= 3);
      if (isWide || /^(chú thích|ghi chú|lưu ý|note|ໝາຍເຫດ|người lập|ký duyệt)/i.test(txt)) {
        hasNote = true;
        break;
      }
    }
    if (hasNote) {
      footerStartRow = r;
      break;
    }
  }

  // Extract metadata suggestions from top rows + drawing text boxes + filename
  const topBannerLines = [];
  for (let r = 1; r < headerStartRow; r++) {
    const rObj = rows.get(r);
    if (!rObj) continue;
    for (const cell of rObj.cells.values()) {
      const txt = cleanLabel(cell.val);
      if (txt && !topBannerLines.includes(txt)) topBannerLines.push(txt);
    }
  }
  const metaBlob = `${drawingText}\n${topBannerLines.join('\n')}\n${fileName}`;

  const codeMatch =
    metaBlob.match(/Form\s*:\s*([A-Z0-9][A-Z0-9_-]{2,24})/i) ||
    metaBlob.match(/\b(G-[A-Z]{2,4}-[A-Z]{2,4}-\d{1,3}(?:-F\d+)?)\b/i) ||
    fileName.match(/^([A-Z0-9][A-Z0-9-]{3,20})/i);

  const effMatch = metaBlob.match(/Effective\s*date\s*:\s*([0-9]{1,2}\/[0-9]{1,2}\/[0-9]{2,4})/i);

  // Pick a clean title from top banner lines (skip company name & year lines)
  const titleCandidate = topBannerLines.find(
    (l) => !/LAO-JAGRO|CO\.?\s*LTD|NĂM\/ປີ|\b20\d\d\b|Effective date|Form:/i.test(l) && l.length >= 4
  );
  let titleVi = '';
  let titleLo = '';
  if (titleCandidate) {
    const slashParts = titleCandidate.split('/').map((s) => s.trim()).filter(Boolean);
    if (slashParts.length >= 2) {
      const laoPart = slashParts.find((s) => /[\u0E80-\u0EFF]/.test(s)) || '';
      const viPart = slashParts.find((s) => !/[\u0E80-\u0EFF]/.test(s)) || slashParts[0];
      titleVi = viPart;
      titleLo = laoPart || viPart;
    } else {
      titleVi = titleCandidate;
      titleLo = titleCandidate;
    }
  } else {
    const baseName = fileName.replace(/\.xlsx$/i, '').replace(/[_-]+/g, ' ').trim();
    titleVi = baseName || sheetName;
    titleLo = titleVi;
  }

  return {
    fileName,
    sheetName,
    sheetPath: actualSheetPath,
    headerStartRow,
    headerEndRow,
    dataStartRow,
    footerStartRow,
    fields: activeCols,
    suggestedMeta: {
      form_code: codeMatch ? codeMatch[1].toUpperCase() : '',
      title_vi: titleVi,
      title_lo: titleLo,
      effective_date: effMatch ? effMatch[1] : new Date().toLocaleDateString('en-GB'),
    },
  };
}

function formatCellValueForExport(rawVal, field, rowIdx, dateFormat = 'dd/mm/yy') {
  if (field.type === 'auto_stt') {
    return rowIdx + 1;
  }
  if (rawVal === null || rawVal === undefined || rawVal === '') return '';
  if (field.type === 'date') {
    const trimmed = String(rawVal).trim();
    const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      const [, yyyy, mm, dd] = m;
      return dateFormat === 'dd/mm/yyyy' ? `${dd}/${mm}/${yyyy}` : `${dd}/${mm}/${yyyy.slice(-2)}`;
    }
    return trimmed;
  }
  if (field.type === 'boolean') {
    if (rawVal === 'yes' || rawVal === true || rawVal === 'true' || rawVal === 'Có') return 'ມີ / Có';
    if (rawVal === 'no' || rawVal === false || rawVal === 'false' || rawVal === 'Không') return 'ບໍ່ / Không';
    return String(rawVal);
  }
  if (field.type === 'number') {
    const num = Number(String(rawVal).replace(',', '.'));
    if (Number.isFinite(num)) return num;
  }
  return String(rawVal);
}

function buildDynamicCellXml(colLetter, rowNum, styleId, val, fieldType) {
  const ref = `${colLetter}${rowNum}`;
  const sAttr = styleId !== null && styleId !== undefined ? ` s="${styleId}"` : '';
  if (val === null || val === undefined || val === '') {
    return `<c r="${ref}"${sAttr}/>`;
  }
  if (
    (fieldType === 'number' || fieldType === 'auto_stt') &&
    typeof val === 'number' &&
    Number.isFinite(val)
  ) {
    return `<c r="${ref}"${sAttr}><v>${val}</v></c>`;
  }
  const str = String(val);
  const preserve = /^\s|\s$|\n/.test(str) ? ' xml:space="preserve"' : '';
  return `<c r="${ref}"${sAttr} t="inlineStr"><is><t${preserve}>${escapeXml(str)}</t></is></c>`;
}

function shiftRefRows(refStr, fromRow, delta) {
  return refStr.replace(/(\$?)([A-Z]+)(\$?)(\d+)/g, (full, d1, col, d2, numStr) => {
    const n = Number(numStr);
    if (n >= fromRow) return `${d1}${col}${d2}${n + delta}`;
    return full;
  });
}

function shiftRowXml(rowXml, newRowNum) {
  const oldM = rowXml.match(/<row\b[^>]*\br="(\d+)"/);
  if (!oldM) return rowXml;
  const oldRowNum = Number(oldM[1]);
  const delta = newRowNum - oldRowNum;
  if (delta === 0) return rowXml;

  let out = rowXml.replace(/(<row\b[^>]*\br=")\d+(")/, `$1${newRowNum}$2`);
  out = out.replace(/(<c\b[^>]*\br=")([A-Z]+)\d+(")/g, `$1$2${newRowNum}$3`);
  return out;
}

function replaceOrInsertCellsInRow(rowXml, rowNum, fieldCellSpecs) {
  const openMatch = rowXml.match(/^<row\b[^>]*>/);
  if (!openMatch) return rowXml;
  const openTag = openMatch[0];
  const inner = rowXml.slice(openTag.length, rowXml.lastIndexOf('</row>'));

  // Parse existing cells keyed by colIndex
  const existing = new Map();
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let m;
  while ((m = cellRe.exec(inner)) !== null) {
    const refM = m[1].match(/\br="([A-Z]+)\d+"/i);
    if (!refM) continue;
    const colIdx = letterToCol(refM[1]);
    const styleM = m[1].match(/\bs="(\d+)"/);
    existing.set(colIdx, {
      xml: m[0],
      style: styleM ? Number(styleM[1]) : null,
    });
  }

  for (const spec of fieldCellSpecs) {
    const prev = existing.get(spec.colIndex);
    const styleId = prev?.style ?? spec.fallbackStyleId ?? null;
    existing.set(spec.colIndex, {
      xml: buildDynamicCellXml(spec.colLetter, rowNum, styleId, spec.val, spec.type),
      style: styleId,
    });
  }

  const ordered = Array.from(existing.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, entry]) => entry.xml)
    .join('');

  return `${openTag}${ordered}</row>`;
}

/**
 * Exports dynamic form records directly into the original uploaded .xlsx template,
 * preserving logos, text boxes, fonts, borders, column widths, merged headers, and page setup.
 */
export async function exportDynamicExcel(templateBuffer, templateMeta, records = [], options = {}) {
  const { dateFormat = 'dd/mm/yy' } = options;
  const zip = await JSZip.loadAsync(templateBuffer);
  const sheetPath = templateMeta.sheetPath || 'xl/worksheets/sheet1.xml';
  const sheetFile = zip.file(sheetPath) || zip.file('xl/worksheets/sheet1.xml');
  if (!sheetFile) {
    throw new Error('Không tìm thấy worksheet trong file template gốc');
  }
  let sheetXml = await sheetFile.async('string');

  const dataStartRow = Number(templateMeta.dataStartRow) || 2;
  const footerStartRow = templateMeta.footerStartRow ? Number(templateMeta.footerStartRow) : null;
  const fields = Array.isArray(templateMeta.fields) ? templateMeta.fields : [];

  const sdMatch = sheetXml.match(/<sheetData>([\s\S]*?)<\/sheetData>/);
  if (!sdMatch) {
    throw new Error('Template worksheet không có sheetData hợp lệ');
  }

  // Extract all existing rows in order
  const rowList = [];
  const rowRe = /<row\b[^>]*>[\s\S]*?<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(sdMatch[1])) !== null) {
    const rM = rm[0].match(/\br="(\d+)"/);
    if (!rM) continue;
    rowList.push({ rowNum: Number(rM[1]), xml: rm[0] });
  }

  // Template prototype row for cloning styles if records exceed blank template rows
  const protoRowObj =
    rowList.find((r) => r.rowNum === dataStartRow) ||
    rowList.find((r) => r.rowNum > dataStartRow && (!footerStartRow || r.rowNum < footerStartRow)) ||
    null;

  // Determine if we need to push footer rows down
  const availableSlots = footerStartRow ? Math.max(0, footerStartRow - dataStartRow) : records.length;
  const extraRows = footerStartRow && records.length > availableSlots ? records.length - availableSlots : 0;

  const rowMap = new Map();
  for (const item of rowList) {
    if (extraRows > 0 && footerStartRow && item.rowNum >= footerStartRow) {
      const shiftedNum = item.rowNum + extraRows;
      rowMap.set(shiftedNum, shiftRowXml(item.xml, shiftedNum));
    } else {
      rowMap.set(item.rowNum, item.xml);
    }
  }

  // Write each record into row dataStartRow + idx
  for (let i = 0; i < records.length; i++) {
    const targetRowNum = dataStartRow + i;
    const rec = records[i];
    const data = rec.data && typeof rec.data === 'object' ? rec.data : {};

    let baseRowXml = rowMap.get(targetRowNum);
    if (!baseRowXml) {
      if (protoRowObj) {
        baseRowXml = shiftRowXml(protoRowObj.xml, targetRowNum);
      } else {
        baseRowXml = `<row r="${targetRowNum}"></row>`;
      }
    }

    const specs = fields.map((f) => ({
      colIndex: Number(f.colIndex) || letterToCol(f.colLetter),
      colLetter: f.colLetter || colToLetter(Number(f.colIndex)),
      type: f.type || 'text',
      fallbackStyleId: f.styleId ?? null,
      val: formatCellValueForExport(data[f.key], f, i, dateFormat),
    }));

    rowMap.set(targetRowNum, replaceOrInsertCellsInRow(baseRowXml, targetRowNum, specs));
  }

  // Rebuild sheetData sorted by rowNum
  const sortedRowsXml = Array.from(rowMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, xml]) => xml)
    .join('');

  sheetXml = sheetXml.replace(/<sheetData>[\s\S]*?<\/sheetData>/, `<sheetData>${sortedRowsXml}</sheetData>`);

  // Shift merges at/below footerStartRow if footer shifted
  if (extraRows > 0 && footerStartRow) {
    sheetXml = sheetXml.replace(/<mergeCell\b([^>]*?)ref="([A-Z]+\d+:[A-Z]+\d+)"([^>]*?)\/>/g, (full, pre, ref, post) => {
      return `<mergeCell${pre}ref="${shiftRefRows(ref, footerStartRow, extraRows)}"${post}/>`;
    });
  }

  // Update worksheet <dimension ref="..."/> to encompass max row
  const maxFinalRow = Math.max(...Array.from(rowMap.keys()), dataStartRow + records.length);
  sheetXml = sheetXml.replace(/<dimension\s+ref="([A-Z]+\d+):([A-Z]+)(\d+)"\s*\/>/, (_, startRef, endCol, endRowStr) => {
    const nextEnd = Math.max(Number(endRowStr), maxFinalRow);
    return `<dimension ref="${startRef}:${endCol}${nextEnd}"/>`;
  });

  zip.file(sheetFile.name, sheetXml);

  // Update workbook Print_Area if footer shifted
  if (extraRows > 0 && footerStartRow && zip.file('xl/workbook.xml')) {
    let wbXml = await zip.file('xl/workbook.xml').async('string');
    wbXml = wbXml.replace(
      /(<definedName\b[^>]*name="_xlnm\.Print_Area"[^>]*>)([\s\S]*?)(<\/definedName>)/g,
      (_, open, ref, close) => `${open}${shiftRefRows(ref, footerStartRow, extraRows)}${close}`
    );
    zip.file('xl/workbook.xml', wbXml);
  }

  // Remove stale calcChain so Excel recalculates cleanly without repair prompts
  if (zip.file('xl/calcChain.xml')) {
    zip.remove('xl/calcChain.xml');
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

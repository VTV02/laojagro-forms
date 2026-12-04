export const STANDARD_BAYS = [
  'Ô A1', 'Ô A2', 'Ô A3', 'Ô A4',
  'Ô B1', 'Ô B2', 'Ô B3', 'Ô B4',
  'Ô C1', 'Ô C2', 'Ô C3', 'Ô C4',
];

export const QUICK_NOTE_PRESETS = [
  { vi: 'Đạt chuẩn nhập kho', lo: 'ຜ່ານມາດຕະຖານເຂົ້າສາງ' },
  { vi: 'Độ ẩm tốt', lo: 'ຄວາມຊຸ່ມດີ' },
  { vi: 'Bổ sung thêm nước', lo: 'ເຕີມນ້ຳເພີ່ມ' },
  { vi: 'Nhiệt lên đều', lo: 'ອຸນຫະພູມຂຶ້ນສະໝ່ຳສະເໝີ' },
  { vi: 'Ủ thêm ngày', lo: 'ໝັກເພີ່ມມື້' },
];

export function isFilled(val) {
  return val !== null && val !== undefined && String(val).trim() !== '';
}

export function trimTrailingEmpty(arr) {
  const out = [...arr];
  while (out.length > 0 && !isFilled(out[out.length - 1])) {
    out.pop();
  }
  return out;
}

/**
 * Returns the unlimited dynamic temperature array for phase 0, 1, or 2.
 */
export function getPhaseTemps(batch, phaseIdx) {
  if (!batch) return [];
  const arrKey = `t${phaseIdx}_temps`;
  let base = [];
  if (Array.isArray(batch[arrKey])) {
    base = batch[arrKey].map((v) => (isFilled(v) ? Number(v) : null));
  } else {
    const defaultMax = phaseIdx === 2 ? 5 : 6;
    for (let d = 1; d <= defaultMax; d++) {
      const v = batch[`t${phaseIdx}_d${d}`];
      base.push(isFilled(v) ? Number(v) : null);
    }
  }
  // Merge any direct tX_dN fields (e.g. from inline quick edits)
  const regex = new RegExp(`^t${phaseIdx}_d(\\d+)$`);
  for (const [k, v] of Object.entries(batch)) {
    const m = k.match(regex);
    if (m) {
      const idx = Number(m[1]) - 1;
      if (idx >= base.length && isFilled(v)) {
        while (base.length <= idx) base.push(null);
        base[idx] = Number(v);
      }
    }
  }
  return trimTrailingEmpty(base);
}

/**
 * Returns a new batch copy with day `dayNum` (1-based) of phase `phaseIdx` updated cleanly.
 */
export function setBatchDayTemp(batch, phaseIdx, dayNum, rawVal) {
  const arr = getPhaseTemps(batch, phaseIdx);
  const idx = dayNum - 1;
  while (arr.length <= idx) arr.push(null);
  arr[idx] = isFilled(rawVal) ? Number(String(rawVal).replace(',', '.')) : null;
  const cleaned = trimTrailingEmpty(arr);
  return {
    ...batch,
    [`t${phaseIdx}_temps`]: cleaned,
    [`t${phaseIdx}_d${dayNum}`]: isFilled(rawVal) ? Number(String(rawVal).replace(',', '.')) : null,
  };
}

export function formatShortDate(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1].slice(-2)}`;
}

export function offsetIsoDate(daysOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function todayIso() {
  return offsetIsoDate(0);
}

export function suggestNextBatchCode(batches = []) {
  let maxNum = 0;
  for (const b of batches) {
    const m = String(b.batch_code || '').match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  const next = Math.max(batches.length + 1, maxNum + 1);
  return `MẺ-${String(next).padStart(2, '0')}`;
}

export function buildTempPresets(referenceTemp) {
  if (referenceTemp && Number.isFinite(Number(referenceTemp))) {
    const base = Math.round(Number(referenceTemp));
    const offsets = [-4, -2, -1, 0, 1, 2, 4];
    return Array.from(
      new Set(offsets.map((d) => Math.min(80, Math.max(30, base + d))))
    );
  }
  return [45, 50, 55, 58, 60, 62, 65];
}

function findNextDayNum(temps) {
  const emptyIdx = temps.findIndex((v) => !isFilled(v));
  return emptyIdx !== -1 ? emptyIdx + 1 : temps.length + 1;
}

/**
 * Unlimited-day flexible SOP analyzer:
 * Never caps temperature tracking at 6 or 5 days — workers can keep logging
 * Day 7, Day 8, Day 9... OR trigger Turn 1 / Turn 2 / Turn 3 on ANY day.
 */
export function analyzeBatch(batch) {
  const t0 = getPhaseTemps(batch, 0);
  const t1 = getPhaseTemps(batch, 1);
  const t2 = getPhaseTemps(batch, 2);

  const allTemps = [...t0, ...t1, ...t2].filter(isFilled);
  const latestTemp = allTemps.length > 0 ? Number(allTemps[allTemps.length - 1]) : null;

  const t0Count = t0.filter(isFilled).length;
  const t1Count = t1.filter(isFilled).length;
  const t2Count = t2.filter(isFilled).length;

  // Stage 0: Initial composting (before Turn 1)
  if (!isFilled(batch.turn1_date)) {
    const nextDay = findNextDayNum(t0);
    return {
      latestTemp,
      stageIndex: 0,
      phaseVi: t0Count > 0 ? `Ủ đầu · ${t0Count} ngày` : 'Mới bắt đầu ủ',
      phaseLo: t0Count > 0 ? `ໝັກທຳອິດ · ${t0Count} ມື້` : 'ເລີ່ມໝັກຝຸ່ນ',
      nextField: {
        key: `t0_d${nextDay}`,
        phaseIdx: 0,
        dayNum: nextDay,
        type: 'temp',
        labelVi: `Nhiệt độ ủ đầu — Ngày ${nextDay}`,
        labelLo: `ອຸນຫະພູມເບື້ອງຕົ້ນ — ມື້ທີ ${nextDay}`,
        shortVi: `Nhiệt độ N${nextDay}`,
        shortLo: `ອຸນຫະພູມ ມ${nextDay}`,
      },
      altTurnAction: {
        key: 'turn1_date',
        type: 'date',
        labelVi: 'Ghi nhận Ngày đảo phân lần 1',
        labelLo: 'ບັນທຶກມື້ຄົນຝຸ່ນເທື່ອທີ 1',
        shortVi: 'Đảo lần 1',
        shortLo: 'ຄົນເທື່ອ 1',
      },
    };
  }

  // Stage 1: After Turn 1 (before Turn 2)
  if (!isFilled(batch.turn2_date)) {
    const nextDay = findNextDayNum(t1);
    return {
      latestTemp,
      stageIndex: 1,
      phaseVi: t1Count > 0 ? `Sau đảo 1 · ${t1Count} ngày` : 'Đã đảo lần 1',
      phaseLo: t1Count > 0 ? `ຫຼັງຄົນ 1 · ${t1Count} ມື້` : 'ຄົນເທື່ອ 1 ແລ້ວ',
      nextField: {
        key: `t1_d${nextDay}`,
        phaseIdx: 1,
        dayNum: nextDay,
        type: 'temp',
        labelVi: `Sau đảo lần 1 — Ngày ${nextDay}`,
        labelLo: `ຫຼັງຄົນເທື່ອ 1 — ມື້ທີ ${nextDay}`,
        shortVi: `Nhiệt độ N${nextDay}`,
        shortLo: `ອຸນຫະພູມ ມ${nextDay}`,
      },
      altTurnAction: {
        key: 'turn2_date',
        type: 'turn2_combo',
        labelVi: 'Kiểm tra mốc trắng & Ngày đảo lần 2',
        labelLo: 'ກວດເຫັດຂາວ & ມື້ຄົນເທື່ອທີ 2',
        shortVi: 'Đảo lần 2',
        shortLo: 'ຄົນເທື່ອ 2',
      },
    };
  }

  // Stage 2: After Turn 2 (before Turn 3)
  if (!isFilled(batch.turn3_date)) {
    const nextDay = findNextDayNum(t2);
    return {
      latestTemp,
      stageIndex: 2,
      phaseVi: t2Count > 0 ? `Sau đảo 2 · ${t2Count} ngày` : 'Đã đảo lần 2',
      phaseLo: t2Count > 0 ? `ຫຼັງຄົນ 2 · ${t2Count} ມື້` : 'ຄົນເທື່ອ 2 ແລ້ວ',
      nextField: {
        key: `t2_d${nextDay}`,
        phaseIdx: 2,
        dayNum: nextDay,
        type: 'temp',
        labelVi: `Sau đảo lần 2 — Ngày ${nextDay}`,
        labelLo: `ຫຼັງຄົນເທື່ອ 2 — ມື້ທີ ${nextDay}`,
        shortVi: `Nhiệt độ N${nextDay}`,
        shortLo: `ອຸນຫະພູມ ມ${nextDay}`,
      },
      altTurnAction: {
        key: 'turn3_date',
        type: 'date',
        labelVi: 'Ghi nhận Ngày đảo phân lần 3',
        labelLo: 'ບັນທຶກມື້ຄົນຝຸ່ນເທື່ອທີ 3',
        shortVi: 'Đảo lần 3',
        shortLo: 'ຄົນເທື່ອ 3',
      },
    };
  }

  // Stage 3: After Turn 3 -> Warehouse Output
  if (!isFilled(batch.estimated_output)) {
    return {
      latestTemp,
      stageIndex: 3,
      phaseVi: 'Đã đảo lần 3 · Chờ nhập kho',
      phaseLo: 'ຄົນເທື່ອ 3 ແລ້ວ · ລໍຖ້າເຂົ້າສາງ',
      nextField: {
        key: 'estimated_output',
        type: 'output',
        labelVi: 'Lượng phân sau ủ nhập kho ước tính',
        labelLo: 'ຄາດຄະເນປະລິມານຝຸ່ນບົ່ມພາຍຫຼັງການໝັກ',
        shortVi: 'Nhập sản lượng',
        shortLo: 'ປ້ອນປະລິມານ',
      },
      altTurnAction: null,
    };
  }

  return {
    latestTemp,
    stageIndex: 3,
    phaseVi: 'Hoàn tất',
    phaseLo: 'ສຳເລັດ',
    nextField: null,
    altTurnAction: null,
  };
}

export function tempColorClass(temp) {
  if (temp === null || temp === undefined || temp === '') return 'text-zinc-300';
  const n = Number(temp);
  if (n >= 68) return 'text-rose-600 font-semibold';
  if (n >= 52) return 'text-amber-700 font-medium';
  if (n >= 40) return 'text-emerald-700 font-medium';
  return 'text-zinc-700';
}

export function isFieldLockedForUser(existingBatch, fieldKey, canEditLocked) {
  if (canEditLocked || !existingBatch?.id) return false;
  const tempMatch = String(fieldKey).match(/^t([012])_d(\d+)$/);
  if (tempMatch) {
    const phaseIdx = Number(tempMatch[1]);
    const dayIdx = Number(tempMatch[2]) - 1;
    if (phaseIdx === 0 && isFilled(existingBatch.turn1_date)) return true;
    if (phaseIdx === 1 && isFilled(existingBatch.turn2_date)) return true;
    if (phaseIdx === 2 && isFilled(existingBatch.turn3_date)) return true;
    const existingTemps = getPhaseTemps(existingBatch, phaseIdx);
    return isFilled(existingTemps[dayIdx]);
  }
  if (isFilled(existingBatch[fieldKey])) return true;
  if (fieldKey === 'white_mold' && isFilled(existingBatch.turn2_date)) return true;
  return false;
}

export function getFieldAuthor(batch, fieldKey) {
  if (!batch?.field_meta || typeof batch.field_meta !== 'object') return null;
  const entry = batch.field_meta[fieldKey];
  if (!entry || (!entry.by && !entry.username)) return null;
  return entry;
}

export function shortAuthorName(fullName = '', lang = 'both') {
  const s = String(fullName || '').trim();
  if (!s) return '';
  if (s.includes('/')) {
    const parts = s.split('/').map((p) => p.trim()).filter(Boolean);
    if (lang === 'lo' && parts[1]) return parts[1];
    return parts[0] || s;
  }
  return s;
}

export function formatMetaTime(raw) {
  if (!raw) return '';
  // SQLite datetime('now') produces 'YYYY-MM-DD HH:MM:SS' in UTC
  const normalized =
    typeof raw === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
      ? raw.replace(' ', 'T') + 'Z'
      : raw;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}`;
}

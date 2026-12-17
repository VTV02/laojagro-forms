import { getAuthSession } from '../../offlineStore';

export const WELL_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export function wellCode(w) {
  return `GK${String(w).padStart(2, '0')}`;
}

export function wellTitleVi(w) {
  return `Giếng số ${w}`;
}

export function wellTitleLo(w) {
  return `ອ່າງນ້ຳບາດານ ${w}`;
}

export function getCurrentYm() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getTodayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function shiftYm(ym, deltaMonths) {
  const [y, m] = String(ym).split('-').map(Number);
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatYmLabel(ym, lang = 'both') {
  const [y, m] = String(ym || '').split('-');
  if (!y || !m) return ym;
  if (lang === 'lo') return `ເດືອນ ${m}/${y}`;
  return `Tháng ${m}/${y}`;
}

export function formatWellNum(val) {
  if (val === null || val === undefined || val === '') return '';
  const n = Number(val);
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function formatShortDayDate(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1].slice(-2)}`;
}

export function getWellPhotoSrc(photoId, localDataUrl = null) {
  if (localDataUrl) return localDataUrl;
  if (!photoId) return '';
  const { token } = getAuthSession();
  const qs = token ? `?token=${encodeURIComponent(token)}` : '';
  return `/api/forms/well-monitor/photos/${encodeURIComponent(photoId)}${qs}`;
}

export function collectDayPhotos(dayRow) {
  if (!dayRow) return [];
  const meta = dayRow.field_meta || {};
  const list = [];
  for (const w of WELL_NUMBERS) {
    const k = String(w);
    const m = meta[k];
    if (!m?.photoId) continue;
    list.push({
      key: `${dayRow.log_date}_meter_${k}`,
      kind: 'meter',
      well: w,
      logDate: dayRow.log_date,
      day: dayRow.day,
      meterVal: dayRow.meters?.[k] ?? null,
      consumptionVal: dayRow.consumptions?.[k] ?? null,
      photoId: m.photoId,
      by: m.by || m.username || '',
      username: m.username || '',
      at: m.at || '',
    });
  }
  return list;
}

export function collectWaterLevelPhotos(ledger) {
  if (!ledger) return [];
  const meta = ledger.monthMeta?.water_level_meta || {};
  const list = [];
  for (const w of WELL_NUMBERS) {
    const k = String(w);
    const m = meta[k];
    if (!m?.photoId) continue;
    list.push({
      key: `level_${k}`,
      kind: 'water_level',
      well: w,
      ym: ledger.ym,
      levelVal: ledger.waterLevels?.[k] ?? null,
      photoId: m.photoId,
      by: m.by || m.username || '',
      username: m.username || '',
      at: m.at || '',
    });
  }
  return list;
}

export function collectOpeningPhotos(ledger) {
  if (!ledger) return [];
  const meta = ledger.monthMeta?.opening_meta || {};
  const list = [];
  for (const w of WELL_NUMBERS) {
    const k = String(w);
    const m = meta[k];
    if (!m?.photoId) continue;
    list.push({
      key: `opening_${k}`,
      kind: 'opening',
      well: w,
      ym: ledger.ym,
      meterVal: ledger.openingMeters?.[k] ?? null,
      photoId: m.photoId,
      by: m.by || m.username || '',
      username: m.username || '',
      at: m.at || '',
    });
  }
  return list;
}

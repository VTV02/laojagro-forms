import express from 'express';
import crypto from 'node:crypto';
import { dbAll, dbGet, dbRun, ensurePhotoTable, getRuntimeBinding } from '../../db.js';
import {
  canUserAccessForm,
  getFormAccessDeniedMessage,
  getFormAccessInfo,
  getFormDepartmentId,
  requireAuth,
} from '../../middleware/auth.js';
import { hasPermission } from '../../permissions.js';
import { generateCompostExcel } from '../../excelExporter.js';

const router = express.Router();
const MODULE_KEY = 'compost_f1';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function checkCompostAccess(req, res, next) {
  try {
    const formInfo = await getFormAccessInfo(MODULE_KEY, 'dept-tc');
    if (!canUserAccessForm(req.user, formInfo)) {
      return res.status(403).json({
        error: getFormAccessDeniedMessage(req.user, formInfo),
      });
    }
    next();
  } catch (err) {
    next(err);
  }
}

function toNullableNum(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(String(val).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

function toNullableDate(val) {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

function trimTrailingNulls(arr) {
  const out = [...arr];
  while (out.length > 0 && (out[out.length - 1] === null || out[out.length - 1] === undefined)) {
    out.pop();
  }
  return out;
}

function parseTempsJson(raw, legacyList = []) {
  try {
    const parsed = Array.isArray(raw) ? raw : JSON.parse(raw || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      return trimTrailingNulls(parsed.map(toNullableNum));
    }
  } catch {
    // ignore malformed json
  }
  return trimTrailingNulls(legacyList.map(toNullableNum));
}

function parseFieldMeta(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function hydrateBatch(row) {
  if (!row) return null;
  const t0_temps = parseTempsJson(row.t0_temps, [row.t0_d1, row.t0_d2, row.t0_d3, row.t0_d4, row.t0_d5, row.t0_d6]);
  const t1_temps = parseTempsJson(row.t1_temps, [row.t1_d1, row.t1_d2, row.t1_d3, row.t1_d4, row.t1_d5, row.t1_d6]);
  const t2_temps = parseTempsJson(row.t2_temps, [row.t2_d1, row.t2_d2, row.t2_d3, row.t2_d4, row.t2_d5]);
  const field_meta = parseFieldMeta(row.field_meta);

  const out = { ...row, t0_temps, t1_temps, t2_temps, field_meta };
  for (let i = 0; i < Math.max(6, t0_temps.length); i++) out[`t0_d${i + 1}`] = t0_temps[i] ?? null;
  for (let i = 0; i < Math.max(6, t1_temps.length); i++) out[`t1_d${i + 1}`] = t1_temps[i] ?? null;
  for (let i = 0; i < Math.max(5, t2_temps.length); i++) out[`t2_d${i + 1}`] = t2_temps[i] ?? null;
  return out;
}

const TRACKED_SCALAR_META_FIELDS = [
  'start_date',
  'turn1_date',
  'white_mold',
  'turn2_date',
  'turn3_date',
  'estimated_output',
];

const DATA_URL_PHOTO_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_DATA_URL_LEN = 900_000;

function isValidPhotoDataUrl(val) {
  return (
    typeof val === 'string' &&
    val.length >= 200 &&
    val.length <= MAX_PHOTO_DATA_URL_LEN &&
    DATA_URL_PHOTO_RE.test(val)
  );
}

function isValidPhotoFieldKey(key) {
  return key === 'white_mold' || /^t[012]_d\d+$/.test(key);
}

function sanitizeTempPhotos(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!isValidPhotoFieldKey(key)) continue;
    if (isValidPhotoDataUrl(val)) {
      out[key] = val;
    }
  }
  return out;
}

function formatFreshWeightInput(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const numOnly = trimmed.match(/^(\d+(?:[.,]\d+)?)$/);
  if (numOnly) {
    return `${numOnly[1].replace(',', '.')} tấn`;
  }
  return trimmed;
}

function getTempValueByKey(normalized, fieldKey) {
  const m = fieldKey.match(/^t([012])_d(\d+)$/);
  if (!m) return null;
  const arr = normalized[`t${m[1]}_temps`] || [];
  return arr[Number(m[2]) - 1] ?? null;
}

function findMissingTempPhotos(existingHydrated, nextNormalized, photosMap) {
  const missing = [];
  for (const prefix of ['t0', 't1', 't2']) {
    const prevArr = existingHydrated?.[`${prefix}_temps`] || [];
    const nextArr = nextNormalized[`${prefix}_temps`] || [];
    for (let i = 0; i < nextArr.length; i++) {
      const prevVal = prevArr[i] ?? null;
      const nextVal = nextArr[i] ?? null;
      if (nextVal !== null && String(prevVal ?? '') !== String(nextVal)) {
        const key = `${prefix}_d${i + 1}`;
        const existingPhotoId = existingHydrated?.field_meta?.[key]?.photoId;
        if (!photosMap[key] && !existingPhotoId) {
          missing.push(key);
        }
      }
    }
  }

  // Mandatory proof photo for white mold inspection (yes / no)
  const prevMold = existingHydrated?.white_mold ?? null;
  const nextMold = nextNormalized?.white_mold ?? null;
  if (
    (nextMold === 'yes' || nextMold === 'no') &&
    String(prevMold ?? '') !== String(nextMold)
  ) {
    const existingMoldPhotoId = existingHydrated?.field_meta?.white_mold?.photoId;
    if (!photosMap.white_mold && !existingMoldPhotoId) {
      missing.push('white_mold');
    }
  }

  return missing;
}

function buildMissingPhotoError(missingPhotos) {
  const hasMold = missingPhotos.includes('white_mold');
  const hasTemp = missingPhotos.some((k) => k !== 'white_mold');
  if (hasMold && !hasTemp) {
    return 'Bắt buộc chụp ảnh minh chứng mốc trắng trước khi lưu! / ຕ້ອງຖ່າຍຮູບຢືນຢັນເຫັດຂາວກ່ອນບັນທຶກ!';
  }
  if (hasMold && hasTemp) {
    return 'Bắt buộc chụp ảnh bảng nhiệt độ và ảnh minh chứng mốc trắng trước khi lưu! / ຕ້ອງຖ່າຍຮູບໜ້າຈໍອຸນຫະພູມ ແລະ ຮູບເຫັດຂາວກ່ອນບັນທຶກ!';
  }
  return 'Bắt buộc chụp ảnh bảng hiển thị nhiệt độ trước khi lưu! / ຕ້ອງຖ່າຍຮູບໜ້າຈໍສະແດງອຸນຫະພູມກ່ອນບັນທຶກ!';
}

function computeFieldMeta(existingHydrated, nextNormalized, actorUser, savedPhotoIds = {}) {
  const prevMeta = parseFieldMeta(existingHydrated?.field_meta);
  const nextMeta = { ...prevMeta };
  const changedKeys = [];
  const nowIso = new Date().toISOString();
  const actorName = actorUser?.full_name || actorUser?.username || 'Unknown';
  const actorUsername = actorUser?.username || '';

  const applyChange = (key, prevVal, nextVal) => {
    const prevStr = prevVal === null || prevVal === undefined ? '' : String(prevVal).trim();
    const nextStr = nextVal === null || nextVal === undefined ? '' : String(nextVal).trim();
    const newPhotoId = savedPhotoIds[key] || null;

    if (prevStr === nextStr) {
      if (newPhotoId && nextStr) {
        nextMeta[key] = {
          ...(prevMeta[key] || { by: actorName, username: actorUsername, at: nowIso }),
          photoId: newPhotoId,
        };
        changedKeys.push(key);
      }
      return;
    }
    changedKeys.push(key);
    if (!nextStr) {
      delete nextMeta[key];
      return;
    }
    const existingEntry = prevMeta[key];
    const entry = { by: actorName, username: actorUsername, at: nowIso };
    if (existingEntry && existingEntry.username && existingEntry.username !== actorUsername && prevStr) {
      entry.origBy = existingEntry.origBy || existingEntry.by;
      entry.origAt = existingEntry.origAt || existingEntry.at;
    }
    if (newPhotoId) {
      entry.photoId = newPhotoId;
    } else if (existingEntry?.photoId) {
      entry.photoId = existingEntry.photoId;
    }
    nextMeta[key] = entry;
  };

  for (const f of TRACKED_SCALAR_META_FIELDS) {
    applyChange(f, existingHydrated ? existingHydrated[f] : null, nextNormalized[f]);
  }

  for (const prefix of ['t0', 't1', 't2']) {
    const prevArr = existingHydrated?.[`${prefix}_temps`] || [];
    const nextArr = nextNormalized[`${prefix}_temps`] || [];
    const maxLen = Math.max(prevArr.length, nextArr.length);
    for (let i = 0; i < maxLen; i++) {
      applyChange(`${prefix}_d${i + 1}`, prevArr[i] ?? null, nextArr[i] ?? null);
    }
  }

  // Track completion actor/time cleanly without filling Turn 3 column
  const wasCompleted = existingHydrated?.status === 'completed';
  const isCompleted = nextNormalized?.status === 'completed';
  if (isCompleted && !wasCompleted) {
    nextMeta.completed = { by: actorName, username: actorUsername, at: nowIso };
    changedKeys.push('status');
  } else if (!isCompleted && wasCompleted) {
    delete nextMeta.completed;
    changedKeys.push('status');
  }

  return { field_meta: nextMeta, changedKeys };
}

function extractPhaseArray(body, existingArr, prefix) {
  if (Array.isArray(body?.[`${prefix}_temps`])) {
    return trimTrailingNulls(body[`${prefix}_temps`].map(toNullableNum));
  }
  const base = [...existingArr];
  const keyPattern = new RegExp(`^${prefix}_d(\\d+)$`);
  for (const [k, v] of Object.entries(body || {})) {
    const m = k.match(keyPattern);
    if (m) {
      const idx = Number(m[1]) - 1;
      if (idx >= 0 && idx < 60) {
        while (base.length <= idx) base.push(null);
        base[idx] = toNullableNum(v);
      }
    }
  }
  return trimTrailingNulls(base);
}

function inferStatus(b) {
  if (b.status === 'archived') return 'archived';
  if (b.status === 'completed') return 'completed';
  return 'active';
}

const LOCKABLE_SCALAR_FIELDS = [
  'batch_code',
  'location',
  'start_date',
  'turn1_date',
  'white_mold',
  'turn2_date',
  'estimated_output',
];

function hasStoredVal(v) {
  return v !== null && v !== undefined && String(v).trim() !== '';
}

function enforceWorkerLock(existingHydrated, normalized, user) {
  if (hasPermission(user, 'edit_locked') || !existingHydrated) {
    return { allowed: true, data: normalized };
  }
  const safe = {
    ...normalized,
    t0_temps: [...normalized.t0_temps],
    t1_temps: [...normalized.t1_temps],
    t2_temps: [...normalized.t2_temps],
  };
  const violated = [];

  for (const f of LOCKABLE_SCALAR_FIELDS) {
    const locked =
      hasStoredVal(existingHydrated[f]) ||
      (f === 'white_mold' && hasStoredVal(existingHydrated.turn2_date));
    if (locked) {
      const prev = existingHydrated[f] ?? null;
      const next = safe[f] ?? null;
      if (String(prev ?? '') !== String(next ?? '')) {
        violated.push(f);
        safe[f] = existingHydrated[f];
      }
    }
  }

  if (existingHydrated.status === 'completed' && safe.status !== 'completed') {
    violated.push('status');
    safe.status = 'completed';
  }

  const phaseConfigs = [
    { arrKey: 't0_temps', phaseLocked: hasStoredVal(existingHydrated.turn1_date) },
    { arrKey: 't1_temps', phaseLocked: hasStoredVal(existingHydrated.turn2_date) },
    { arrKey: 't2_temps', phaseLocked: existingHydrated.status === 'completed' || hasStoredVal(existingHydrated.turn3_date) },
  ];

  for (const { arrKey, phaseLocked } of phaseConfigs) {
    const prevArr = existingHydrated[arrKey] || [];
    const nextArr = safe[arrKey] || [];
    const maxLen = Math.max(prevArr.length, nextArr.length);
    const fixedArr = [];
    for (let i = 0; i < maxLen; i++) {
      const prevVal = prevArr[i] ?? null;
      const nextVal = nextArr[i] ?? null;
      const locked = phaseLocked || prevVal !== null;
      if (locked && String(prevVal ?? '') !== String(nextVal ?? '')) {
        violated.push(`${arrKey}[${i}]`);
        fixedArr.push(prevVal);
      } else {
        fixedArr.push(nextVal);
      }
    }
    safe[arrKey] = trimTrailingNulls(fixedArr);
  }

  for (let d = 1; d <= 6; d++) {
    safe[`t0_d${d}`] = safe.t0_temps[d - 1] ?? null;
    safe[`t1_d${d}`] = safe.t1_temps[d - 1] ?? null;
  }
  for (let d = 1; d <= 5; d++) {
    safe[`t2_d${d}`] = safe.t2_temps[d - 1] ?? null;
  }

  return { allowed: violated.length === 0, violated, data: safe };
}

async function normalizeBatchInput(body, existingHydrated = null) {
  const existing = existingHydrated || {};
  const startDate = toNullableDate(body.start_date ?? existing.start_date) || new Date().toISOString().slice(0, 10);
  const derivedYear = Number(startDate.slice(0, 4)) || new Date().getFullYear();
  const year = Number(body.year) || existing.year || derivedYear;

  const whiteMoldRaw = body.white_mold !== undefined ? body.white_mold : existing.white_mold;
  const whiteMold = whiteMoldRaw === 'yes' || whiteMoldRaw === 'no' ? whiteMoldRaw : null;

  const t0_temps = extractPhaseArray(body, existing.t0_temps || [], 't0');
  const t1_temps = extractPhaseArray(body, existing.t1_temps || [], 't1');
  const t2_temps = extractPhaseArray(body, existing.t2_temps || [], 't2');

  const deptId = body.department_id || existing.department_id || (await getFormDepartmentId(MODULE_KEY, 'dept-tc'));

  const merged = {
    id: body.id || existing.id || crypto.randomUUID(),
    department_id: deptId,
    form_code: body.form_code || existing.form_code || 'G-LJ-TC-08-F1',
    is_pinned: body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : (existing.is_pinned ? 1 : 0),
    batch_code: String(body.batch_code ?? existing.batch_code ?? '').trim(),
    location: String(body.location ?? existing.location ?? '').trim(),
    year,
    start_date: startDate,
    t0_temps,
    t0_d1: t0_temps[0] ?? null,
    t0_d2: t0_temps[1] ?? null,
    t0_d3: t0_temps[2] ?? null,
    t0_d4: t0_temps[3] ?? null,
    t0_d5: t0_temps[4] ?? null,
    t0_d6: t0_temps[5] ?? null,
    turn1_date: body.turn1_date !== undefined ? toNullableDate(body.turn1_date) : (existing.turn1_date ?? null),
    t1_temps,
    t1_d1: t1_temps[0] ?? null,
    t1_d2: t1_temps[1] ?? null,
    t1_d3: t1_temps[2] ?? null,
    t1_d4: t1_temps[3] ?? null,
    t1_d5: t1_temps[4] ?? null,
    t1_d6: t1_temps[5] ?? null,
    white_mold: whiteMold,
    turn2_date: body.turn2_date !== undefined ? toNullableDate(body.turn2_date) : (existing.turn2_date ?? null),
    t2_temps,
    t2_d1: t2_temps[0] ?? null,
    t2_d2: t2_temps[1] ?? null,
    t2_d3: t2_temps[2] ?? null,
    t2_d4: t2_temps[3] ?? null,
    t2_d5: t2_temps[4] ?? null,
    turn3_date: null,
    estimated_output: formatFreshWeightInput(body.estimated_output ?? existing.estimated_output ?? ''),
    notes: String(body.notes ?? existing.notes ?? '').trim(),
    status: body.status ?? existing.status ?? 'active',
  };
  merged.status = inferStatus(merged);
  return merged;
}

const UPSERT_BATCH_SQL = `
  INSERT INTO compost_batches (
    id, department_id, form_code, is_pinned, batch_code, location, year, start_date,
    t0_d1, t0_d2, t0_d3, t0_d4, t0_d5, t0_d6, t0_temps,
    turn1_date, t1_d1, t1_d2, t1_d3, t1_d4, t1_d5, t1_d6, t1_temps,
    white_mold, turn2_date, t2_d1, t2_d2, t2_d3, t2_d4, t2_d5, t2_temps,
    turn3_date, estimated_output, notes, status, field_meta, created_by, updated_by, updated_at
  ) VALUES (
    ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, datetime('now')
  )
  ON CONFLICT(id) DO UPDATE SET
    is_pinned = excluded.is_pinned,
    batch_code = excluded.batch_code,
    location = excluded.location,
    year = excluded.year,
    start_date = excluded.start_date,
    t0_d1 = excluded.t0_d1,
    t0_d2 = excluded.t0_d2,
    t0_d3 = excluded.t0_d3,
    t0_d4 = excluded.t0_d4,
    t0_d5 = excluded.t0_d5,
    t0_d6 = excluded.t0_d6,
    t0_temps = excluded.t0_temps,
    turn1_date = excluded.turn1_date,
    t1_d1 = excluded.t1_d1,
    t1_d2 = excluded.t1_d2,
    t1_d3 = excluded.t1_d3,
    t1_d4 = excluded.t1_d4,
    t1_d5 = excluded.t1_d5,
    t1_d6 = excluded.t1_d6,
    t1_temps = excluded.t1_temps,
    white_mold = excluded.white_mold,
    turn2_date = excluded.turn2_date,
    t2_d1 = excluded.t2_d1,
    t2_d2 = excluded.t2_d2,
    t2_d3 = excluded.t2_d3,
    t2_d4 = excluded.t2_d4,
    t2_d5 = excluded.t2_d5,
    t2_temps = excluded.t2_temps,
    turn3_date = excluded.turn3_date,
    estimated_output = excluded.estimated_output,
    notes = excluded.notes,
    status = excluded.status,
    field_meta = excluded.field_meta,
    updated_by = excluded.updated_by,
    updated_at = datetime('now')
`;

function parsePhotoDataUrl(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/(jpeg|jpg|png|webp));base64,(.+)$/);
  if (!match) return null;
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[3], 'base64');
  return { mime, ext, buffer };
}

async function deleteBatchPhotos(batchId) {
  await ensurePhotoTable();
  const r2 = getRuntimeBinding('PHOTOS_BUCKET');
  if (r2) {
    const rows = await dbAll(
      `SELECT r2_key FROM compost_temp_photos WHERE batch_id = ? AND r2_key IS NOT NULL AND r2_key != ''`,
      [batchId]
    );
    const keys = rows.map((r) => r.r2_key).filter(Boolean);
    if (keys.length > 0) {
      await r2.delete(keys).catch((err) => console.error('R2 delete error:', err));
    }
  }
  await dbRun('DELETE FROM compost_temp_photos WHERE batch_id = ?', [batchId]);
}

async function saveBatch(data, actorUser, existingHydrated = null, tempPhotosMap = {}) {
  const savedPhotoIds = {};
  const photoEntries = Object.entries(tempPhotosMap || {});
  const actorName = actorUser?.full_name || actorUser?.username || 'Unknown';
  const username = actorUser?.username || '';
  const r2 = getRuntimeBinding('PHOTOS_BUCKET');

  if (photoEntries.length > 0) {
    await ensurePhotoTable();
    for (const [fieldKey, imageData] of photoEntries) {
      const isMoldPhoto = fieldKey === 'white_mold';
      const tempVal = isMoldPhoto ? null : getTempValueByKey(data, fieldKey);
      if (!isMoldPhoto && tempVal === null) continue;
      if (isMoldPhoto && data.white_mold !== 'yes' && data.white_mold !== 'no') continue;
      const photoId = crypto.randomUUID();
      let r2Key = '';
      let storedInline = imageData;

      if (r2) {
        const parsed = parsePhotoDataUrl(imageData);
        if (parsed) {
          r2Key = `compost-f1/${data.year || new Date().getFullYear()}/${data.id}/${fieldKey}-${photoId}.${parsed.ext}`;
          await r2.put(r2Key, parsed.buffer, {
            httpMetadata: {
              contentType: parsed.mime,
              cacheControl: 'private, max-age=31536000, immutable',
            },
            customMetadata: {
              batchId: String(data.id),
              batchCode: String(data.batch_code || ''),
              fieldKey,
              tempValue: isMoldPhoto ? String(data.white_mold || '') : String(tempVal),
              capturedBy: actorName,
              capturedUsername: username,
            },
          });
          storedInline = '';
        }
      }

      await dbRun(
        `INSERT INTO compost_temp_photos (id, batch_id, field_key, temp_value, image_data, r2_key, captured_by, captured_username)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [photoId, data.id, fieldKey, tempVal, storedInline, r2Key, actorName, username]
      );
      savedPhotoIds[fieldKey] = photoId;
    }
  }

  const { field_meta, changedKeys } = computeFieldMeta(existingHydrated, data, actorUser, savedPhotoIds);
  await dbRun(UPSERT_BATCH_SQL, [
    data.id, data.department_id, data.form_code, data.is_pinned, data.batch_code, data.location, data.year, data.start_date,
    data.t0_d1, data.t0_d2, data.t0_d3, data.t0_d4, data.t0_d5, data.t0_d6, JSON.stringify(data.t0_temps || []),
    data.turn1_date, data.t1_d1, data.t1_d2, data.t1_d3, data.t1_d4, data.t1_d5, data.t1_d6, JSON.stringify(data.t1_temps || []),
    data.white_mold, data.turn2_date, data.t2_d1, data.t2_d2, data.t2_d3, data.t2_d4, data.t2_d5, JSON.stringify(data.t2_temps || []),
    data.turn3_date, data.estimated_output, data.notes, data.status, JSON.stringify(field_meta),
    username, username,
  ]);
  const savedRow = await dbGet('SELECT * FROM compost_batches WHERE id = ?', [data.id]);
  return {
    batch: hydrateBatch(savedRow),
    changedKeys,
  };
}

export async function getCompostRecordCount() {
  const row = await dbGet('SELECT COUNT(*) AS cnt FROM compost_batches');
  return row?.cnt || 0;
}

router.get(
  '/batches',
  requireAuth,
  checkCompostAccess,
  asyncHandler(async (req, res) => {
    const { year, status, search } = req.query;
    const clauses = [];
    const params = [];

    if (year && year !== 'all') {
      clauses.push('year = ?');
      params.push(Number(year));
    }
    if (status && status !== 'all') {
      clauses.push('status = ?');
      params.push(String(status));
    }
    if (search && String(search).trim() !== '') {
      const q = `%${String(search).trim()}%`;
      clauses.push('(batch_code LIKE ? OR location LIKE ? OR notes LIKE ? OR start_date LIKE ?)');
      params.push(q, q, q, q);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await dbAll(
      `SELECT * FROM compost_batches ${whereSql} ORDER BY start_date ASC, created_at ASC`,
      params
    );
    const batches = rows.map(hydrateBatch);

    const yearsRows = await dbAll('SELECT DISTINCT year FROM compost_batches ORDER BY year DESC');
    const years = Array.from(new Set([new Date().getFullYear(), 2026, ...yearsRows.map((r) => r.year)])).sort(
      (a, b) => b - a
    );

    res.json({ batches, years });
  })
);

router.post(
  '/batches',
  requireAuth,
  checkCompostAccess,
  asyncHandler(async (req, res) => {
    if (!hasPermission(req.user, 'create_entry')) {
      return res.status(403).json({
        error: 'Chức danh của bạn chưa được cấp quyền tạo mẻ ủ mới',
      });
    }
    const normalized = await normalizeBatchInput(req.body || {});
    if (!String(normalized.estimated_output || '').trim()) {
      return res.status(400).json({
        error:
          'Bắt buộc nhập khối lượng phân tươi (tấn) khi tạo mẻ ủ mới! / ຕ້ອງປ້ອນປະລິມານຝຸ່ນສົດ (ໂຕນ) ເມື່ອສ້າງກອງຝຸ່ນໃໝ່!',
      });
    }
    const photosMap = sanitizeTempPhotos(req.body?.temp_photos);
    const missingPhotos = findMissingTempPhotos(null, normalized, photosMap);
    if (missingPhotos.length > 0) {
      return res.status(400).json({
        error: buildMissingPhotoError(missingPhotos),
        missing_photos: missingPhotos,
      });
    }
    const { batch: saved, changedKeys } = await saveBatch(normalized, req.user, null, photosMap);
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      saved.id,
      'create',
      req.user.username,
      JSON.stringify({ start_date: saved.start_date, batch_code: saved.batch_code, fields: changedKeys }),
    ]);
    res.status(201).json({ batch: saved });
  })
);

router.put(
  '/batches/:id',
  requireAuth,
  checkCompostAccess,
  asyncHandler(async (req, res) => {
    if (!hasPermission(req.user, 'create_entry') && !hasPermission(req.user, 'edit_locked')) {
      return res.status(403).json({
        error: 'Chức danh của bạn chưa được cấp quyền cập nhật dữ liệu',
      });
    }
    const existingRow = await dbGet('SELECT * FROM compost_batches WHERE id = ?', [req.params.id]);
    if (!existingRow) {
      return res.status(404).json({ error: 'Không tìm thấy mẻ ủ / ບໍ່ພົບຂໍ້ມູນກອງຝຸ່ນ' });
    }
    const existing = hydrateBatch(existingRow);
    const normalized = await normalizeBatchInput({ ...req.body, id: req.params.id }, existing);
    const lockCheck = enforceWorkerLock(existing, normalized, req.user);
    if (!lockCheck.allowed) {
      return res.status(403).json({
        error:
          'Các ngày đã nhập trước đó bị khóa — chỉ Quản lý hoặc Admin mới được sửa / ຂໍ້ມູນທີ່ບັນທຶກແລ້ວຖືກລັອກ — ສະເພາະຜູ້ຈັດການ ຫຼື ແອັດມິນຈຶ່ງແກ້ໄຂໄດ້',
      });
    }
    const photosMap = sanitizeTempPhotos(req.body?.temp_photos);
    const missingPhotos = findMissingTempPhotos(existing, lockCheck.data, photosMap);
    if (missingPhotos.length > 0) {
      return res.status(400).json({
        error: buildMissingPhotoError(missingPhotos),
        missing_photos: missingPhotos,
      });
    }
    const { batch: saved, changedKeys } = await saveBatch(lockCheck.data, req.user, existing, photosMap);
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      saved.id,
      'update',
      req.user.username,
      JSON.stringify({ updated_at: saved.updated_at, fields: changedKeys }),
    ]);
    res.json({ batch: saved });
  })
);

router.delete(
  '/batches/:id',
  requireAuth,
  checkCompostAccess,
  asyncHandler(async (req, res) => {
    if (!hasPermission(req.user, 'delete_record')) {
      return res.status(403).json({ error: 'Chức danh của bạn chưa được cấp quyền xóa mẻ ủ' });
    }
    await deleteBatchPhotos(req.params.id);
    await dbRun('DELETE FROM compost_batches WHERE id = ?', [req.params.id]);
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      req.params.id,
      'delete',
      req.user.username,
      '',
    ]);
    res.json({ ok: true });
  })
);

router.get(
  '/photos/:id',
  requireAuth,
  checkCompostAccess,
  asyncHandler(async (req, res) => {
    await ensurePhotoTable();
    const row = await dbGet(
      'SELECT id, r2_key, image_data FROM compost_temp_photos WHERE id = ?',
      [req.params.id]
    );
    if (!row) {
      return res.status(404).json({ error: 'Không tìm thấy ảnh / ບໍ່ພົບຮູບພາບ' });
    }

    const r2 = getRuntimeBinding('PHOTOS_BUCKET');
    if (row.r2_key && r2) {
      const obj = await r2.get(row.r2_key);
      if (obj) {
        const ab = await obj.arrayBuffer();
        res.setHeader('Content-Type', obj.httpMetadata?.contentType || 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
        res.setHeader('X-Photo-Storage', 'r2');
        return res.send(Buffer.from(ab));
      }
    }

    if (!row.image_data) {
      return res.status(404).json({ error: 'Không tìm thấy ảnh / ບໍ່ພົບຮູບພາບ' });
    }
    const parsed = parsePhotoDataUrl(row.image_data);
    if (!parsed) {
      return res.status(500).json({ error: 'Invalid photo data' });
    }
    res.setHeader('Content-Type', parsed.mime);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Photo-Storage', 'sqlite');
    res.send(parsed.buffer);
  })
);

router.get(
  '/batches/:id/photos',
  requireAuth,
  checkCompostAccess,
  asyncHandler(async (req, res) => {
    await ensurePhotoTable();
    const photos = await dbAll(
      `SELECT id, batch_id, field_key, temp_value, captured_at, captured_by, captured_username
       FROM compost_temp_photos
       WHERE batch_id = ?
       ORDER BY captured_at DESC`,
      [req.params.id]
    );
    res.json({ photos });
  })
);

router.post(
  '/batches/sync',
  requireAuth,
  checkCompostAccess,
  asyncHandler(async (req, res) => {
    const { mutations = [] } = req.body || {};
    let applied = 0;

    for (const mut of mutations) {
      if (!mut || !mut.type) continue;
      if (mut.type === 'delete') {
        if (hasPermission(req.user, 'delete_record') && mut.id) {
          await deleteBatchPhotos(mut.id);
          await dbRun('DELETE FROM compost_batches WHERE id = ?', [mut.id]);
          applied++;
        }
      } else if (mut.type === 'upsert' && mut.data) {
        if (!hasPermission(req.user, 'create_entry') && !hasPermission(req.user, 'edit_locked')) {
          continue;
        }
        const existingRow = mut.data.id
          ? await dbGet('SELECT * FROM compost_batches WHERE id = ?', [mut.data.id])
          : null;
        const existing = existingRow ? hydrateBatch(existingRow) : null;
        const normalized = await normalizeBatchInput(mut.data, existing);
        const lockCheck = enforceWorkerLock(existing, normalized, req.user);
        const photosMap = sanitizeTempPhotos(mut.data.temp_photos);
        const missingPhotos = findMissingTempPhotos(existing, lockCheck.data, photosMap);
        if (missingPhotos.length > 0) {
          continue;
        }
        await saveBatch(lockCheck.data, req.user, existing, photosMap);
        applied++;
      }
    }

    const rows = await dbAll('SELECT * FROM compost_batches ORDER BY start_date ASC, created_at ASC');
    res.json({ ok: true, applied, batches: rows.map(hydrateBatch) });
  })
);

async function handleExcelExport(req, res) {
  if (!hasPermission(req.user, 'export_excel')) {
    return res.status(403).json({ error: 'Chức danh của bạn chưa được cấp quyền xuất file Excel' });
  }
  try {
    const params = req.method === 'POST' ? req.body : req.query;
    const year = params.year && params.year !== 'all' ? Number(params.year) : new Date().getFullYear();
    const formNo = params.formNo || '';
    const effectiveDate = params.effectiveDate || '14/02/2024';
    const dateFormat = params.dateFormat || 'dd/mm/yy';
    const moldFormat = params.moldFormat || 'both';
    const pageMode = params.pageMode || 'expand';
    const ids = Array.isArray(params.ids)
      ? params.ids
      : typeof params.ids === 'string' && params.ids.trim()
      ? params.ids.split(',')
      : null;

    let rows;
    if (ids && ids.length > 0) {
      const placeholders = ids.map(() => '?').join(',');
      rows = await dbAll(
        `SELECT * FROM compost_batches WHERE id IN (${placeholders}) ORDER BY start_date ASC, created_at ASC`,
        ids
      );
    } else if (params.year === 'all') {
      rows = await dbAll('SELECT * FROM compost_batches ORDER BY start_date ASC, created_at ASC');
    } else {
      rows = await dbAll(
        'SELECT * FROM compost_batches WHERE year = ? ORDER BY start_date ASC, created_at ASC',
        [year]
      );
    }

    const batches = rows.map(hydrateBatch);
    const buffer = await generateCompostExcel(batches, {
      year,
      formNo,
      effectiveDate,
      dateFormat,
      moldFormat,
      pageMode,
    });

    const filename = `G-LJ-TC-08-F1_NHAT-KY-U-PHAN_${year}${formNo ? `_No-${String(formNo).replace(/[^a-zA-Z0-9_-]/g, '')}` : ''}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    console.error('Excel export error:', err);
    res.status(500).json({ error: 'Lỗi xuất file Excel: ' + err.message });
  }
}

router.get('/export/xlsx', requireAuth, checkCompostAccess, handleExcelExport);
router.post('/export/xlsx', requireAuth, checkCompostAccess, handleExcelExport);

export default router;

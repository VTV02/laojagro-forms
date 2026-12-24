import express from 'express';
import crypto from 'node:crypto';
import {
  dbAll,
  dbGet,
  dbRun,
  ensureWellMonitorTables,
  getRuntimeBinding,
} from '../../db.js';
import {
  canUserAccessForm,
  getFormAccessDeniedMessage,
  getFormAccessInfo,
  requireAuth,
} from '../../middleware/auth.js';
import { hasPermission } from '../../permissions.js';
import { generateWellMonitorExcel } from '../../wellExcelExporter.js';
import {
  DEFAULT_WELL_COUNT,
  computeWellMonthLedger,
  getDaysInMonth,
  getPrevYm,
  parseYm,
  safeJsonParse,
  toNullableNum,
} from './calc.js';

const router = express.Router();
const MODULE_KEY = 'well_monitor';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function checkWellAccess(req, res, next) {
  try {
    await ensureWellMonitorTables();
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

export async function getWellMonitorRecordCount() {
  try {
    await ensureWellMonitorTables();
    const row = await dbGet('SELECT COUNT(*) AS cnt FROM well_daily_logs');
    return row?.cnt || 0;
  } catch {
    return 0;
  }
}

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

function parsePhotoDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const mime = m[1] === 'image/jpg' ? 'image/jpeg' : m[1];
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { mime, ext, buffer: Buffer.from(m[2], 'base64') };
}

function sanitizePhotosMap(raw, keyRegex) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!keyRegex.test(k)) continue;
    if (isValidPhotoDataUrl(v)) out[k] = v;
  }
  return out;
}

async function saveWellPhoto({ ym, logDate = '', fieldKey, readingValue = null, dataUrl, actorUser }) {
  const parsed = parsePhotoDataUrl(dataUrl);
  if (!parsed) return null;

  const id = crypto.randomUUID();
  const r2 = getRuntimeBinding('PHOTOS_BUCKET');
  let r2Key = '';
  let inlineFallback = '';

  if (r2) {
    r2Key = `well-monitor/${ym}/${logDate || 'month'}/${fieldKey}-${id}.${parsed.ext}`;
    await r2.put(r2Key, parsed.buffer, {
      httpMetadata: {
        contentType: parsed.mime,
        cacheControl: 'private, max-age=31536000, immutable',
      },
      customMetadata: {
        ym,
        logDate,
        fieldKey,
        capturedBy: actorUser?.username || '',
      },
    });
  } else {
    inlineFallback = dataUrl;
  }

  await dbRun(
    `INSERT INTO well_photos (
      id, ym, log_date, field_key, reading_value, image_data, r2_key, captured_by, captured_username
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      ym,
      logDate,
      fieldKey,
      readingValue,
      inlineFallback,
      r2Key,
      actorUser?.full_name || actorUser?.username || '',
      actorUser?.username || '',
    ]
  );

  return id;
}

async function deleteDayPhotos(logDate) {
  const rows = await dbAll('SELECT id, r2_key FROM well_photos WHERE log_date = ?', [logDate]);
  const r2 = getRuntimeBinding('PHOTOS_BUCKET');
  if (r2) {
    for (const r of rows) {
      if (r.r2_key) {
        try {
          await r2.delete(r.r2_key);
        } catch {
          // ignore R2 cleanup errors
        }
      }
    }
  }
  await dbRun('DELETE FROM well_photos WHERE log_date = ?', [logDate]);
}

async function deleteOpeningPhotos(ym, wellKey = null) {
  const rows = wellKey
    ? await dbAll(
        "SELECT id, r2_key FROM well_photos WHERE ym = ? AND log_date = '' AND field_key = ?",
        [ym, `opening_${wellKey}`]
      )
    : await dbAll(
        "SELECT id, r2_key FROM well_photos WHERE ym = ? AND log_date = '' AND field_key LIKE 'opening_%'",
        [ym]
      );
  const r2 = getRuntimeBinding('PHOTOS_BUCKET');
  if (r2) {
    for (const r of rows) {
      if (r.r2_key) {
        try {
          await r2.delete(r.r2_key);
        } catch {
          // ignore R2 cleanup errors
        }
      }
    }
  }
  if (wellKey) {
    await dbRun(
      "DELETE FROM well_photos WHERE ym = ? AND log_date = '' AND field_key = ?",
      [ym, `opening_${wellKey}`]
    );
  } else {
    await dbRun(
      "DELETE FROM well_photos WHERE ym = ? AND log_date = '' AND field_key LIKE 'opening_%'",
      [ym]
    );
  }
}

function parseLogDate(raw) {
  const m = String(raw || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  return {
    year,
    month,
    day,
    ym: `${year}-${String(month).padStart(2, '0')}`,
    logDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

function dedupeOperatorNames(raw) {
  const parts = String(raw || '')
    .split(/[,\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set();
  const unique = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(p);
  }
  return unique.join(', ');
}

function mergeOperatorNames(existingName, actorName) {
  const cleanActor = String(actorName || '').trim();
  const cleanExisting = dedupeOperatorNames(existingName);
  if (!cleanActor) return cleanExisting;
  if (!cleanExisting) return cleanActor;
  return dedupeOperatorNames(`${cleanExisting}, ${cleanActor}`);
}

/**
 * Loads DB rows for `ym` (and `prevYm` for automatic carryover) and returns the full computed ledger.
 */
async function buildMonthResponse(ymStr) {
  const parsed = parseYm(ymStr);
  if (!parsed) {
    const err = new Error('Định dạng tháng không hợp lệ (YYYY-MM)');
    err.status = 400;
    throw err;
  }
  const { year, month, ym } = parsed;
  const prev = getPrevYm(year, month);

  const [monthRow, prevMonthRow, dailyRows, prevDailyRows, monthListRows] = await Promise.all([
    dbGet('SELECT * FROM well_months WHERE ym = ?', [ym]),
    dbGet('SELECT * FROM well_months WHERE ym = ?', [prev.ym]),
    dbAll('SELECT * FROM well_daily_logs WHERE ym = ? ORDER BY day_num ASC', [ym]),
    dbAll('SELECT * FROM well_daily_logs WHERE ym = ? ORDER BY day_num ASC', [prev.ym]),
    dbAll(
      `SELECT DISTINCT ym FROM (
         SELECT ym FROM well_months
         UNION
         SELECT ym FROM well_daily_logs
       ) ORDER BY ym DESC`
    ),
  ]);

  const wellCount = Math.max(DEFAULT_WELL_COUNT, Number(monthRow?.well_count || DEFAULT_WELL_COUNT));
  const manualOpeningMeters = safeJsonParse(monthRow?.opening_meters_json, {});
  const waterLevels = safeJsonParse(monthRow?.water_levels_json, {});
  const monthMeta = safeJsonParse(monthRow?.meta_json, {});

  // Compute automatic carryover from previous month's latest recorded meter reading per well
  const prevManualOpening = safeJsonParse(prevMonthRow?.opening_meters_json, {});
  const prevMonthMeta = safeJsonParse(prevMonthRow?.meta_json, {});
  const prevWaterLevels = safeJsonParse(prevMonthRow?.water_levels_json, {});
  const carryoverOpeningMeters = {};
  const carryoverDates = {};
  const carryoverPhotoIds = {};

  for (let w = 1; w <= wellCount; w++) {
    const k = String(w);
    let latestVal = toNullableNum(prevManualOpening?.[k]);
    let latestDate = latestVal !== null ? `${prev.ym}-00` : '';
    let latestPhotoId = latestVal !== null ? prevMonthMeta?.opening_meta?.[k]?.photoId || null : null;
    for (const r of prevDailyRows) {
      const mObj = safeJsonParse(r.meters_json, {});
      const metaObj = safeJsonParse(r.field_meta, {});
      const v = toNullableNum(mObj[k]);
      if (v !== null) {
        latestVal = v;
        latestDate = r.log_date;
        latestPhotoId = metaObj?.[k]?.photoId || latestPhotoId;
      }
    }
    if (latestVal !== null) {
      carryoverOpeningMeters[k] = latestVal;
      carryoverDates[k] = latestDate;
      if (latestPhotoId) carryoverPhotoIds[k] = latestPhotoId;
    }
  }

  const dailyLogsByDay = {};
  for (const r of dailyRows) {
    dailyLogsByDay[r.day_num] = {
      log_date: r.log_date,
      day_num: r.day_num,
      meters: safeJsonParse(r.meters_json, {}),
      resets: safeJsonParse(r.resets_json, {}),
      field_meta: safeJsonParse(r.field_meta, {}),
      operator_name: dedupeOperatorNames(r.operator_name || ''),
      notes: r.notes || '',
      created_by: r.created_by || '',
      updated_by: r.updated_by || '',
      updated_at: r.updated_at || '',
    };
  }

  const ledger = computeWellMonthLedger({
    year,
    month,
    wellCount,
    manualOpeningMeters,
    carryoverOpeningMeters,
    carryoverDates,
    dailyLogsByDay,
    waterLevels,
    prevWaterLevels,
  });

  const availableMonths = Array.from(new Set([ym, ...monthListRows.map((r) => r.ym)])).sort((a, b) =>
    b.localeCompare(a)
  );

  return {
    ...ledger,
    manualOpeningMeters,
    carryoverPhotoIds,
    monthMeta,
    notes: monthRow?.notes || '',
    availableMonths,
  };
}

// --- GET MONTHLY LEDGER ---
router.get(
  '/month',
  requireAuth,
  checkWellAccess,
  asyncHandler(async (req, res) => {
    const now = new Date();
    const defaultYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const ym = String(req.query.ym || defaultYm).trim();
    const data = await buildMonthResponse(ym);
    res.json(data);
  })
);

// --- UPDATE OPENING METERS (ROW 6) ---
router.put(
  '/month/:ym/opening',
  requireAuth,
  checkWellAccess,
  asyncHandler(async (req, res) => {
    const parsed = parseYm(req.params.ym);
    if (!parsed) {
      return res.status(400).json({ error: 'Định dạng tháng không hợp lệ (YYYY-MM)' });
    }
    const { year, month, ym } = parsed;
    const canCreate = hasPermission(req.user, 'create_entry');
    const canEditLocked = hasPermission(req.user, 'edit_locked');
    const canDelete = hasPermission(req.user, 'delete_record');
    const isWorker = !canEditLocked;
    if (!canCreate && !canEditLocked && !canDelete) {
      return res.status(403).json({
        error: 'Chức danh của bạn chưa được cấp quyền nhập hoặc chỉnh sửa dữ liệu',
      });
    }
    const existingRow = await dbGet('SELECT * FROM well_months WHERE ym = ?', [ym]);
    const existingOpening = safeJsonParse(existingRow?.opening_meters_json, {});
    const existingMeta = safeJsonParse(existingRow?.meta_json, {});
    const openingMeta = { ...(existingMeta.opening_meta || {}) };
    const currentLedger = await buildMonthResponse(ym);
    const carryoverPhotoIds = currentLedger.carryoverPhotoIds || {};

    const incomingMeters = req.body?.opening_meters && typeof req.body.opening_meters === 'object'
      ? req.body.opening_meters
      : {};
    const photosMap = sanitizePhotosMap(req.body?.photos, /^opening_\d+$/);

    const nextOpening = { ...existingOpening };
    const violated = [];
    const missingPhotos = [];
    const pendingOps = [];
    const changedWells = [];
    const nowIso = new Date().toISOString();
    const actorName = req.user.full_name || req.user.username;

    // Pass 1: Validate all wells before saving any photos or DB writes
    for (let w = 1; w <= DEFAULT_WELL_COUNT; w++) {
      const k = String(w);
      if (!(k in incomingMeters)) continue;
      const prevVal = toNullableNum(existingOpening[k]);
      const nextVal = toNullableNum(incomingMeters[k]);
      if (nextVal !== null && nextVal < 0) {
        return res.status(400).json({ error: `Chỉ số Giếng ${w} không được âm` });
      }
      const photoKey = `opening_${k}`;
      if (String(prevVal ?? '') === String(nextVal ?? '')) {
        if (nextVal !== null && photosMap[photoKey] && (!isWorker || !openingMeta[k]?.photoId)) {
          pendingOps.push({ kind: 'photo_only', k, nextVal, photoKey });
        }
        continue;
      }

      if (prevVal === null && nextVal !== null && !canCreate && !canEditLocked) {
        return res.status(403).json({
          error: 'Chức danh của bạn chưa được cấp quyền nhập dữ liệu mới',
        });
      }
      if (prevVal !== null && nextVal === null && !canDelete && !canEditLocked) {
        violated.push(`GK${k.padStart(2, '0')}`);
        continue;
      }
      if (prevVal !== null && nextVal !== null && !canEditLocked) {
        violated.push(`GK${k.padStart(2, '0')}`);
        continue;
      }

      const inheritedPhotoId = !isWorker ? carryoverPhotoIds[k] || null : null;
      const isAdminEditingExisting = !isWorker && prevVal !== null;
      if (
        nextVal !== null &&
        !isAdminEditingExisting &&
        !photosMap[photoKey] &&
        !openingMeta[k]?.photoId &&
        !inheritedPhotoId
      ) {
        missingPhotos.push(photoKey);
        continue;
      }

      pendingOps.push({ kind: 'update', k, nextVal, photoKey, inheritedPhotoId });
    }

    if (violated.length > 0) {
      return res.status(403).json({
        error: `Chỉ số đầu kỳ (${violated.join(', ')}) đã khóa. Chỉ Quản lý/Admin mới được sửa.`,
        locked_fields: violated,
      });
    }

    if (missingPhotos.length > 0) {
      const wellLabels = missingPhotos.map((k) => `Giếng ${k.replace('opening_', '')}`).join(', ');
      return res.status(400).json({
        error: `Bắt buộc chụp ảnh đồng hồ đầu kỳ (${wellLabels}) trước khi lưu! / ຕ້ອງຖ່າຍຮູບໜ້າໂມງນ້ຳກ່ອນບັນທຶກ!`,
        missing_photos: missingPhotos,
      });
    }

    // Pass 2: Persist photos & apply changes
    for (const op of pendingOps) {
      const { kind, k, nextVal, photoKey, inheritedPhotoId } = op;
      if (kind === 'photo_only') {
        const photoId = await saveWellPhoto({
          ym,
          logDate: '',
          fieldKey: photoKey,
          readingValue: nextVal,
          dataUrl: photosMap[photoKey],
          actorUser: req.user,
        });
        openingMeta[k] = {
          ...(openingMeta[k] || { by: actorName, username: req.user.username, at: nowIso }),
          photoId,
        };
        changedWells.push(k);
        continue;
      }

      if (nextVal === null) {
        await deleteOpeningPhotos(ym, k);
        delete nextOpening[k];
        delete openingMeta[k];
      } else {
        nextOpening[k] = nextVal;
        let photoId = openingMeta[k]?.photoId || inheritedPhotoId || null;
        if (photosMap[photoKey]) {
          photoId = await saveWellPhoto({
            ym,
            logDate: '',
            fieldKey: photoKey,
            readingValue: nextVal,
            dataUrl: photosMap[photoKey],
            actorUser: req.user,
          });
        }
        openingMeta[k] = {
          by: actorName,
          username: req.user.username,
          at: nowIso,
          ...(photoId ? { photoId } : {}),
        };
      }
      changedWells.push(k);
    }

    const nextMeta = { ...existingMeta, opening_meta: openingMeta };

    await dbRun(
      `INSERT INTO well_months (ym, year, month, well_count, opening_meters_json, water_levels_json, meta_json, notes, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(ym) DO UPDATE SET
         opening_meters_json = excluded.opening_meters_json,
         meta_json = excluded.meta_json,
         updated_by = excluded.updated_by,
         updated_at = datetime('now')`,
      [
        ym,
        year,
        month,
        DEFAULT_WELL_COUNT,
        JSON.stringify(nextOpening),
        existingRow?.water_levels_json || '{}',
        JSON.stringify(nextMeta),
        existingRow?.notes || '',
        req.user.username,
      ]
    );

    if (changedWells.length > 0) {
      await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
        `well:${ym}`,
        'well_opening_update',
        req.user.username,
        JSON.stringify({ ym, wells: changedWells }),
      ]);
    }

    const ledger = await buildMonthResponse(ym);
    res.json({ ok: true, ledger });
  })
);

// --- DELETE ALL MANUAL OPENING METERS FOR A MONTH (Manager/Admin only) ---
router.delete(
  '/month/:ym/opening',
  requireAuth,
  checkWellAccess,
  asyncHandler(async (req, res) => {
    if (!hasPermission(req.user, 'delete_record')) {
      return res.status(403).json({
        error: 'Chức danh của bạn chưa được cấp quyền xóa chỉ số đầu kỳ',
      });
    }
    const parsed = parseYm(req.params.ym);
    if (!parsed) {
      return res.status(400).json({ error: 'Định dạng tháng không hợp lệ (YYYY-MM)' });
    }
    const { ym } = parsed;
    const existingRow = await dbGet('SELECT * FROM well_months WHERE ym = ?', [ym]);
    await deleteOpeningPhotos(ym);
    if (existingRow) {
      const existingMeta = safeJsonParse(existingRow.meta_json, {});
      delete existingMeta.opening_meta;
      await dbRun(
        `UPDATE well_months
         SET opening_meters_json = '{}',
             meta_json = ?,
             updated_by = ?,
             updated_at = datetime('now')
         WHERE ym = ?`,
        [JSON.stringify(existingMeta), req.user.username, ym]
      );
    }
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      `well:${ym}`,
      'well_opening_delete',
      req.user.username,
      JSON.stringify({ ym }),
    ]);
    const ledger = await buildMonthResponse(ym);
    res.json({ ok: true, ledger });
  })
);

// --- UPDATE DAY-01 MONTHLY WATER LEVELS (TABLE 2, ROW 41) ---
router.put(
  '/month/:ym/water-levels',
  requireAuth,
  checkWellAccess,
  asyncHandler(async (req, res) => {
    const parsed = parseYm(req.params.ym);
    if (!parsed) {
      return res.status(400).json({ error: 'Định dạng tháng không hợp lệ (YYYY-MM)' });
    }
    const { year, month, ym } = parsed;
    const canCreate = hasPermission(req.user, 'create_entry');
    const canEditLocked = hasPermission(req.user, 'edit_locked');
    const canDelete = hasPermission(req.user, 'delete_record');
    const isWorker = !canEditLocked;
    if (!canCreate && !canEditLocked && !canDelete) {
      return res.status(403).json({
        error: 'Chức danh của bạn chưa được cấp quyền nhập hoặc chỉnh sửa dữ liệu',
      });
    }
    const existingRow = await dbGet('SELECT * FROM well_months WHERE ym = ?', [ym]);
    const existingLevels = safeJsonParse(existingRow?.water_levels_json, {});
    const existingMeta = safeJsonParse(existingRow?.meta_json, {});
    const levelMeta = { ...(existingMeta.water_level_meta || {}) };

    const incomingLevels = req.body?.water_levels && typeof req.body.water_levels === 'object'
      ? req.body.water_levels
      : {};
    const photosMap = sanitizePhotosMap(req.body?.photos, /^level_\d+$/);

    const nextLevels = { ...existingLevels };
    const violated = [];
    const missingPhotos = [];
    const pendingOps = [];
    const changedWells = [];
    const nowIso = new Date().toISOString();
    const actorName = req.user.full_name || req.user.username;

    // Pass 1: Validate all wells before writing photos or DB
    for (let w = 1; w <= DEFAULT_WELL_COUNT; w++) {
      const k = String(w);
      if (!(k in incomingLevels)) continue;
      const prevVal = toNullableNum(existingLevels[k]);
      const nextVal = toNullableNum(incomingLevels[k]);
      if (nextVal !== null && nextVal < 0) {
        return res.status(400).json({ error: `Mức nước Giếng ${w} không được âm` });
      }
      const photoKey = `level_${k}`;
      if (String(prevVal ?? '') === String(nextVal ?? '')) {
        if (nextVal !== null && photosMap[photoKey] && (!isWorker || !levelMeta[k]?.photoId)) {
          pendingOps.push({ kind: 'photo_only', k, nextVal, photoKey });
        }
        continue;
      }

      if (prevVal === null && nextVal !== null && !canCreate && !canEditLocked) {
        return res.status(403).json({
          error: 'Chức danh của bạn chưa được cấp quyền nhập dữ liệu mới',
        });
      }
      if (prevVal !== null && nextVal === null && !canDelete && !canEditLocked) {
        violated.push(`GK${k.padStart(2, '0')}`);
        continue;
      }
      if (prevVal !== null && nextVal !== null && !canEditLocked) {
        violated.push(`GK${k.padStart(2, '0')}`);
        continue;
      }

      if (nextVal !== null && !photosMap[photoKey] && !levelMeta[k]?.photoId) {
        missingPhotos.push(photoKey);
        continue;
      }

      pendingOps.push({ kind: 'update', k, nextVal, photoKey });
    }

    if (violated.length > 0) {
      return res.status(403).json({
        error: `Mức nước (${violated.join(', ')}) đã khóa. Chỉ Quản lý/Admin mới được sửa.`,
        locked_fields: violated,
      });
    }

    if (missingPhotos.length > 0) {
      const wellLabels = missingPhotos.map((k) => `Giếng ${k.replace('level_', '')}`).join(', ');
      return res.status(400).json({
        error: `Bắt buộc chụp ảnh minh chứng mức nước (${wellLabels}) trước khi lưu! / ຕ້ອງຖ່າຍຮູບລະດັບນ້ຳກ່ອນບັນທຶກ!`,
        missing_photos: missingPhotos,
      });
    }

    // Pass 2: Persist photos & apply changes
    for (const op of pendingOps) {
      const { kind, k, nextVal, photoKey } = op;
      if (kind === 'photo_only') {
        const photoId = await saveWellPhoto({
          ym,
          logDate: '',
          fieldKey: photoKey,
          readingValue: nextVal,
          dataUrl: photosMap[photoKey],
          actorUser: req.user,
        });
        levelMeta[k] = {
          ...(levelMeta[k] || { by: actorName, username: req.user.username, at: nowIso }),
          photoId,
        };
        changedWells.push(k);
        continue;
      }

      if (nextVal === null) {
        delete nextLevels[k];
        delete levelMeta[k];
      } else {
        nextLevels[k] = nextVal;
        let photoId = levelMeta[k]?.photoId || null;
        if (photosMap[photoKey]) {
          photoId = await saveWellPhoto({
            ym,
            logDate: '',
            fieldKey: photoKey,
            readingValue: nextVal,
            dataUrl: photosMap[photoKey],
            actorUser: req.user,
          });
        }
        levelMeta[k] = {
          by: actorName,
          username: req.user.username,
          at: nowIso,
          ...(photoId ? { photoId } : {}),
        };
      }
      changedWells.push(k);
    }

    const nextMeta = { ...existingMeta, water_level_meta: levelMeta };

    await dbRun(
      `INSERT INTO well_months (ym, year, month, well_count, opening_meters_json, water_levels_json, meta_json, notes, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(ym) DO UPDATE SET
         water_levels_json = excluded.water_levels_json,
         meta_json = excluded.meta_json,
         updated_by = excluded.updated_by,
         updated_at = datetime('now')`,
      [
        ym,
        year,
        month,
        DEFAULT_WELL_COUNT,
        existingRow?.opening_meters_json || '{}',
        JSON.stringify(nextLevels),
        JSON.stringify(nextMeta),
        existingRow?.notes || '',
        req.user.username,
      ]
    );

    if (changedWells.length > 0) {
      await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
        `well:${ym}`,
        'well_water_level_update',
        req.user.username,
        JSON.stringify({ ym, wells: changedWells }),
      ]);
    }

    const ledger = await buildMonthResponse(ym);
    res.json({ ok: true, ledger });
  })
);

// --- UPSERT DAILY 9:00 AM WELL METER READINGS ---
router.put(
  '/days/:logDate',
  requireAuth,
  checkWellAccess,
  asyncHandler(async (req, res) => {
    const parsed = parseLogDate(req.params.logDate);
    if (!parsed) {
      return res.status(400).json({ error: 'Ngày ghi nhận không hợp lệ (YYYY-MM-DD)' });
    }
    const { ym, day, logDate } = parsed;
    const canCreate = hasPermission(req.user, 'create_entry');
    const canEditLocked = hasPermission(req.user, 'edit_locked');
    const canDelete = hasPermission(req.user, 'delete_record');
    const isWorker = !canEditLocked;
    if (!canCreate && !canEditLocked && !canDelete) {
      return res.status(403).json({
        error: 'Chức danh của bạn chưa được cấp quyền nhập hoặc chỉnh sửa dữ liệu',
      });
    }
    const actorName = req.user.full_name || req.user.username;

    // Load current month ledger to check exact previous meter reading for every well on `day`
    const currentLedger = await buildMonthResponse(ym);
    const currentDayComputed = currentLedger.days.find((d) => d.day === day);
    const prevMetersByWell = currentDayComputed?.prevMeters || {};

    const existingRow = await dbGet('SELECT * FROM well_daily_logs WHERE log_date = ?', [logDate]);
    const existingMeters = safeJsonParse(existingRow?.meters_json, {});
    const existingResets = safeJsonParse(existingRow?.resets_json, {});
    const existingMeta = safeJsonParse(existingRow?.field_meta, {});

    const incomingMeters = req.body?.meters && typeof req.body.meters === 'object' ? req.body.meters : {};
    const incomingResets = req.body?.resets && typeof req.body.resets === 'object' ? req.body.resets : {};
    const photosMap = sanitizePhotosMap(req.body?.photos, /^meter_\d+$/);

    const nextMeters = { ...existingMeters };
    const nextResets = { ...existingResets };
    const nextMeta = { ...existingMeta };

    const violated = [];
    const missingPhotos = [];
    const changedWells = [];
    const nowIso = new Date().toISOString();

    // Pass 1: Validate ALL 9 wells before saving any photos or DB writes
    const pendingOps = [];
    for (let w = 1; w <= DEFAULT_WELL_COUNT; w++) {
      const k = String(w);
      if (!(k in incomingMeters) && !(k in incomingResets)) continue;

      const prevSaved = toNullableNum(existingMeters[k]);
      const nextVal = k in incomingMeters ? toNullableNum(incomingMeters[k]) : prevSaved;

      if (nextVal !== null && nextVal < 0) {
        return res.status(400).json({ error: `Chỉ số đồng hồ Giếng ${w} không được âm` });
      }

      const rawReset = k in incomingResets ? incomingResets[k] : existingResets[k];
      const nextReset =
        rawReset && rawReset.enabled
          ? {
              enabled: true,
              old_final: toNullableNum(rawReset.old_final),
              reason: String(rawReset.reason || 'Thay đồng hồ mới').trim().slice(0, 120),
            }
          : null;

      const valChanged = String(prevSaved ?? '') !== String(nextVal ?? '');
      const resetChanged = JSON.stringify(existingResets[k] || null) !== JSON.stringify(nextReset);
      const photoKey = `meter_${k}`;

      if (!valChanged && !resetChanged) {
        if (nextVal !== null && photosMap[photoKey] && (!isWorker || !nextMeta[k]?.photoId)) {
          pendingOps.push({ kind: 'photo_only', k, nextVal, photoKey });
        }
        continue;
      }

      // Permission enforcement: create vs edit locked vs delete single cell
      if (prevSaved === null && nextVal !== null && !canCreate && !canEditLocked) {
        return res.status(403).json({
          error: 'Chức danh của bạn chưa được cấp quyền ghi nhận chỉ số mới',
        });
      }
      if (prevSaved !== null && nextVal === null && !canDelete && !canEditLocked) {
        violated.push(`GK${k.padStart(2, '0')}`);
        continue;
      }
      if (prevSaved !== null && nextVal !== null && !canEditLocked) {
        violated.push(`GK${k.padStart(2, '0')}`);
        continue;
      }

      // Validate monotonic meter reading unless meter reset is explicitly enabled
      const prevBaseline = prevMetersByWell[k];
      if (nextVal !== null && prevBaseline !== null && nextVal < prevBaseline && !nextReset) {
        return res.status(400).json({
          error: `Chỉ số đồng hồ Giếng ${w} (${nextVal}) nhỏ hơn kỳ trước (${prevBaseline})! Vui lòng kiểm tra lại số hoặc bật chế độ "Đã thay đồng hồ mới".`,
          anomaly_well: w,
          prev_meter: prevBaseline,
        });
      }

      // Mandatory rear-camera proof photo for every newly recorded well meter reading (all roles)
      if (nextVal !== null && !photosMap[photoKey] && !existingMeta[k]?.photoId) {
        missingPhotos.push(photoKey);
        continue;
      }

      pendingOps.push({ kind: 'update', k, nextVal, nextReset, photoKey });
    }

    if (violated.length > 0) {
      return res.status(403).json({
        error: `Chỉ số đã lưu (${violated.join(', ')}) bị khóa. Chỉ Quản lý/Admin mới được sửa.`,
        locked_fields: violated,
      });
    }

    if (missingPhotos.length > 0) {
      const wellLabels = missingPhotos.map((k) => `Giếng ${k.replace('meter_', '')}`).join(', ');
      return res.status(400).json({
        error: `Bắt buộc chụp ảnh mặt đồng hồ nước (${wellLabels}) trước khi lưu! / ຕ້ອງຖ່າຍຮູບໜ້າໂມງນ້ຳກ່ອນບັນທຶກ!`,
        missing_photos: missingPhotos,
      });
    }

    // Pass 2: Persist photos & apply validated changes atomically
    for (const op of pendingOps) {
      const { kind, k, nextVal, nextReset, photoKey } = op;
      if (kind === 'photo_only') {
        const photoId = await saveWellPhoto({
          ym,
          logDate,
          fieldKey: photoKey,
          readingValue: nextVal,
          dataUrl: photosMap[photoKey],
          actorUser: req.user,
        });
        nextMeta[k] = {
          ...(nextMeta[k] || { by: actorName, username: req.user.username, at: nowIso }),
          photoId,
        };
        changedWells.push(k);
        continue;
      }

      if (nextVal === null) {
        delete nextMeters[k];
        delete nextResets[k];
        delete nextMeta[k];
      } else {
        nextMeters[k] = nextVal;
        if (nextReset) nextResets[k] = nextReset;
        else delete nextResets[k];

        let photoId = nextMeta[k]?.photoId || null;
        if (photosMap[photoKey]) {
          photoId = await saveWellPhoto({
            ym,
            logDate,
            fieldKey: photoKey,
            readingValue: nextVal,
            dataUrl: photosMap[photoKey],
            actorUser: req.user,
          });
        }
        nextMeta[k] = {
          by: actorName,
          username: req.user.username,
          at: nowIso,
          ...(photoId ? { photoId } : {}),
        };
      }
      changedWells.push(k);
    }

    // Operator name (Col V) — deduplicate strictly by comma/newline so names with `·` or `/` never repeat
    let operatorName = dedupeOperatorNames(existingRow?.operator_name || '');
    if (!isWorker && req.body?.operator_name !== undefined && String(req.body.operator_name).trim() !== '') {
      operatorName = dedupeOperatorNames(req.body.operator_name);
    } else if (changedWells.length > 0 || !operatorName) {
      operatorName = mergeOperatorNames(operatorName, actorName);
    }

    const notes =
      req.body?.notes !== undefined
        ? String(req.body.notes || '').trim()
        : existingRow?.notes || '';

    if (Object.keys(nextMeters).length === 0 && !notes) {
      if (existingRow && (canDelete || canEditLocked)) {
        await deleteDayPhotos(logDate);
        await dbRun('DELETE FROM well_daily_logs WHERE log_date = ?', [logDate]);
      }
    } else {
      await dbRun(
        `INSERT INTO well_daily_logs (
          log_date, ym, day_num, meters_json, resets_json, field_meta,
          operator_name, notes, created_by, updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        ON CONFLICT(log_date) DO UPDATE SET
          meters_json = excluded.meters_json,
          resets_json = excluded.resets_json,
          field_meta = excluded.field_meta,
          operator_name = excluded.operator_name,
          notes = excluded.notes,
          updated_by = excluded.updated_by,
          updated_at = datetime('now')`,
        [
          logDate,
          ym,
          day,
          JSON.stringify(nextMeters),
          JSON.stringify(nextResets),
          JSON.stringify(nextMeta),
          operatorName,
          notes,
          existingRow?.created_by || req.user.username,
          req.user.username,
        ]
      );
    }

    if (changedWells.length > 0) {
      await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
        `well:${logDate}`,
        existingRow ? 'well_day_update' : 'well_day_create',
        req.user.username,
        JSON.stringify({ log_date: logDate, wells: changedWells }),
      ]);
    }

    const ledger = await buildMonthResponse(ym);
    const savedDay = ledger.days.find((d) => d.day === day) || null;
    res.json({ ok: true, day: savedDay, ledger });
  })
);

// --- DELETE DAILY LOG (Manager/Admin only) ---
router.delete(
  '/days/:logDate',
  requireAuth,
  checkWellAccess,
  asyncHandler(async (req, res) => {
    if (!hasPermission(req.user, 'delete_record')) {
      return res.status(403).json({ error: 'Chức danh của bạn chưa được cấp quyền xóa dòng dữ liệu' });
    }
    const parsed = parseLogDate(req.params.logDate);
    if (!parsed) {
      return res.status(400).json({ error: 'Ngày không hợp lệ' });
    }
    await deleteDayPhotos(parsed.logDate);
    await dbRun('DELETE FROM well_daily_logs WHERE log_date = ?', [parsed.logDate]);
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      `well:${parsed.logDate}`,
      'well_day_delete',
      req.user.username,
      '',
    ]);
    const ledger = await buildMonthResponse(parsed.ym);
    res.json({ ok: true, ledger });
  })
);

// --- SERVE WELL PROOF PHOTO (R2 or SQLite fallback) ---
router.get(
  '/photos/:id',
  requireAuth,
  checkWellAccess,
  asyncHandler(async (req, res) => {
    const row = await dbGet('SELECT id, r2_key, image_data FROM well_photos WHERE id = ?', [
      req.params.id,
    ]);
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

// --- EXPORT OFFICIAL TEMPLATE EXCEL (.xlsx) ---
router.get(
  '/export/xlsx',
  requireAuth,
  checkWellAccess,
  asyncHandler(async (req, res) => {
    if (!hasPermission(req.user, 'export_excel')) {
      return res.status(403).json({ error: 'Chức danh của bạn chưa được cấp quyền xuất file Excel' });
    }
    const now = new Date();
    const defaultYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const ym = String(req.query.ym || defaultYm).trim();
    const ledger = await buildMonthResponse(ym);
    const buffer = await generateWellMonitorExcel(ledger);
    const filename = `PHIEU-TD-GIENG-KHOAN_${ledger.year}-${String(ledger.month).padStart(2, '0')}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  })
);

export default router;

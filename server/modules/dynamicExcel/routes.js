import express from 'express';
import crypto from 'node:crypto';
import {
  dbAll,
  dbGet,
  dbRun,
  ensureDynamicFormTables,
  ensureWellMonitorTables,
  getRuntimeBinding,
} from '../../db.js';
import {
  canUserAccessForm,
  getFormAccessDeniedMessage,
  requireAdmin,
  requireAuth,
} from '../../middleware/auth.js';
import { hasPermission } from '../../permissions.js';
import {
  colToLetter,
  exportDynamicExcel,
  letterToCol,
  parseExcelTemplate,
} from '../../dynamicExcelEngine.js';

const router = express.Router();
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const VALID_FIELD_TYPES = new Set(['auto_stt', 'text', 'number', 'date', 'boolean']);
const MAX_XLSX_BYTES = 3.5 * 1024 * 1024;

function decodeBase64File(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.includes(';base64,') ? raw.split(';base64,').pop() : raw;
  const buf = Buffer.from(cleaned.trim(), 'base64');
  if (!buf || buf.length < 100) return null;
  return buf;
}

function sanitizeFields(rawFields) {
  if (!Array.isArray(rawFields)) return [];
  const out = [];
  const seenKeys = new Set();
  for (let i = 0; i < rawFields.length; i++) {
    const f = rawFields[i];
    if (!f || typeof f !== 'object') continue;
    const colIndex = Number(f.colIndex) || letterToCol(f.colLetter) || i + 1;
    const colLetter = (f.colLetter ? String(f.colLetter).toUpperCase().replace(/[^A-Z]/g, '') : '') || colToLetter(colIndex);
    const key = String(f.key || `col_${colLetter}`).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) || `col_${colLetter}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const type = VALID_FIELD_TYPES.has(f.type) ? f.type : 'text';
    const label = String(f.label || `Cột ${colLetter}`).trim().slice(0, 140);
    out.push({
      key,
      colIndex,
      colLetter,
      label,
      group: String(f.group || '').trim().slice(0, 120),
      subLabel: String(f.subLabel || label).trim().slice(0, 100),
      type,
      required: Boolean(f.required),
      styleId: f.styleId !== null && f.styleId !== undefined && Number.isFinite(Number(f.styleId)) ? Number(f.styleId) : null,
    });
  }
  return out;
}

function safeParseJson(raw, fallback) {
  if (raw && typeof raw === 'object') return raw;
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export async function getDynamicFormRecordCount(formId) {
  if (!formId) return 0;
  try {
    await ensureDynamicFormTables();
    const row = await dbGet('SELECT COUNT(*) AS cnt FROM dynamic_form_records WHERE form_id = ?', [formId]);
    return row?.cnt || 0;
  } catch {
    return 0;
  }
}

export async function getTemplateSummaryMap() {
  await ensureDynamicFormTables();
  const rows = await dbAll(
    'SELECT form_id, file_name, sheet_name, data_start_row, schema_json FROM form_templates'
  );
  const map = new Map();
  for (const r of rows) {
    const fields = safeParseJson(r.schema_json, []);
    map.set(r.form_id, {
      file_name: r.file_name,
      sheet_name: r.sheet_name,
      data_start_row: r.data_start_row,
      field_count: Array.isArray(fields) ? fields.length : 0,
    });
  }
  return map;
}

export async function saveFormTemplate(formId, templatePayload, actorUser) {
  await ensureDynamicFormTables();
  const existing = await dbGet('SELECT * FROM form_templates WHERE form_id = ?', [formId]);

  let fileBuf = null;
  let parsedFromFile = null;
  const incomingFileName = String(templatePayload?.fileName || existing?.file_name || 'template.xlsx')
    .replace(/[/\\:*?"<>|]/g, '_')
    .slice(0, 120);

  if (templatePayload?.fileBase64) {
    fileBuf = decodeBase64File(templatePayload.fileBase64);
    if (!fileBuf) {
      throw new Error('File Excel tải lên không hợp lệ hoặc bị rỗng');
    }
    if (fileBuf.length > MAX_XLSX_BYTES) {
      throw new Error('File Excel vượt quá giới hạn 3.5 MB');
    }
    parsedFromFile = await parseExcelTemplate(fileBuf, incomingFileName);
  } else if (!existing) {
    throw new Error('Vui lòng chọn file mẫu Excel (.xlsx)');
  }

  const fields = sanitizeFields(
    Array.isArray(templatePayload?.fields) && templatePayload.fields.length > 0
      ? templatePayload.fields
      : parsedFromFile?.fields || safeParseJson(existing?.schema_json, [])
  );
  if (fields.length === 0) {
    throw new Error('Biểu mẫu phải có ít nhất 1 cột dữ liệu');
  }

  const sheetName = String(
    templatePayload?.sheetName || parsedFromFile?.sheetName || existing?.sheet_name || 'Sheet1'
  ).slice(0, 80);
  const sheetPath = String(
    templatePayload?.sheetPath || parsedFromFile?.sheetPath || existing?.sheet_path || 'xl/worksheets/sheet1.xml'
  ).slice(0, 160);
  const headerStartRow = Math.max(
    1,
    Number(templatePayload?.headerStartRow ?? parsedFromFile?.headerStartRow ?? existing?.header_start_row ?? 1)
  );
  const headerEndRow = Math.max(
    headerStartRow,
    Number(templatePayload?.headerEndRow ?? parsedFromFile?.headerEndRow ?? existing?.header_end_row ?? headerStartRow)
  );
  const dataStartRow = Math.max(
    1,
    Number(templatePayload?.dataStartRow ?? parsedFromFile?.dataStartRow ?? existing?.data_start_row ?? headerEndRow + 1)
  );
  const rawFooter = templatePayload?.footerStartRow !== undefined
    ? templatePayload.footerStartRow
    : parsedFromFile
    ? parsedFromFile.footerStartRow
    : existing?.footer_start_row;
  const footerStartRow = rawFooter !== null && rawFooter !== undefined && rawFooter !== '' && Number(rawFooter) > dataStartRow
    ? Number(rawFooter)
    : null;

  let r2Key = existing?.template_r2_key || '';
  let inlineBase64 = existing?.template_data || '';

  if (fileBuf) {
    const r2 = getRuntimeBinding('PHOTOS_BUCKET');
    if (r2) {
      const safeKeyName = incomingFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const nextR2Key = `form-templates/${formId}/${Date.now()}-${safeKeyName}`;
      await r2.put(nextR2Key, fileBuf, {
        httpMetadata: {
          contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
        customMetadata: {
          formId: String(formId),
          fileName: incomingFileName,
          uploadedBy: String(actorUser?.username || ''),
        },
      });
      if (r2Key && r2Key !== nextR2Key) {
        await r2.delete(r2Key).catch((err) => console.error('Old template R2 delete error:', err));
      }
      r2Key = nextR2Key;
      inlineBase64 = '';
    } else {
      r2Key = '';
      inlineBase64 = fileBuf.toString('base64');
    }
  }

  const username = actorUser?.username || '';
  await dbRun(
    `INSERT INTO form_templates (
      form_id, file_name, sheet_name, sheet_path,
      header_start_row, header_end_row, data_start_row, footer_start_row,
      schema_json, template_r2_key, template_data, updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(form_id) DO UPDATE SET
      file_name = excluded.file_name,
      sheet_name = excluded.sheet_name,
      sheet_path = excluded.sheet_path,
      header_start_row = excluded.header_start_row,
      header_end_row = excluded.header_end_row,
      data_start_row = excluded.data_start_row,
      footer_start_row = excluded.footer_start_row,
      schema_json = excluded.schema_json,
      template_r2_key = excluded.template_r2_key,
      template_data = excluded.template_data,
      updated_by = excluded.updated_by,
      updated_at = datetime('now')`,
    [
      formId,
      incomingFileName,
      sheetName,
      sheetPath,
      headerStartRow,
      headerEndRow,
      dataStartRow,
      footerStartRow,
      JSON.stringify(fields),
      r2Key,
      inlineBase64,
      username,
    ]
  );

  // Activate form definition to dynamic_excel
  await dbRun(
    `UPDATE form_definitions SET module_key = 'dynamic_excel', status = 'active' WHERE id = ? AND module_key != 'compost_f1'`,
    [formId]
  );

  return {
    form_id: formId,
    file_name: incomingFileName,
    sheet_name: sheetName,
    sheet_path: sheetPath,
    header_start_row: headerStartRow,
    header_end_row: headerEndRow,
    data_start_row: dataStartRow,
    footer_start_row: footerStartRow,
    fields,
  };
}

export async function deleteDynamicFormAssets(formId) {
  await ensureDynamicFormTables();
  const tpl = await dbGet('SELECT template_r2_key FROM form_templates WHERE form_id = ?', [formId]);
  const r2 = getRuntimeBinding('PHOTOS_BUCKET');
  if (tpl?.template_r2_key && r2) {
    await r2.delete(tpl.template_r2_key).catch((err) => console.error('Template R2 delete error:', err));
  }
  await dbRun('DELETE FROM dynamic_form_records WHERE form_id = ?', [formId]);
  await dbRun('DELETE FROM form_templates WHERE form_id = ?', [formId]);
}

async function loadTemplateBuffer(tplRow) {
  if (!tplRow) return null;
  const r2 = getRuntimeBinding('PHOTOS_BUCKET');
  if (tplRow.template_r2_key && r2) {
    const obj = await r2.get(tplRow.template_r2_key);
    if (obj) {
      return Buffer.from(await obj.arrayBuffer());
    }
  }
  if (tplRow.template_data) {
    return Buffer.from(tplRow.template_data, 'base64');
  }
  return null;
}

async function loadAccessibleForm(req, res) {
  await ensureWellMonitorTables();
  const form = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [req.params.formId]);
  if (!form) {
    res.status(404).json({ error: 'Không tìm thấy biểu mẫu / ບໍ່ພົບແບບຟອມ' });
    return null;
  }
  if (!canUserAccessForm(req.user, form)) {
    res.status(403).json({
      error: getFormAccessDeniedMessage(req.user, form),
    });
    return null;
  }
  return form;
}

function hydrateRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    form_id: row.form_id,
    record_date: row.record_date || '',
    data: safeParseJson(row.data_json, {}),
    field_meta: safeParseJson(row.field_meta, {}),
    status: row.status || 'active',
    created_by: row.created_by || '',
    updated_by: row.updated_by || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function sanitizeRecordData(rawData, fields) {
  const out = {};
  const src = rawData && typeof rawData === 'object' ? rawData : {};
  for (const f of fields) {
    if (f.type === 'auto_stt') continue;
    const v = src[f.key];
    if (v === null || v === undefined || String(v).trim() === '') {
      out[f.key] = '';
      continue;
    }
    if (f.type === 'number') {
      const n = Number(String(v).replace(',', '.'));
      out[f.key] = Number.isFinite(n) ? n : String(v).trim();
    } else if (f.type === 'boolean') {
      const s = String(v).trim().toLowerCase();
      out[f.key] = s === 'yes' || s === 'true' || s === 'có' || s === '1' ? 'yes' : s === 'no' || s === 'false' || s === 'không' || s === '0' ? 'no' : String(v).trim();
    } else {
      out[f.key] = String(v).trim();
    }
  }
  return out;
}

function computeDynamicFieldMeta(existingRec, nextData, fields, actorUser) {
  const prevData = existingRec?.data || {};
  const prevMeta = existingRec?.field_meta || {};
  const nextMeta = { ...prevMeta };
  const changedKeys = [];
  const nowIso = new Date().toISOString();
  const actorName = actorUser?.full_name || actorUser?.username || 'Unknown';
  const actorUsername = actorUser?.username || '';

  for (const f of fields) {
    if (f.type === 'auto_stt') continue;
    const prevStr = prevData[f.key] === null || prevData[f.key] === undefined ? '' : String(prevData[f.key]).trim();
    const nextStr = nextData[f.key] === null || nextData[f.key] === undefined ? '' : String(nextData[f.key]).trim();
    if (prevStr === nextStr) continue;
    changedKeys.push(f.key);
    if (!nextStr) {
      delete nextMeta[f.key];
    } else {
      const existingEntry = prevMeta[f.key];
      const entry = { by: actorName, username: actorUsername, at: nowIso };
      if (existingEntry && existingEntry.username && existingEntry.username !== actorUsername && prevStr) {
        entry.origBy = existingEntry.origBy || existingEntry.by;
        entry.origAt = existingEntry.origAt || existingEntry.at;
      }
      nextMeta[f.key] = entry;
    }
  }
  return { field_meta: nextMeta, changedKeys };
}

// --- 1. Parse uploaded Excel template (Admin preview before saving) ---
router.post(
  '/parse-excel',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { fileName = 'template.xlsx', fileBase64 } = req.body || {};
    const buf = decodeBase64File(fileBase64);
    if (!buf) {
      return res.status(400).json({ error: 'Vui lòng chọn file Excel (.xlsx) hợp lệ' });
    }
    if (buf.length > MAX_XLSX_BYTES) {
      return res.status(400).json({ error: 'File Excel vượt quá giới hạn 3.5 MB' });
    }
    try {
      const parsed = await parseExcelTemplate(buf, String(fileName));
      res.json({ parsed });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Không thể đọc cấu trúc file Excel này' });
    }
  })
);

// --- 2. Get template metadata for a dynamic form ---
router.get(
  '/:formId/template',
  requireAuth,
  asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(req, res);
    if (!form) return;
    await ensureDynamicFormTables();
    const tpl = await dbGet(
      `SELECT form_id, file_name, sheet_name, sheet_path,
              header_start_row, header_end_row, data_start_row, footer_start_row,
              schema_json, updated_by, updated_at
       FROM form_templates WHERE form_id = ?`,
      [form.id]
    );
    if (!tpl) {
      return res.status(404).json({ error: 'Biểu mẫu chưa có file template Excel' });
    }
    res.json({
      form,
      template: {
        ...tpl,
        fields: safeParseJson(tpl.schema_json, []),
      },
    });
  })
);

// --- 3. Upload / update Excel template & field schema (Admin) ---
router.put(
  '/:formId/template',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const form = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [req.params.formId]);
    if (!form) {
      return res.status(404).json({ error: 'Không tìm thấy biểu mẫu' });
    }
    if (form.module_key === 'compost_f1') {
      return res.status(400).json({ error: 'Biểu mẫu G-LJ-TC-08-F1 dùng bộ xuất chuyên dụng riêng' });
    }
    try {
      const saved = await saveFormTemplate(form.id, req.body || {}, req.user);
      const updatedForm = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [form.id]);
      await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
        form.id,
        'upload_template',
        req.user.username,
        JSON.stringify({ form_code: form.form_code, file_name: saved.file_name, fields: saved.fields.length }),
      ]);
      res.json({ form: updatedForm, template: saved });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Lỗi lưu file template Excel' });
    }
  })
);

// --- 4. Download original Excel template ---
router.get(
  '/:formId/template/download',
  requireAuth,
  asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(req, res);
    if (!form) return;
    await ensureDynamicFormTables();
    const tpl = await dbGet('SELECT * FROM form_templates WHERE form_id = ?', [form.id]);
    const buf = await loadTemplateBuffer(tpl);
    if (!buf) {
      return res.status(404).json({ error: 'Không tìm thấy file template gốc' });
    }
    const safeName = (tpl.file_name || `${form.form_code}.xlsx`).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(buf);
  })
);

// --- 5. List records for a dynamic form ---
router.get(
  '/:formId/records',
  requireAuth,
  asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(req, res);
    if (!form) return;
    await ensureDynamicFormTables();
    const tpl = await dbGet(
      `SELECT form_id, file_name, sheet_name, sheet_path,
              header_start_row, header_end_row, data_start_row, footer_start_row,
              schema_json, updated_by, updated_at
       FROM form_templates WHERE form_id = ?`,
      [form.id]
    );
    const rows = await dbAll(
      'SELECT * FROM dynamic_form_records WHERE form_id = ? ORDER BY created_at ASC, id ASC',
      [form.id]
    );
    res.json({
      form,
      template: tpl
        ? {
            ...tpl,
            fields: safeParseJson(tpl.schema_json, []),
          }
        : null,
      records: rows.map(hydrateRecord),
    });
  })
);

// --- 6. Create a new record ---
router.post(
  '/:formId/records',
  requireAuth,
  asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(req, res);
    if (!form) return;
    if (!hasPermission(req.user, 'create_entry')) {
      return res.status(403).json({ error: 'Chức danh của bạn chưa được cấp quyền thêm bản ghi mới' });
    }
    await ensureDynamicFormTables();
    const tpl = await dbGet('SELECT schema_json FROM form_templates WHERE form_id = ?', [form.id]);
    if (!tpl) {
      return res.status(400).json({ error: 'Biểu mẫu chưa gắn file template Excel' });
    }
    const fields = safeParseJson(tpl.schema_json, []);
    const cleanData = sanitizeRecordData(req.body?.data || req.body, fields);

    // Check required fields
    const missingReq = fields.filter(
      (f) => f.required && f.type !== 'auto_stt' && (cleanData[f.key] === '' || cleanData[f.key] === undefined)
    );
    if (missingReq.length > 0) {
      return res.status(400).json({
        error: `Vui lòng nhập các mục bắt buộc: ${missingReq.map((f) => f.label).join(', ')}`,
      });
    }

    const firstDateField = fields.find((f) => f.type === 'date');
    const recordDate = (firstDateField && cleanData[firstDateField.key]) || new Date().toISOString().slice(0, 10);
    const { field_meta, changedKeys } = computeDynamicFieldMeta(null, cleanData, fields, req.user);

    const id = crypto.randomUUID();
    await dbRun(
      `INSERT INTO dynamic_form_records (id, form_id, record_date, data_json, field_meta, status, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
      [id, form.id, String(recordDate), JSON.stringify(cleanData), JSON.stringify(field_meta), req.user.username, req.user.username]
    );
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      id,
      'dynamic_create',
      req.user.username,
      JSON.stringify({ form_code: form.form_code, fields: changedKeys }),
    ]);

    const saved = await dbGet('SELECT * FROM dynamic_form_records WHERE id = ?', [id]);
    res.status(201).json({ record: hydrateRecord(saved) });
  })
);

// --- 7. Update a record (worker locked from overwriting already-saved cells) ---
router.put(
  '/:formId/records/:recordId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(req, res);
    if (!form) return;
    await ensureDynamicFormTables();
    const existingRow = await dbGet(
      'SELECT * FROM dynamic_form_records WHERE id = ? AND form_id = ?',
      [req.params.recordId, form.id]
    );
    if (!existingRow) {
      return res.status(404).json({ error: 'Không tìm thấy bản ghi / ບໍ່ພົບຂໍ້ມູນ' });
    }
    const existing = hydrateRecord(existingRow);
    const tpl = await dbGet('SELECT schema_json FROM form_templates WHERE form_id = ?', [form.id]);
    const fields = safeParseJson(tpl?.schema_json, []);
    const cleanData = sanitizeRecordData(req.body?.data || req.body, fields);

    if (!hasPermission(req.user, 'create_entry') && !hasPermission(req.user, 'edit_locked')) {
      return res.status(403).json({ error: 'Chức danh của bạn chưa được cấp quyền chỉnh sửa dữ liệu' });
    }
    if (!hasPermission(req.user, 'edit_locked')) {
      for (const f of fields) {
        if (f.type === 'auto_stt') continue;
        const prev = existing.data?.[f.key];
        const prevStr = prev === null || prev === undefined ? '' : String(prev).trim();
        const nextStr = cleanData[f.key] === null || cleanData[f.key] === undefined ? '' : String(cleanData[f.key]).trim();
        if (prevStr !== '' && prevStr !== nextStr) {
          return res.status(403).json({
            error:
              'Các ô đã lưu bị khóa — chỉ Quản lý hoặc Admin mới được sửa / ຂໍ້ມູນທີ່ບັນທຶກແລ້ວຖືກລັອກ — ສະເພາະຜູ້ຈັດການ ຫຼື ແອັດມິນຈຶ່ງແກ້ໄຂໄດ້',
          });
        }
      }
    }

    const firstDateField = fields.find((f) => f.type === 'date');
    const recordDate = (firstDateField && cleanData[firstDateField.key]) || existing.record_date;
    const { field_meta, changedKeys } = computeDynamicFieldMeta(existing, cleanData, fields, req.user);

    await dbRun(
      `UPDATE dynamic_form_records
       SET record_date = ?, data_json = ?, field_meta = ?, updated_by = ?, updated_at = datetime('now')
       WHERE id = ? AND form_id = ?`,
      [String(recordDate || ''), JSON.stringify(cleanData), JSON.stringify(field_meta), req.user.username, existing.id, form.id]
    );
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      existing.id,
      'dynamic_update',
      req.user.username,
      JSON.stringify({ form_code: form.form_code, fields: changedKeys }),
    ]);

    const saved = await dbGet('SELECT * FROM dynamic_form_records WHERE id = ?', [existing.id]);
    res.json({ record: hydrateRecord(saved) });
  })
);

// --- 8. Delete a record (Manager & Admin only) ---
router.delete(
  '/:formId/records/:recordId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(req, res);
    if (!form) return;
    if (!hasPermission(req.user, 'delete_record')) {
      return res.status(403).json({ error: 'Chức danh của bạn chưa được cấp quyền xóa bản ghi' });
    }
    await ensureDynamicFormTables();
    await dbRun('DELETE FROM dynamic_form_records WHERE id = ? AND form_id = ?', [req.params.recordId, form.id]);
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      req.params.recordId,
      'dynamic_delete',
      req.user.username,
      JSON.stringify({ form_code: form.form_code }),
    ]);
    res.json({ ok: true });
  })
);

// --- 9. Export filled .xlsx directly into the uploaded original template ---
router.get(
  '/:formId/export/xlsx',
  requireAuth,
  asyncHandler(async (req, res) => {
    const form = await loadAccessibleForm(req, res);
    if (!form) return;
    if (!hasPermission(req.user, 'export_excel')) {
      return res.status(403).json({ error: 'Chức danh của bạn chưa được cấp quyền xuất file Excel' });
    }
    await ensureDynamicFormTables();
    const tpl = await dbGet('SELECT * FROM form_templates WHERE form_id = ?', [form.id]);
    const buf = await loadTemplateBuffer(tpl);
    if (!buf) {
      return res.status(404).json({ error: 'Không tìm thấy file template gốc để xuất Excel' });
    }
    const rows = await dbAll(
      'SELECT * FROM dynamic_form_records WHERE form_id = ? ORDER BY created_at ASC, id ASC',
      [form.id]
    );
    const records = rows.map(hydrateRecord);
    const dateFormat = req.query.dateFormat === 'dd/mm/yyyy' ? 'dd/mm/yyyy' : 'dd/mm/yy';

    const outBuffer = await exportDynamicExcel(
      buf,
      {
        sheetPath: tpl.sheet_path,
        dataStartRow: tpl.data_start_row,
        footerStartRow: tpl.footer_start_row,
        fields: safeParseJson(tpl.schema_json, []),
      },
      records,
      { dateFormat }
    );

    const safeCode = String(form.form_code || 'FORM').replace(/[^a-zA-Z0-9_-]/g, '_');
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `${safeCode}_${stamp}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(outBuffer);
  })
);

export default router;

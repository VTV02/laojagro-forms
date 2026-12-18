import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  dbAll,
  dbGet,
  dbRun,
  ensureWellMonitorTables,
  getDbPath,
  getEnv,
  getRuntimeBinding,
  isTursoMode,
  exportJsonBackup,
  hashPassword,
  verifyPassword,
  signToken,
} from '../db.js';
import {
  enrichUser,
  canUserAccessForm,
  getFormAccessDeniedMessage,
  parseAllowedFormIds,
  requireAuth,
  requireAdmin,
} from '../middleware/auth.js';
import { getModuleRecordCount } from '../modules/registry.js';
import {
  deleteDynamicFormAssets,
  getTemplateSummaryMap,
  saveFormTemplate,
} from '../modules/dynamicExcel/routes.js';

const router = express.Router();

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// --- HEALTH & AUTH ---
router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    await dbGet('SELECT 1 AS ok');
    res.json({
      ok: true,
      storage: isTursoMode() ? 'turso' : 'local_sqlite',
      photoStorage: getRuntimeBinding('PHOTOS_BUCKET')
        ? 'r2'
        : isTursoMode()
        ? 'turso'
        : 'local_sqlite',
      time: new Date().toISOString(),
    });
  })
);

router.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res
        .status(400)
        .json({ error: 'Vui lòng nhập tài khoản và mật khẩu / ກະລຸນາປ້ອນຊື່ຜູ້ໃຊ້ ແລະ ລະຫັດຜ່ານ' });
    }
    const user = await dbGet('SELECT * FROM users WHERE username = ?', [String(username).trim()]);
    if (!user || !user.active || !verifyPassword(String(password), user.password_hash)) {
      return res
        .status(401)
        .json({ error: 'Sai tài khoản hoặc mật khẩu / ຊື່ຜູ້ໃຊ້ ຫຼື ລະຫັດຜ່ານບໍ່ຖືກຕ້ອງ' });
    }
    const enriched = await enrichUser(user);
    const token = signToken({ id: user.id, username: user.username, role: user.role });
    res.json({ token, user: enriched });
  })
);

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// --- WORKSPACE: DEPARTMENTS & FORM REGISTRY ---
router.get(
  '/workspace',
  requireAuth,
  asyncHandler(async (req, res) => {
    await ensureWellMonitorTables();
    const isAdmin = req.user.role === 'admin';
    const isGlobal = isAdmin || !req.user.department_id;

    const allForms = await dbAll('SELECT * FROM form_definitions ORDER BY is_pinned DESC, created_at ASC');
    const forms = allForms.filter((f) => canUserAccessForm(req.user, f));

    let departments;
    if (isGlobal) {
      departments = await dbAll(
        'SELECT * FROM departments WHERE active = 1 ORDER BY sort_order ASC, created_at ASC'
      );
    } else {
      const deptIdSet = new Set([req.user.department_id, ...forms.map((f) => f.department_id)].filter(Boolean));
      const placeholders = [...deptIdSet].map(() => '?').join(',');
      departments = placeholders
        ? await dbAll(
            `SELECT * FROM departments WHERE active = 1 AND id IN (${placeholders}) ORDER BY sort_order ASC, created_at ASC`,
            [...deptIdSet]
          )
        : [];
    }

    const templateMap = await getTemplateSummaryMap().catch(() => new Map());
    const enrichedForms = await Promise.all(
      forms.map(async (f) => ({
        ...f,
        record_count: await getModuleRecordCount(f.module_key, f.id),
        template_info: templateMap.get(f.id) || null,
      }))
    );

    res.json({ departments, forms: enrichedForms });
  })
);

router.post(
  '/departments',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { code, name_vi, name_lo, description_vi = '', description_lo = '', accent = 'zinc' } = req.body || {};
    if (!code || !name_vi) {
      return res.status(400).json({ error: 'Vui lòng nhập Mã phòng ban và Tên phòng ban' });
    }
    const cleanCode = String(code).trim().toUpperCase();
    const exists = await dbGet('SELECT id FROM departments WHERE code = ?', [cleanCode]);
    if (exists) {
      return res.status(409).json({ error: `Mã phòng ban ${cleanCode} đã tồn tại` });
    }
    const id = `dept-${cleanCode.toLowerCase()}-${Date.now().toString(36).slice(-4)}`;
    const maxSort = (await dbGet('SELECT COALESCE(MAX(sort_order), 0) AS m FROM departments'))?.m || 0;
    await dbRun(
      `INSERT INTO departments (id, code, name_vi, name_lo, description_vi, description_lo, accent, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        cleanCode,
        String(name_vi).trim(),
        String(name_lo || name_vi).trim(),
        String(description_vi).trim(),
        String(description_lo).trim(),
        accent,
        maxSort + 1,
      ]
    );
    res.status(201).json({ department: await dbGet('SELECT * FROM departments WHERE id = ?', [id]) });
  })
);

router.post(
  '/forms',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const {
      department_id,
      form_code,
      title_vi,
      title_lo,
      description_vi = '',
      description_lo = '',
      effective_date = '',
      template = null,
    } = req.body || {};
    if (!department_id || !form_code || !title_vi) {
      return res.status(400).json({ error: 'Vui lòng điền Phòng ban, Mã biểu mẫu và Tên biểu mẫu' });
    }
    const cleanCode = String(form_code).trim().toUpperCase();
    if (await dbGet('SELECT id FROM form_definitions WHERE form_code = ?', [cleanCode])) {
      return res.status(409).json({ error: `Mã biểu mẫu ${cleanCode} đã tồn tại` });
    }
    const id = `form-${crypto.randomUUID().slice(0, 8)}`;
    const hasTemplate = Boolean(template && template.fileBase64);
    await dbRun(
      `INSERT INTO form_definitions (
        id, department_id, form_code, title_vi, title_lo,
        description_vi, description_lo, effective_date, module_key, status, is_pinned
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        id,
        department_id,
        cleanCode,
        String(title_vi).trim(),
        String(title_lo || title_vi).trim(),
        String(description_vi).trim(),
        String(description_lo).trim(),
        effective_date || new Date().toLocaleDateString('en-GB'),
        hasTemplate ? 'dynamic_excel' : 'template_ready',
        hasTemplate ? 'active' : 'coming_soon',
      ]
    );

    if (hasTemplate) {
      try {
        await saveFormTemplate(id, template, req.user);
      } catch (err) {
        await dbRun('DELETE FROM form_definitions WHERE id = ?', [id]);
        return res.status(400).json({ error: err.message || 'File Excel không hợp lệ' });
      }
    }

    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      id,
      'create_form',
      req.user.username,
      JSON.stringify({ form_code: cleanCode, has_template: hasTemplate }),
    ]);

    res.status(201).json({ form: await dbGet('SELECT * FROM form_definitions WHERE id = ?', [id]) });
  })
);

router.put(
  '/forms/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy biểu mẫu' });

    const cleanCode = req.body.form_code !== undefined
      ? String(req.body.form_code).trim().toUpperCase()
      : existing.form_code;
    if (!cleanCode) return res.status(400).json({ error: 'Mã biểu mẫu không được để trống' });

    const dup = await dbGet('SELECT id FROM form_definitions WHERE form_code = ? AND id != ?', [cleanCode, existing.id]);
    if (dup) return res.status(409).json({ error: `Mã biểu mẫu ${cleanCode} đã tồn tại` });

    const deptId = req.body.department_id || existing.department_id;
    const titleVi = req.body.title_vi !== undefined ? String(req.body.title_vi).trim() : existing.title_vi;
    const titleLo = req.body.title_lo !== undefined ? String(req.body.title_lo).trim() || titleVi : existing.title_lo;
    const descVi = req.body.description_vi !== undefined ? String(req.body.description_vi).trim() : existing.description_vi;
    const descLo = req.body.description_lo !== undefined ? String(req.body.description_lo).trim() : existing.description_lo;
    const effDate = req.body.effective_date !== undefined ? String(req.body.effective_date).trim() : existing.effective_date;

    await dbRun(
      `UPDATE form_definitions
       SET department_id = ?, form_code = ?, title_vi = ?, title_lo = ?,
           description_vi = ?, description_lo = ?, effective_date = ?
       WHERE id = ?`,
      [deptId, cleanCode, titleVi, titleLo, descVi, descLo, effDate, existing.id]
    );
    res.json({ form: await dbGet('SELECT * FROM form_definitions WHERE id = ?', [existing.id]) });
  })
);

router.delete(
  '/forms/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy biểu mẫu / ບໍ່ພົບແບບຟອມ' });
    }
    if (existing.module_key === 'compost_f1' || existing.module_key === 'well_monitor') {
      return res.status(400).json({
        error: `Không thể xóa biểu mẫu hệ thống mặc định ${existing.form_code}`,
      });
    }
    await ensureWellMonitorTables();
    await deleteDynamicFormAssets(existing.id);
    await dbRun('DELETE FROM form_definitions WHERE id = ?', [existing.id]);

    // Clean deleted form ID from any user's explicit `allowed_form_ids` list
    const scopedUsers = await dbAll('SELECT id, allowed_form_ids FROM users WHERE allowed_form_ids IS NOT NULL');
    for (const u of scopedUsers) {
      const ids = parseAllowedFormIds(u.allowed_form_ids);
      if (Array.isArray(ids) && ids.includes(existing.id)) {
        const nextIds = ids.filter((fid) => fid !== existing.id);
        await dbRun('UPDATE users SET allowed_form_ids = ? WHERE id = ?', [JSON.stringify(nextIds), u.id]);
      }
    }
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      existing.id,
      'delete_form',
      req.user.username,
      JSON.stringify({ form_code: existing.form_code, title_vi: existing.title_vi }),
    ]);
    res.json({ ok: true });
  })
);

router.put(
  '/forms/:id/pin',
  requireAuth,
  asyncHandler(async (req, res) => {
    await ensureWellMonitorTables();
    const form = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [req.params.id]);
    if (!form) return res.status(404).json({ error: 'Form not found' });
    if (!canUserAccessForm(req.user, form)) {
      return res.status(403).json({ error: getFormAccessDeniedMessage(req.user, form) });
    }
    const nextPin = form.is_pinned ? 0 : 1;
    await dbRun('UPDATE form_definitions SET is_pinned = ? WHERE id = ?', [nextPin, form.id]);
    res.json({ ok: true, is_pinned: nextPin });
  })
);

router.put(
  '/forms/:id/visibility',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureWellMonitorTables();
    const form = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [req.params.id]);
    if (!form) {
      return res.status(404).json({ error: 'Không tìm thấy biểu mẫu / ບໍ່ພົບແບບຟອມ' });
    }
    const nextVisible =
      req.body && typeof req.body.is_visible === 'boolean'
        ? req.body.is_visible
          ? 1
          : 0
        : Number(form.is_visible ?? 1) === 1
        ? 0
        : 1;

    await dbRun('UPDATE form_definitions SET is_visible = ? WHERE id = ?', [nextVisible, form.id]);
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      form.id,
      'toggle_form_visibility',
      req.user.username,
      JSON.stringify({ form_code: form.form_code, is_visible: nextVisible }),
    ]);
    const updated = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [form.id]);
    res.json({ ok: true, form: updated });
  })
);

// --- ADMIN: ASSIGN / REVOKE A USER'S ACCESS TO A SPECIFIC FORM/TEMPLATE ---
router.put(
  '/forms/:id/access',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureWellMonitorTables();
    const form = await dbGet('SELECT * FROM form_definitions WHERE id = ?', [req.params.id]);
    if (!form) {
      return res.status(404).json({ error: 'Không tìm thấy biểu mẫu / ບໍ່ພົບແບບຟອມ' });
    }
    const userId = String(req.body?.user_id || '').trim();
    if (!userId) {
      return res.status(400).json({ error: 'Thiếu user_id' });
    }
    const targetRow = await dbGet('SELECT * FROM users WHERE id = ?', [userId]);
    if (!targetRow) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
    }
    if (targetRow.role === 'admin') {
      return res.status(400).json({ error: 'Tài khoản Admin luôn có toàn quyền mọi biểu mẫu' });
    }

    const resetToDefault = Boolean(req.body?.reset_to_default);
    let nextJson = null;

    if (!resetToDefault) {
      const targetUser = await enrichUser(targetRow);
      const allForms = await dbAll('SELECT * FROM form_definitions');
      const currentSet = Array.isArray(targetUser.allowed_form_ids)
        ? new Set(targetUser.allowed_form_ids)
        : new Set(allForms.filter((f) => canUserAccessForm(targetUser, f)).map((f) => f.id));

      const allowed = Boolean(req.body?.allowed);
      if (allowed) currentSet.add(form.id);
      else currentSet.delete(form.id);

      nextJson = JSON.stringify([...currentSet]);
    }

    await dbRun('UPDATE users SET allowed_form_ids = ? WHERE id = ?', [nextJson, targetRow.id]);
    await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
      targetRow.id,
      'update_user_form_access',
      req.user.username,
      JSON.stringify({
        target_username: targetRow.username,
        form_id: form.id,
        form_code: form.form_code,
        reset_to_default: resetToDefault,
        allowed: resetToDefault ? null : Boolean(req.body?.allowed),
      }),
    ]);

    const updated = await dbGet('SELECT * FROM users WHERE id = ?', [targetRow.id]);
    res.json({ ok: true, user: await enrichUser(updated) });
  })
);

// --- ADMIN USER MANAGEMENT ---
router.get(
  '/users',
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    await ensureWellMonitorTables();
    const rows = await dbAll('SELECT * FROM users ORDER BY created_at ASC');
    const users = await Promise.all(rows.map(enrichUser));
    res.json({ users });
  })
);

router.post(
  '/users',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureWellMonitorTables();
    const {
      username,
      password,
      full_name,
      role = 'worker',
      department_id = 'dept-tc',
      preferred_lang = 'both',
      allowed_form_ids = null,
    } = req.body || {};
    if (!username || !password || !full_name) {
      return res.status(400).json({ error: 'Thiếu thông tin bắt buộc / ຂໍ້ມູນບໍ່ຄົບຖ້ວນ' });
    }
    const cleanUser = String(username).trim().toLowerCase();
    if (await dbGet('SELECT id FROM users WHERE username = ?', [cleanUser])) {
      return res.status(409).json({ error: 'Tên đăng nhập đã tồn tại / ຊື່ຜູ້ໃຊ້ນີ້ມີແລ້ວ' });
    }
    const id = crypto.randomUUID();
    const finalDept = role === 'admin' && !department_id ? null : department_id || null;
    const allowedIdsJson =
      role === 'admin' || allowed_form_ids === null || allowed_form_ids === undefined
        ? null
        : JSON.stringify(parseAllowedFormIds(allowed_form_ids) || []);

    await dbRun(
      'INSERT INTO users (id, username, password_hash, full_name, role, department_id, preferred_lang, allowed_form_ids) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, cleanUser, hashPassword(String(password)), String(full_name).trim(), role, finalDept, preferred_lang, allowedIdsJson]
    );
    const created = await dbGet('SELECT * FROM users WHERE id = ?', [id]);
    res.status(201).json({ user: await enrichUser(created) });
  })
);

router.put(
  '/users/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    await ensureWellMonitorTables();
    const { id } = req.params;
    const target = await dbGet('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) return res.status(404).json({ error: 'User not found' });

    const VALID_ROLES = ['admin', 'manager', 'worker'];
    const requestedRole = req.body.role !== undefined ? req.body.role : target.role;
    if (!VALID_ROLES.includes(requestedRole)) {
      return res.status(400).json({ error: 'Vai trò không hợp lệ' });
    }
    const rootAdminUsername = getEnv('ADMIN_USERNAME', 'admin').toLowerCase();
    const isRootAdmin = target.username === rootAdminUsername;
    const fullName = req.body.full_name !== undefined ? String(req.body.full_name).trim() : target.full_name;
    const role = isRootAdmin ? 'admin' : requestedRole;
    const deptId =
      isRootAdmin || role === 'admin'
        ? null
        : req.body.department_id !== undefined
        ? req.body.department_id || null
        : target.department_id;
    const lang = req.body.preferred_lang !== undefined ? req.body.preferred_lang : target.preferred_lang;
    const active =
      isRootAdmin
        ? 1
        : req.body.active !== undefined
        ? req.body.active
          ? 1
          : 0
        : target.active;

    let allowedIdsJson = target.allowed_form_ids ?? null;
    if (isRootAdmin || role === 'admin') {
      allowedIdsJson = null;
    } else if (req.body.allowed_form_ids !== undefined) {
      allowedIdsJson =
        req.body.allowed_form_ids === null
          ? null
          : JSON.stringify(parseAllowedFormIds(req.body.allowed_form_ids) || []);
    }

    await dbRun(
      'UPDATE users SET full_name = ?, role = ?, department_id = ?, preferred_lang = ?, allowed_form_ids = ?, active = ? WHERE id = ?',
      [fullName, role, deptId, lang, allowedIdsJson, active, id]
    );
    if (req.body.password && String(req.body.password).trim() !== '') {
      await dbRun('UPDATE users SET password_hash = ? WHERE id = ?', [
        hashPassword(String(req.body.password).trim()),
        id,
      ]);
    }
    if (req.body.allowed_form_ids !== undefined && allowedIdsJson !== (target.allowed_form_ids ?? null)) {
      await dbRun('INSERT INTO audit_logs (batch_id, action, username, details) VALUES (?, ?, ?, ?)', [
        id,
        'update_user_form_access',
        req.user.username,
        JSON.stringify({ target_username: target.username, allowed_form_ids: parseAllowedFormIds(allowedIdsJson) }),
      ]);
    }
    const updated = await dbGet('SELECT * FROM users WHERE id = ?', [id]);
    res.json({ user: await enrichUser(updated) });
  })
);

// --- AUDIT LOGS (Admin: all | Manager: department-scoped) ---
router.get(
  '/audit-logs',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user.role === 'worker') {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const limit = Math.min(200, Math.max(10, Number(req.query.limit || 50)));
    const logs =
      req.user.role === 'admin'
        ? await dbAll('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [limit])
        : await dbAll(
            `SELECT a.*
             FROM audit_logs a
             JOIN users u ON u.username = a.username
             WHERE u.department_id = ?
             ORDER BY a.id DESC
             LIMIT ?`,
            [req.user.department_id, limit]
          );
    res.json({ logs });
  })
);

// --- ADMIN BACKUP DOWNLOAD (SQLite file locally, JSON snapshot on Turso Cloud) ---
router.get(
  '/admin/backup',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    if (isTursoMode() || req.query.format === 'json') {
      const snapshot = await exportJsonBackup();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="laojagro-backup-${stamp}.json"`);
      return res.send(JSON.stringify(snapshot, null, 2));
    }
    const dbPath = getDbPath();
    await dbRun('PRAGMA wal_checkpoint(TRUNCATE);');
    if (!fs.existsSync(dbPath)) {
      return res.status(404).json({ error: 'Database file not found' });
    }
    res.setHeader('Content-Type', 'application/x-sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="laojagro-backup-${stamp}.sqlite"`);
    res.sendFile(dbPath);
  })
);

export default router;

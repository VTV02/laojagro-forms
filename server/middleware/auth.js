import { dbGet, ensureWellMonitorTables, verifyToken } from '../db.js';

export async function enrichUser(u) {
  if (!u) return null;
  const dept = u.department_id
    ? await dbGet('SELECT id, code, name_vi, name_lo, accent FROM departments WHERE id = ?', [u.department_id])
    : null;
  return {
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    role: u.role,
    department_id: u.department_id || null,
    department: dept || null,
    preferred_lang: u.preferred_lang,
    active: u.active,
    created_at: u.created_at,
  };
}

export function canAccessDept(user, deptId) {
  if (!user) return false;
  if (user.role === 'admin' || !user.department_id) return true;
  return user.department_id === deptId;
}

export function isFormVisibleToUser(user, formRow) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (!formRow) return true;
  return Number(formRow.is_visible ?? 1) !== 0;
}

export async function getFormAccessInfo(moduleKey, fallbackDeptId = 'dept-tc') {
  await ensureWellMonitorTables();
  const row = await dbGet(
    'SELECT id, department_id, COALESCE(is_visible, 1) AS is_visible FROM form_definitions WHERE module_key = ? LIMIT 1',
    [moduleKey]
  );
  return {
    id: row?.id || null,
    department_id: row?.department_id || fallbackDeptId,
    is_visible: row ? Number(row.is_visible ?? 1) : 1,
  };
}

export async function getFormDepartmentId(moduleKey, fallbackDeptId = 'dept-tc') {
  const info = await getFormAccessInfo(moduleKey, fallbackDeptId);
  return info.department_id;
}

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : req.query.token || '';
    const payload = verifyToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Unauthorized / ບໍ່ໄດ້ຮັບອະນຸຍາດ' });
    }
    const user = await dbGet('SELECT * FROM users WHERE id = ?', [payload.id]);
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Account inactive / ບັນຊີຖືກປິດ' });
    }
    req.user = await enrichUser(user);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required / ສະເພາະຜູ້ບໍລິຫານ' });
  }
  next();
}

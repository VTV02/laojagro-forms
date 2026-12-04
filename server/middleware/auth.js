import { dbGet, verifyToken } from '../db.js';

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

export async function getFormDepartmentId(moduleKey, fallbackDeptId = 'dept-tc') {
  const row = await dbGet(
    'SELECT department_id FROM form_definitions WHERE module_key = ? LIMIT 1',
    [moduleKey]
  );
  return row?.department_id || fallbackDeptId;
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

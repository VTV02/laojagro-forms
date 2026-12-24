import { dbGet, ensureRolesTable, ensureWellMonitorTables, verifyToken } from '../db.js';
import {
  DEFAULT_SYSTEM_ROLES,
  getFallbackPermissionsForRole,
  hasPermission,
  isSystemAdminUser,
  normalizePermissions,
} from '../permissions.js';

export function parseAllowedFormIds(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((x) => String(x || '').trim()).filter(Boolean)));
  }
  try {
    const parsed = JSON.parse(String(raw));
    if (Array.isArray(parsed)) {
      return Array.from(new Set(parsed.map((x) => String(x || '').trim()).filter(Boolean)));
    }
  } catch {
    // ignore malformed json
  }
  return null;
}

export async function enrichUser(u) {
  if (!u) return null;
  await ensureRolesTable();
  const [dept, roleRow] = await Promise.all([
    u.department_id
      ? dbGet('SELECT id, code, name_vi, name_lo, accent FROM departments WHERE id = ?', [u.department_id])
      : Promise.resolve(null),
    dbGet('SELECT id, name_vi, name_lo, permissions_json, is_system FROM roles WHERE id = ?', [u.role]),
  ]);

  const fallbackMeta = DEFAULT_SYSTEM_ROLES.find((r) => r.id === u.role);
  const permissions = roleRow
    ? normalizePermissions(roleRow.permissions_json, u.role)
    : getFallbackPermissionsForRole(u.role);
  const isSysAdmin = u.role === 'admin' || Boolean(permissions.manage_system);

  return {
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    role: u.role,
    role_name_vi: roleRow?.name_vi || fallbackMeta?.name_vi || u.role,
    role_name_lo: roleRow?.name_lo || fallbackMeta?.name_lo || '',
    permissions,
    department_id: u.department_id || null,
    department: dept || null,
    preferred_lang: u.preferred_lang,
    allowed_form_ids: isSysAdmin ? null : parseAllowedFormIds(u.allowed_form_ids),
    active: u.active,
    created_at: u.created_at,
  };
}

export function canAccessDept(user, deptId) {
  if (!user) return false;
  if (isSystemAdminUser(user) || !user.department_id) return true;
  return user.department_id === deptId;
}

export function isFormVisibleToUser(user, formRow) {
  if (!user) return false;
  if (isSystemAdminUser(user)) return true;
  if (!formRow) return true;
  return Number(formRow.is_visible ?? 1) !== 0;
}

/**
 * Single source of truth for whether a user can see and work with a form/template:
 * - System Admin (`admin` or role with `manage_system`): always allowed
 * - User with explicit `allowed_form_ids` array: allowed iff `formRow.id` is in the array
 * - User with `allowed_form_ids === null`: default department access + form must be visible (`is_visible !== 0`)
 */
export function canUserAccessForm(user, formRow) {
  if (!user || !formRow) return false;
  if (isSystemAdminUser(user)) return true;
  if (Array.isArray(user.allowed_form_ids)) {
    return Boolean(formRow.id && user.allowed_form_ids.includes(formRow.id));
  }
  return canAccessDept(user, formRow.department_id) && Number(formRow.is_visible ?? 1) !== 0;
}

export function getFormAccessDeniedMessage(user, formRow) {
  return 'Tài khoản chưa được cấp quyền truy cập biểu mẫu này / ບັນຊີຍັງບໍ່ໄດ້ຮັບສິດເຂົ້າເຖິງແບບຟອມນີ້';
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
  if (!isSystemAdminUser(req.user)) {
    return res.status(403).json({ error: 'Admin access required / ສະເພາະຜູ້ບໍລິຫານ' });
  }
  next();
}

export function requirePermission(permKey, message) {
  return (req, res, next) => {
    if (!hasPermission(req.user, permKey)) {
      return res.status(403).json({
        error:
          message ||
          'Tài khoản chưa được cấp quyền thực hiện thao tác này / ບັນຊີບໍ່ມີສິດດຳເນີນການນີ້',
      });
    }
    next();
  };
}

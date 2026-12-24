/**
 * Dynamic Role-Based Access Control (RBAC) catalog & permission helpers.
 * Single source of truth for backend authorization and role defaults.
 */

export const PERMISSION_KEYS = [
  'create_entry',
  'edit_locked',
  'delete_record',
  'view_analytics',
  'export_excel',
  'view_audit_logs',
  'manage_system',
];

export const PERMISSION_CATALOG = [
  {
    key: 'create_entry',
    group: 'data',
    label_vi: 'Nhập & ghi nhận dữ liệu mới',
    label_lo: 'ປ້ອນ ແລະ ບັນທຶກຂໍ້ມູນໃໝ່',
    desc_vi: 'Tạo mẻ ủ phân, ghi chỉ số đồng hồ 9h, đầu kỳ, mức nước và thêm bản ghi biểu mẫu.',
  },
  {
    key: 'edit_locked',
    group: 'data',
    label_vi: 'Chỉnh sửa dữ liệu đã lưu / đã khóa',
    label_lo: 'ແກ້ໄຂຂໍ້ມູນທີ່ບັນທຶກແລ້ວ',
    desc_vi: 'Sửa lại nhiệt độ, chỉ số đồng hồ, đầu kỳ hoặc các ô đã lưu trước đó.',
  },
  {
    key: 'delete_record',
    group: 'data',
    label_vi: 'Xóa bản ghi / mẻ ủ / mốc đầu kỳ',
    label_lo: 'ລຶບຂໍ້ມູນ / ກອງຝຸ່ນ / ຕົ້ນເດືອນ',
    desc_vi: 'Xóa mẻ ủ phân, xóa ngày giếng khoan, xóa đầu kỳ hoặc xóa dòng dữ liệu biểu mẫu.',
  },
  {
    key: 'view_analytics',
    group: 'monitor',
    label_vi: 'Xem bảng biểu mẫu & thống kê KPI',
    label_lo: 'ເບິ່ງຕາຕະລາງ ແລະ ສະຖິຕິ',
    desc_vi: 'Xem dạng bảng tổng hợp công ty trên máy tính và thanh thống kê lũy kế, trung bình ngày.',
  },
  {
    key: 'export_excel',
    group: 'monitor',
    label_vi: 'Xuất file Excel & In biểu mẫu',
    label_lo: 'ສົ່ງອອກ Excel ແລະ ພິມ',
    desc_vi: 'Tải file Excel (.xlsx) chuẩn mẫu công ty và sử dụng chức năng In biểu mẫu.',
  },
  {
    key: 'view_audit_logs',
    group: 'monitor',
    label_vi: 'Xem lịch sử thao tác (Audit Log)',
    label_lo: 'ເບິ່ງປະຫວັດການດຳເນີນງານ',
    desc_vi: 'Tra cứu nhật ký ai đã thêm, sửa, xóa dữ liệu theo thời gian.',
  },
  {
    key: 'manage_system',
    group: 'admin',
    label_vi: 'Quản trị hệ thống (Nhân sự, Chức danh, Biểu mẫu)',
    label_lo: 'ບໍລິຫານລະບົບ (ພະນັກງານ, ບົດບາດ, ແບບຟອມ)',
    desc_vi: 'Toàn quyền quản lý phòng ban, bật/tắt biểu mẫu, tạo tài khoản, tạo/sửa chức danh & sao lưu.',
  },
];

export const FULL_PERMISSIONS = Object.freeze({
  create_entry: true,
  edit_locked: true,
  delete_record: true,
  view_analytics: true,
  export_excel: true,
  view_audit_logs: true,
  manage_system: true,
});

export const DEFAULT_SYSTEM_ROLES = [
  {
    id: 'admin',
    name_vi: 'Admin toàn hệ thống',
    name_lo: 'ແອັດມິນລະບົບ',
    description_vi: 'Toàn quyền quản trị hệ thống, phòng ban, biểu mẫu, nhân sự và phân quyền chức danh.',
    permissions: { ...FULL_PERMISSIONS },
    is_system: 1,
    sort_order: 1,
  },
  {
    id: 'manager',
    name_vi: 'Trưởng bộ phận',
    name_lo: 'ຫົວໜ້າພະແນກ / ຜູ້ຈັດການ',
    description_vi: 'Giám sát bảng biểu mẫu, sửa/xóa dữ liệu đã lưu, xem thống kê KPI và xuất Excel chuẩn mẫu.',
    permissions: {
      create_entry: true,
      edit_locked: true,
      delete_record: true,
      view_analytics: true,
      export_excel: true,
      view_audit_logs: true,
      manage_system: false,
    },
    is_system: 1,
    sort_order: 2,
  },
  {
    id: 'worker',
    name_vi: 'Nhân viên',
    name_lo: 'ພະນັກງານ',
    description_vi: 'Thao tác nhập số & chụp ảnh minh chứng tại hiện trường; dữ liệu tự khóa sau khi lưu.',
    permissions: {
      create_entry: true,
      edit_locked: false,
      delete_record: false,
      view_analytics: false,
      export_excel: false,
      view_audit_logs: false,
      manage_system: false,
    },
    is_system: 1,
    sort_order: 3,
  },
];

export function normalizePermissions(raw, roleId = '') {
  if (roleId === 'admin') {
    return { ...FULL_PERMISSIONS };
  }
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {};
    }
  }
  const obj = parsed && typeof parsed === 'object' ? parsed : {};
  const out = {};
  for (const key of PERMISSION_KEYS) {
    out[key] = Boolean(obj[key]);
  }
  return out;
}

export function getFallbackPermissionsForRole(roleId) {
  const preset = DEFAULT_SYSTEM_ROLES.find((r) => r.id === roleId);
  if (preset) return { ...preset.permissions };
  return {
    create_entry: true,
    edit_locked: false,
    delete_record: false,
    view_analytics: false,
    export_excel: false,
    view_audit_logs: false,
    manage_system: false,
  };
}

export function hasPermission(user, permKey) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.permissions && typeof user.permissions === 'object') {
    if (user.permissions.manage_system) return true;
    return Boolean(user.permissions[permKey]);
  }
  const fallback = getFallbackPermissionsForRole(user.role);
  return Boolean(fallback[permKey]);
}

export function isSystemAdminUser(user) {
  return hasPermission(user, 'manage_system');
}

export function slugifyRoleId(rawName) {
  const base = String(rawName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return base || `role_${Date.now().toString(36).slice(-4)}`;
}

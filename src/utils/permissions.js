/**
 * Frontend RBAC permission catalog & helper (mirrors server/permissions.js).
 */

export const PERMISSION_CATALOG = [
  {
    key: 'create_entry',
    group: 'data',
    label_vi: 'Nhập & ghi nhận dữ liệu mới',
    label_lo: 'ປ້ອນ ແລະ ບັນທຶກຂໍ້ມູນໃໝ່',
    desc_vi: 'Tạo mẻ ủ phân, ghi chỉ số đồng hồ 9h, đầu kỳ, mức nước & thêm dòng mới.',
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
    desc_vi: 'Xóa mẻ ủ phân, xóa ngày giếng khoan, xóa đầu kỳ hoặc xóa dòng dữ liệu.',
  },
  {
    key: 'view_analytics',
    group: 'monitor',
    label_vi: 'Xem bảng biểu mẫu & thống kê KPI',
    label_lo: 'ເບິ່ງຕາຕະລາງ ແລະ ສະຖິຕິ',
    desc_vi: 'Xem bảng tổng hợp chuẩn công ty trên máy tính & dòng thống kê lũy kế/trung bình.',
  },
  {
    key: 'export_excel',
    group: 'monitor',
    label_vi: 'Xuất file Excel & In biểu mẫu',
    label_lo: 'ສົ່ງອອກ Excel ແລະ ພິມ',
    desc_vi: 'Tải file Excel (.xlsx) chuẩn mẫu gốc và In trực tiếp trên biểu mẫu.',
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
    desc_vi: 'Quản lý phòng ban, bật/tắt biểu mẫu, tạo tài khoản, tạo/sửa chức danh & sao lưu.',
  },
];

const FALLBACK_BY_ROLE = {
  admin: {
    create_entry: true,
    edit_locked: true,
    delete_record: true,
    view_analytics: true,
    export_excel: true,
    view_audit_logs: true,
    manage_system: true,
  },
  manager: {
    create_entry: true,
    edit_locked: true,
    delete_record: true,
    view_analytics: true,
    export_excel: true,
    view_audit_logs: true,
    manage_system: false,
  },
  worker: {
    create_entry: true,
    edit_locked: false,
    delete_record: false,
    view_analytics: false,
    export_excel: false,
    view_audit_logs: false,
    manage_system: false,
  },
};

export function hasPermission(user, permKey) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.permissions && typeof user.permissions === 'object') {
    if (user.permissions.manage_system) return true;
    return Boolean(user.permissions[permKey]);
  }
  const fb = FALLBACK_BY_ROLE[user.role] || FALLBACK_BY_ROLE.worker;
  return Boolean(fb[permKey]);
}

export function isSystemAdmin(user) {
  return hasPermission(user, 'manage_system');
}

export function getRoleDisplayLabel(user, lang = 'both') {
  if (!user) return '';
  if (lang === 'lo' && user.role_name_lo) return user.role_name_lo;
  if (user.role_name_vi) return user.role_name_vi;
  if (user.role === 'admin') return 'Admin toàn hệ thống';
  if (user.role === 'manager') return 'Trưởng bộ phận';
  if (user.role === 'worker') return 'Nhân viên';
  return user.role || '';
}

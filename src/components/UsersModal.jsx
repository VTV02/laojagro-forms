import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  UserPlus,
  Check,
  Building2,
  Pencil,
  FileSpreadsheet,
  EyeOff,
  Shield,
  Users,
  Plus,
  Trash2,
  Lock,
} from 'lucide-react';
import { apiFetch } from '../offlineStore';
import { trPair } from '../i18n';
import { PERMISSION_CATALOG, getRoleDisplayLabel, isSystemAdmin } from '../utils/permissions';
import PinSelect from './PinSelect';

function computeDeptDefaultFormIds(forms, deptId) {
  return forms
    .filter((f) => Number(f.is_visible ?? 1) !== 0 && (!deptId || f.department_id === deptId))
    .map((f) => f.id);
}

function defaultNewRolePermissions() {
  return {
    create_entry: true,
    edit_locked: false,
    delete_record: false,
    view_analytics: true,
    export_excel: false,
    view_audit_logs: false,
    manage_system: false,
  };
}

function PermissionChecklist({ permissions, onToggle, disabled = false, lang = 'both' }) {
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {PERMISSION_CATALOG.map((perm) => {
        const checked = Boolean(permissions?.[perm.key]);
        const isAdminPerm = perm.key === 'manage_system';
        return (
          <button
            key={perm.key}
            type="button"
            disabled={disabled}
            onClick={() => !disabled && onToggle(perm.key)}
            className={`px-3 py-2 rounded-xl border text-left transition flex items-start gap-2.5 ${
              disabled
                ? 'opacity-70 cursor-not-allowed bg-zinc-50 border-zinc-200'
                : checked
                ? isAdminPerm
                  ? 'bg-zinc-950 text-white border-zinc-950 cursor-pointer'
                  : 'bg-white text-zinc-900 border-zinc-900 shadow-2xs cursor-pointer'
                : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400 cursor-pointer'
            }`}
          >
            <span
              className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition ${
                checked
                  ? isAdminPerm
                    ? 'bg-white text-zinc-950 border-white'
                    : 'bg-zinc-950 text-white border-zinc-950'
                  : 'border-zinc-300 bg-zinc-50'
              }`}
            >
              {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold leading-snug">
                {trPair(lang, perm.label_vi, perm.label_lo)}
              </div>
              <div
                className={`text-[11px] leading-snug mt-0.5 ${
                  checked && isAdminPerm ? 'text-zinc-300' : 'text-zinc-500'
                }`}
              >
                {perm.desc_vi}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function FormAccessPicker({ forms, departments, deptId, mode, selectedIds, onChangeMode, onToggleForm, lang }) {
  const deptMap = new Map(departments.map((d) => [d.id, d]));

  return (
    <div className="sm:col-span-2 pt-2 border-t border-zinc-200/70 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-medium text-zinc-600 inline-flex items-center gap-1.5">
          <FileSpreadsheet className="w-3.5 h-3.5 text-zinc-400" />
          {trPair(lang, 'Biểu mẫu được phép xem & làm việc', 'ແບບຟອມທີ່ອະນຸຍາດໃຫ້ເຫັນ ແລະ ໃຊ້ງານ')}
        </span>

        <div className="inline-flex items-center bg-zinc-200/70 p-0.5 rounded-lg text-[11px]">
          <button
            type="button"
            onClick={() => onChangeMode('default')}
            className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
              mode === 'default'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            {trPair(lang, 'Theo phòng ban', 'ຕາມພະແນກ')}
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('custom')}
            className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
              mode === 'custom'
                ? 'bg-white text-zinc-950 shadow-2xs'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            {trPair(lang, 'Chỉ định riêng', 'ກຳນົດເອງ')}
          </button>
        </div>
      </div>

      {mode === 'default' ? (
        <p className="text-[11px] text-zinc-400">
          {trPair(
            lang,
            'Mặc định tự động thấy các biểu mẫu đang bật hiển thị của phòng ban.',
            'ເຫັນແບບຟອມທີ່ເປີດສະແດງໃນພະແນກໂດຍອັດຕະໂນມັດ.'
          )}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {forms.map((f) => {
            const checked = selectedIds.includes(f.id);
            const dept = deptMap.get(f.department_id);
            const isHidden = Number(f.is_visible ?? 1) === 0;
            const isOtherDept = Boolean(deptId && f.department_id !== deptId);
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onToggleForm(f.id)}
                className={`px-2.5 py-2 rounded-xl border text-left transition flex items-start gap-2 cursor-pointer ${
                  checked
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                }`}
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                    checked
                      ? 'bg-white text-zinc-950 border-white'
                      : 'border-zinc-300 bg-zinc-50'
                  }`}
                >
                  {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[11px] font-semibold">{f.form_code}</span>
                    {dept && (
                      <span
                        className={`text-[10px] font-mono ${
                          checked ? 'text-zinc-300' : isOtherDept ? 'text-zinc-500' : 'text-zinc-400'
                        }`}
                      >
                        {dept.code}
                      </span>
                    )}
                    {isHidden && (
                      <span
                        className={`inline-flex items-center gap-0.5 text-[10px] ${
                          checked ? 'text-zinc-300' : 'text-zinc-400'
                        }`}
                      >
                        <EyeOff className="w-2.5 h-2.5" />
                        {trPair(lang, 'Cấp riêng', 'ກຳນົດເອງ')}
                      </span>
                    )}
                  </div>
                  <div
                    className={`text-[11px] truncate mt-0.5 ${
                      checked ? 'text-zinc-200' : 'text-zinc-500'
                    }`}
                  >
                    {trPair(lang, f.title_vi, f.title_lo)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function UsersModal({ open, lang, departments = [], forms = [], onClose }) {
  const [activeTab, setActiveTab] = useState('users'); // 'users' | 'roles'
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // User inline edit
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);

  // Role create & inline edit
  const [creatingRole, setCreatingRole] = useState(false);
  const [newRole, setNewRole] = useState({
    name_vi: '',
    name_lo: '',
    description_vi: '',
    permissions: defaultNewRolePermissions(),
  });
  const [editingRoleId, setEditingRoleId] = useState(null);
  const [roleEditDraft, setRoleEditDraft] = useState(null);
  const [savingRole, setSavingRole] = useState(false);

  const [newUser, setNewUser] = useState({
    username: '',
    password: '',
    full_name: '',
    role: 'worker',
    department_id: departments[0]?.id || 'dept-tc',
    preferred_lang: 'lo',
    accessMode: 'default',
    allowed_form_ids: [],
  });

  function flashNotice(msg) {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? '' : curr));
    }, 2800);
  }

  async function fetchAll() {
    setLoading(true);
    setError('');
    try {
      const [uRes, rRes] = await Promise.all([apiFetch('/api/users'), apiFetch('/api/roles')]);
      const [uData, rData] = await Promise.all([uRes.json(), rRes.json()]);
      setUsers(uData.users || []);
      setRoles(rData.roles || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      setEditingId(null);
      setEditDraft(null);
      setEditingRoleId(null);
      setRoleEditDraft(null);
      setCreatingRole(false);
      setError('');
      setNotice('');
      fetchAll();
    }
  }, [open]);

  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const formMap = useMemo(() => new Map(forms.map((f) => [f.id, f])), [forms]);

  if (!open) return null;

  function isRoleAdminLevel(roleId) {
    if (roleId === 'admin') return true;
    return Boolean(roleMap.get(roleId)?.permissions?.manage_system);
  }

  // --- User handlers ---
  async function handleCreateUser(e) {
    e.preventDefault();
    setError('');
    try {
      const roleIsAdmin = isRoleAdminLevel(newUser.role);
      const payload = {
        username: newUser.username,
        password: newUser.password,
        full_name: newUser.full_name,
        role: newUser.role,
        department_id: roleIsAdmin ? null : newUser.department_id,
        preferred_lang: newUser.preferred_lang,
        allowed_form_ids:
          roleIsAdmin || newUser.accessMode === 'default' ? null : newUser.allowed_form_ids,
      };
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setNewUser({
        username: '',
        password: '',
        full_name: '',
        role: 'worker',
        department_id: departments[0]?.id || 'dept-tc',
        preferred_lang: 'lo',
        accessMode: 'default',
        allowed_form_ids: [],
      });
      flashNotice(trPair(lang, 'Đã tạo tài khoản mới', 'ສ້າງບັນຊີໃໝ່ແລ້ວ'));
      fetchAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function startEditUser(u) {
    const isCustom = Array.isArray(u.allowed_form_ids);
    setEditingId(u.id);
    setEditDraft({
      full_name: u.full_name,
      role: u.role,
      department_id: u.department_id || '',
      preferred_lang: u.preferred_lang || 'both',
      password: '',
      accessMode: isCustom ? 'custom' : 'default',
      allowed_form_ids: isCustom
        ? [...u.allowed_form_ids]
        : computeDeptDefaultFormIds(forms, u.department_id),
    });
  }

  async function handleSaveEditUser(e, userId) {
    e.preventDefault();
    setError('');
    try {
      const roleIsAdmin = isRoleAdminLevel(editDraft.role);
      const payload = {
        full_name: editDraft.full_name,
        role: editDraft.role,
        department_id: roleIsAdmin ? null : editDraft.department_id || null,
        preferred_lang: editDraft.preferred_lang,
        allowed_form_ids:
          roleIsAdmin || editDraft.accessMode === 'default' ? null : editDraft.allowed_form_ids,
      };
      if (editDraft.password.trim()) {
        payload.password = editDraft.password.trim();
      }
      await apiFetch(`/api/users/${userId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setEditingId(null);
      setEditDraft(null);
      flashNotice(trPair(lang, 'Đã cập nhật tài khoản', 'ອັບເດດບັນຊີແລ້ວ'));
      fetchAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleActive(u) {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !u.active }),
      });
      fetchAll();
    } catch (err) {
      setError(err.message);
    }
  }

  // --- Role handlers ---
  async function handleCreateRole(e) {
    e.preventDefault();
    setError('');
    setSavingRole(true);
    try {
      await apiFetch('/api/roles', {
        method: 'POST',
        body: JSON.stringify(newRole),
      });
      setNewRole({
        name_vi: '',
        name_lo: '',
        description_vi: '',
        permissions: defaultNewRolePermissions(),
      });
      setCreatingRole(false);
      flashNotice(trPair(lang, 'Đã tạo chức danh mới', 'ສ້າງຕຳແໜ່ງໃໝ່ແລ້ວ'));
      await fetchAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingRole(false);
    }
  }

  function startEditRole(r) {
    setEditingRoleId(r.id);
    setRoleEditDraft({
      name_vi: r.name_vi,
      name_lo: r.name_lo || '',
      description_vi: r.description_vi || '',
      permissions: { ...(r.permissions || {}) },
    });
  }

  async function handleSaveEditRole(e, roleId) {
    e.preventDefault();
    setError('');
    setSavingRole(true);
    try {
      await apiFetch(`/api/roles/${encodeURIComponent(roleId)}`, {
        method: 'PUT',
        body: JSON.stringify(roleEditDraft),
      });
      setEditingRoleId(null);
      setRoleEditDraft(null);
      flashNotice(trPair(lang, 'Đã lưu phân quyền chức danh', 'ບັນທຶກສິດຕຳແໜ່ງແລ້ວ'));
      await fetchAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingRole(false);
    }
  }

  async function handleDeleteRole(r) {
    if (r.is_system) return;
    if (r.user_count > 0) {
      setError(
        `Đang có ${r.user_count} tài khoản dùng chức danh "${r.name_vi}". Hãy chuyển chức danh của các tài khoản đó trước khi xóa.`
      );
      return;
    }
    const ok = window.confirm(
      trPair(
        lang,
        `Xóa chức danh "${r.name_vi}"?`,
        `ລຶບຕຳແໜ່ງ "${r.name_vi}" ບໍ່?`
      )
    );
    if (!ok) return;
    setError('');
    try {
      await apiFetch(`/api/roles/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
      flashNotice(trPair(lang, 'Đã xóa chức danh', 'ລຶບຕຳແໜ່ງແລ້ວ'));
      await fetchAll();
    } catch (err) {
      setError(err.message);
    }
  }

  const deptOptions = [
    { value: '', label: 'Toàn công ty (Ban Giám Đốc / Admin)' },
    ...departments.map((d) => ({ value: d.id, label: `${d.code} · ${d.name_vi}` })),
  ];

  const roleOptions =
    roles.length > 0
      ? roles.map((r) => ({
          value: r.id,
          label: r.name_lo ? `${r.name_vi} / ${r.name_lo}` : r.name_vi,
        }))
      : [
          { value: 'worker', label: 'Nhân viên / ພະນັກງານ' },
          { value: 'manager', label: 'Trưởng bộ phận / ຜູ້ຈັດການ' },
          { value: 'admin', label: 'Admin toàn hệ thống' },
        ];

  const langOptions = [
    { value: 'lo', label: 'ພາສາລາວ (Lào)' },
    { value: 'vi', label: 'Tiếng Việt' },
    { value: 'both', label: 'VI · LO Song ngữ' },
  ];

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-zinc-950/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-2xl max-h-[90vh] rounded-t-[24px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl flex flex-col overflow-hidden animate-pin-in"
      >
        {/* Header + 2-Tab Switcher */}
        <div className="px-5 sm:px-6 pt-4 pb-3 border-b border-zinc-100 space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-mono font-semibold text-zinc-400 uppercase">
                Multi-Department RBAC
              </span>
              <h2 className="font-semibold text-base text-zinc-950">
                {trPair(
                  lang,
                  'Quản lý nhân sự, Chức danh & Phân quyền',
                  'ຈັດການພະນັກງານ, ຕຳແໜ່ງ ແລະ ສິດໃຊ້ງານ'
                )}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="inline-flex items-center bg-zinc-100 p-1 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => {
                setActiveTab('users');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                activeTab === 'users'
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{trPair(lang, 'Tài khoản nhân sự', 'ບັນຊີພະນັກງານ')}</span>
              <span className="font-mono text-[11px] text-zinc-400">{users.length}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('roles');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                activeTab === 'roles'
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{trPair(lang, 'Chức danh & Phân quyền', 'ຕຳແໜ່ງ ແລະ ສິດ')}</span>
              <span className="font-mono text-[11px] text-zinc-400">{roles.length}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {activeTab === 'users' ? (
            <>
              {/* Create User Form */}
              <form
                onSubmit={handleCreateUser}
                className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/70 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-800 flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-zinc-700" />
                    {trPair(lang, 'Thêm tài khoản mới', 'ເພີ່ມບັນຊີຜູ້ໃຊ້ໃໝ່')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('roles');
                      setCreatingRole(true);
                    }}
                    className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 underline decoration-dotted underline-offset-2 cursor-pointer"
                  >
                    + {trPair(lang, 'Tạo chức danh mới', 'ສ້າງຕຳແໜ່ງໃໝ່')}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder={trPair(lang, 'Tên đăng nhập (VD: somphone)', 'ຊື່ຜູ້ໃຊ້')}
                    value={newUser.username}
                    onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                    className="px-3 py-2 rounded-xl pin-input text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder={trPair(lang, 'Mật khẩu', 'ລະຫັດຜ່ານ')}
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    className="px-3 py-2 rounded-xl pin-input text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder={trPair(lang, 'Họ và tên nhân viên', 'ຊື່ ແລະ ນາມສະກຸນ')}
                    value={newUser.full_name}
                    onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                    className="px-3 py-2 rounded-xl pin-input text-sm"
                  />
                  <PinSelect
                    value={newUser.department_id}
                    onChange={(val) => setNewUser({ ...newUser, department_id: val })}
                    buttonClassName="text-xs font-medium"
                    options={deptOptions}
                  />
                  <PinSelect
                    value={newUser.role}
                    onChange={(val) => setNewUser({ ...newUser, role: val })}
                    buttonClassName="text-xs font-medium"
                    options={roleOptions}
                  />
                  <PinSelect
                    value={newUser.preferred_lang}
                    onChange={(val) => setNewUser({ ...newUser, preferred_lang: val })}
                    buttonClassName="text-xs font-medium"
                    options={langOptions}
                  />

                  {!isRoleAdminLevel(newUser.role) && forms.length > 0 && (
                    <FormAccessPicker
                      forms={forms}
                      departments={departments}
                      deptId={newUser.department_id}
                      mode={newUser.accessMode}
                      selectedIds={newUser.allowed_form_ids}
                      onChangeMode={(mode) =>
                        setNewUser((prev) => ({
                          ...prev,
                          accessMode: mode,
                          allowed_form_ids:
                            mode === 'custom' && prev.allowed_form_ids.length === 0
                              ? computeDeptDefaultFormIds(forms, prev.department_id)
                              : prev.allowed_form_ids,
                        }))
                      }
                      onToggleForm={(fid) =>
                        setNewUser((prev) => ({
                          ...prev,
                          allowed_form_ids: prev.allowed_form_ids.includes(fid)
                            ? prev.allowed_form_ids.filter((id) => id !== fid)
                            : [...prev.allowed_form_ids, fid],
                        }))
                      }
                      lang={lang}
                    />
                  )}
                </div>
                <button
                  type="submit"
                  className="pin-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  {trPair(lang, 'Tạo tài khoản', 'ສ້າງບັນຊີ')}
                </button>
              </form>

              {/* Users List */}
              <div className="space-y-2">
                {loading ? (
                  <p className="text-xs text-zinc-400">Đang tải...</p>
                ) : (
                  users.map((u) => {
                    const isEditingThis = editingId === u.id && editDraft;
                    const isRootAdmin = u.username === 'admin';
                    const uIsSysAdmin = isSystemAdmin(u);
                    const isCustomForms = !uIsSysAdmin && Array.isArray(u.allowed_form_ids);
                    const assignedCodes = isCustomForms
                      ? u.allowed_form_ids.map((id) => formMap.get(id)?.form_code).filter(Boolean)
                      : [];
                    const roleDisplay = getRoleDisplayLabel(u, lang);

                    return (
                      <div key={u.id} className="p-3.5 rounded-2xl border border-zinc-200/80 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-zinc-900">{u.full_name}</span>
                              <span className="text-xs font-mono text-zinc-500">@{u.username}</span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 text-[10px] font-semibold">
                                <Building2 className="w-2.5 h-2.5" />
                                {u.department ? `${u.department.code} · ${u.department.name_vi}` : 'Toàn công ty'}
                              </span>
                            </div>
                            <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span>
                                Chức danh: <strong className="text-zinc-700">{roleDisplay}</strong>
                              </span>
                              <span>·</span>
                              <span>
                                Ngôn ngữ: <strong className="text-zinc-600">{u.preferred_lang}</strong>
                              </span>
                              {!uIsSysAdmin && (
                                <>
                                  <span>·</span>
                                  {isCustomForms ? (
                                    <span className="text-zinc-700 font-medium">
                                      {assignedCodes.length > 0
                                        ? `${trPair(lang, 'Chỉ định', 'ກຳນົດ')}: ${assignedCodes.join(', ')}`
                                        : trPair(lang, 'Chưa cấp biểu mẫu', 'ຍັງບໍ່ມີແບບຟອມ')}
                                    </span>
                                  ) : (
                                    <span>{trPair(lang, 'Biểu mẫu: Theo phòng ban', 'ແບບຟອມ: ຕາມພະແນກ')}</span>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => (isEditingThis ? setEditingId(null) : startEditUser(u))}
                              className="p-1.5 rounded-lg border border-zinc-200 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 cursor-pointer"
                              title={trPair(lang, 'Chỉnh sửa & phân quyền biểu mẫu', 'ແກ້ໄຂ')}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            {!isRootAdmin && (
                              <button
                                type="button"
                                onClick={() => toggleActive(u)}
                                className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer ${
                                  u.active
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                    : 'bg-zinc-100 text-zinc-500 border border-zinc-200'
                                }`}
                              >
                                {u.active ? 'Hoạt động' : 'Đã khóa'}
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingThis && (
                          <form
                            onSubmit={(e) => handleSaveEditUser(e, u.id)}
                            className="pt-3 border-t border-zinc-100 grid grid-cols-1 sm:grid-cols-2 gap-2 animate-pin-in"
                          >
                            <input
                              type="text"
                              required
                              value={editDraft.full_name}
                              onChange={(e) => setEditDraft({ ...editDraft, full_name: e.target.value })}
                              placeholder="Họ và tên"
                              className="px-3 py-1.5 rounded-xl pin-input text-xs"
                            />
                            <input
                              type="text"
                              value={editDraft.password}
                              onChange={(e) => setEditDraft({ ...editDraft, password: e.target.value })}
                              placeholder={trPair(
                                lang,
                                'Mật khẩu mới (để trống = giữ nguyên)',
                                'ລະຫັດຜ່ານໃໝ່ (ວ່າງ = ບໍ່ປ່ຽນ)'
                              )}
                              className="px-3 py-1.5 rounded-xl pin-input text-xs"
                            />
                            {!isRootAdmin && (
                              <>
                                <PinSelect
                                  value={editDraft.department_id}
                                  onChange={(val) => setEditDraft({ ...editDraft, department_id: val })}
                                  buttonClassName="py-1.5 text-xs font-medium"
                                  options={deptOptions}
                                />
                                <PinSelect
                                  value={editDraft.role}
                                  onChange={(val) => setEditDraft({ ...editDraft, role: val })}
                                  buttonClassName="py-1.5 text-xs font-medium"
                                  options={roleOptions}
                                />
                              </>
                            )}
                            <PinSelect
                              value={editDraft.preferred_lang}
                              onChange={(val) => setEditDraft({ ...editDraft, preferred_lang: val })}
                              buttonClassName="py-1.5 text-xs font-medium"
                              options={langOptions}
                            />

                            {!isRootAdmin && !isRoleAdminLevel(editDraft.role) && forms.length > 0 && (
                              <FormAccessPicker
                                forms={forms}
                                departments={departments}
                                deptId={editDraft.department_id}
                                mode={editDraft.accessMode}
                                selectedIds={editDraft.allowed_form_ids}
                                onChangeMode={(mode) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    accessMode: mode,
                                    allowed_form_ids:
                                      mode === 'custom' && prev.allowed_form_ids.length === 0
                                        ? computeDeptDefaultFormIds(forms, prev.department_id)
                                        : prev.allowed_form_ids,
                                  }))
                                }
                                onToggleForm={(fid) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    allowed_form_ids: prev.allowed_form_ids.includes(fid)
                                      ? prev.allowed_form_ids.filter((id) => id !== fid)
                                      : [...prev.allowed_form_ids, fid],
                                  }))
                                }
                                lang={lang}
                              />
                            )}

                            <div className="sm:col-span-2 flex items-center justify-end gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-3 py-1.5 rounded-xl border border-zinc-200 text-xs text-zinc-600 cursor-pointer"
                              >
                                {trPair(lang, 'Hủy', 'ຍົກເລີກ')}
                              </button>
                              <button
                                type="submit"
                                className="pin-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                              >
                                {trPair(lang, 'Lưu', 'ບັນທຶກ')}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            /* TAB 2: ROLES & PERMISSION MATRIX */
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-xs text-zinc-500 leading-relaxed max-w-md">
                  {trPair(
                    lang,
                    'Quy định rõ từng chức danh (Trưởng bộ phận, Nhân viên, hoặc chức danh mới tự tạo) được phép thực hiện thao tác nào trên toàn hệ thống.',
                    'ກຳນົດສິດຂອງແຕ່ລະຕຳແໜ່ງ ຫຼື ສ້າງຕຳແໜ່ງໃໝ່ຕາມຄວາມຕ້ອງການ.'
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingRole((v) => !v);
                    setEditingRoleId(null);
                  }}
                  className="pin-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{trPair(lang, 'Tạo chức danh mới', 'ສ້າງຕຳແໜ່ງໃໝ່')}</span>
                </button>
              </div>

              {/* Create New Role Card */}
              {creatingRole && (
                <form
                  onSubmit={handleCreateRole}
                  className="p-4 rounded-2xl bg-zinc-50/90 border border-zinc-200 space-y-3 animate-pin-in"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-zinc-700" />
                      {trPair(lang, 'Tạo chức danh (Role) mới', 'ສ້າງຕຳແໜ່ງໃໝ່')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setCreatingRole(false)}
                      className="text-xs text-zinc-400 hover:text-zinc-700 cursor-pointer"
                    >
                      {trPair(lang, 'Đóng', 'ປິດ')}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      placeholder={trPair(lang, 'Tên chức danh (VD: Tổ trưởng ca, Thư ký)', 'ຊື່ຕຳແໜ່ງ (ພາສາຫວຽດ)')}
                      value={newRole.name_vi}
                      onChange={(e) => setNewRole({ ...newRole, name_vi: e.target.value })}
                      className="px-3 py-2 rounded-xl pin-input text-xs"
                    />
                    <input
                      type="text"
                      placeholder={trPair(lang, 'Tên tiếng Lào (tùy chọn)', 'ຊື່ພາສາລາວ (ທາງເລືອກ)')}
                      value={newRole.name_lo}
                      onChange={(e) => setNewRole({ ...newRole, name_lo: e.target.value })}
                      className="px-3 py-2 rounded-xl pin-input text-xs"
                    />
                    <input
                      type="text"
                      placeholder={trPair(lang, 'Mô tả ngắn phạm vi trách nhiệm (tùy chọn)', 'ຄຳອະທິບາຍສັ້ນ')}
                      value={newRole.description_vi}
                      onChange={(e) => setNewRole({ ...newRole, description_vi: e.target.value })}
                      className="sm:col-span-2 px-3 py-2 rounded-xl pin-input text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-600">
                      {trPair(lang, 'Chọn quyền được phép thực hiện:', 'ເລືອກສິດທີ່ອະນຸຍາດ:')}
                    </div>
                    <PermissionChecklist
                      permissions={newRole.permissions}
                      lang={lang}
                      onToggle={(key) =>
                        setNewRole((prev) => ({
                          ...prev,
                          permissions: {
                            ...prev.permissions,
                            [key]: !prev.permissions[key],
                          },
                        }))
                      }
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setCreatingRole(false)}
                      className="px-3 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs text-zinc-600 cursor-pointer"
                    >
                      {trPair(lang, 'Hủy', 'ຍົກເລີກ')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingRole}
                      className="pin-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {trPair(lang, 'Tạo chức danh', 'ສ້າງຕຳແໜ່ງ')}
                    </button>
                  </div>
                </form>
              )}

              {/* Existing Roles List */}
              <div className="space-y-2.5">
                {loading ? (
                  <p className="text-xs text-zinc-400">Đang tải...</p>
                ) : (
                  roles.map((r) => {
                    const isRootAdminRole = r.id === 'admin';
                    const isEditingThis = editingRoleId === r.id && roleEditDraft;
                    const grantedPerms = PERMISSION_CATALOG.filter((p) => Boolean(r.permissions?.[p.key]));

                    return (
                      <div
                        key={r.id}
                        className="p-4 rounded-2xl border border-zinc-200/80 bg-white space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-zinc-950">{r.name_vi}</span>
                              {r.name_lo && (
                                <span className="text-xs text-zinc-400">· {r.name_lo}</span>
                              )}
                              <span className="font-mono text-[10.5px] px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600">
                                {r.id}
                              </span>
                              <span className="font-mono text-[10.5px] text-zinc-400">
                                {r.user_count} {trPair(lang, 'tài khoản', 'ບັນຊີ')}
                              </span>
                            </div>
                            {r.description_vi && (
                              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                                {r.description_vi}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isRootAdminRole ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-100 text-zinc-500 text-[11px] font-medium">
                                <Lock className="w-3 h-3" />
                                {trPair(lang, 'Toàn quyền', 'ສິດເຕັມ')}
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => (isEditingThis ? setEditingRoleId(null) : startEditRole(r))}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-medium cursor-pointer transition"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>{trPair(lang, 'Chỉnh quyền', 'ແກ້ສິດ')}</span>
                                </button>
                                {!r.is_system && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRole(r)}
                                    className="p-1.5 rounded-xl border border-rose-200/80 text-rose-600 hover:bg-rose-50 cursor-pointer transition"
                                    title={trPair(lang, 'Xóa chức danh này', 'ລຶບຕຳແໜ່ງນີ້')}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        {/* Compact Permission Summary Pills */}
                        {!isEditingThis && (
                          <div className="flex flex-wrap gap-1.5">
                            {grantedPerms.length === 0 ? (
                              <span className="text-[11px] text-zinc-400 italic">
                                {trPair(lang, 'Chỉ xem biểu mẫu (chưa cấp quyền thao tác)', 'ເບິ່ງຢ່າງດຽວ')}
                              </span>
                            ) : (
                              grantedPerms.map((p) => (
                                <span
                                  key={p.key}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                                    p.key === 'manage_system'
                                      ? 'bg-zinc-900 text-white border-zinc-900'
                                      : 'bg-zinc-50 text-zinc-700 border-zinc-200/80'
                                  }`}
                                >
                                  <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                  <span>{p.label_vi}</span>
                                </span>
                              ))
                            )}
                          </div>
                        )}

                        {/* Inline Role Editor */}
                        {isEditingThis && (
                          <form
                            onSubmit={(e) => handleSaveEditRole(e, r.id)}
                            className="pt-3 border-t border-zinc-100 space-y-3 animate-pin-in"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                required
                                value={roleEditDraft.name_vi}
                                onChange={(e) =>
                                  setRoleEditDraft({ ...roleEditDraft, name_vi: e.target.value })
                                }
                                placeholder="Tên chức danh (Việt)"
                                className="px-3 py-1.5 rounded-xl pin-input text-xs"
                              />
                              <input
                                type="text"
                                value={roleEditDraft.name_lo}
                                onChange={(e) =>
                                  setRoleEditDraft({ ...roleEditDraft, name_lo: e.target.value })
                                }
                                placeholder="Tên chức danh (Lào)"
                                className="px-3 py-1.5 rounded-xl pin-input text-xs"
                              />
                              <input
                                type="text"
                                value={roleEditDraft.description_vi}
                                onChange={(e) =>
                                  setRoleEditDraft({ ...roleEditDraft, description_vi: e.target.value })
                                }
                                placeholder="Mô tả ngắn trách nhiệm"
                                className="sm:col-span-2 px-3 py-1.5 rounded-xl pin-input text-xs"
                              />
                            </div>

                            <PermissionChecklist
                              permissions={roleEditDraft.permissions}
                              lang={lang}
                              onToggle={(key) =>
                                setRoleEditDraft((prev) => ({
                                  ...prev,
                                  permissions: {
                                    ...prev.permissions,
                                    [key]: !prev.permissions[key],
                                  },
                                }))
                              }
                            />

                            <div className="flex items-center justify-end gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingRoleId(null)}
                                className="px-3 py-1.5 rounded-xl border border-zinc-200 text-xs text-zinc-600 cursor-pointer"
                              >
                                {trPair(lang, 'Hủy', 'ຍົກເລີກ')}
                              </button>
                              <button
                                type="submit"
                                disabled={savingRole}
                                className="pin-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                {trPair(lang, 'Lưu phân quyền', 'ບັນທຶກສິດ')}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

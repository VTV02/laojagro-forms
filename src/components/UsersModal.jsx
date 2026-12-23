import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, UserPlus, Check, Building2, Pencil, FileSpreadsheet, EyeOff } from 'lucide-react';
import { apiFetch } from '../offlineStore';
import { trPair } from '../i18n';
import PinSelect from './PinSelect';

function computeDeptDefaultFormIds(forms, deptId) {
  return forms
    .filter((f) => Number(f.is_visible ?? 1) !== 0 && (!deptId || f.department_id === deptId))
    .map((f) => f.id);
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
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);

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

  async function fetchUsers() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/users');
      const data = await res.json();
      setUsers(data.users || []);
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
      fetchUsers();
    }
  }, [open]);

  if (!open) return null;

  const formMap = new Map(forms.map((f) => [f.id, f]));

  async function handleCreateUser(e) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        username: newUser.username,
        password: newUser.password,
        full_name: newUser.full_name,
        role: newUser.role,
        department_id: newUser.department_id,
        preferred_lang: newUser.preferred_lang,
        allowed_form_ids:
          newUser.role === 'admin' || newUser.accessMode === 'default'
            ? null
            : newUser.allowed_form_ids,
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
      fetchUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  function startEdit(u) {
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

  async function handleSaveEdit(e, userId) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        full_name: editDraft.full_name,
        role: editDraft.role,
        department_id: editDraft.department_id || null,
        preferred_lang: editDraft.preferred_lang,
        allowed_form_ids:
          editDraft.role === 'admin' || editDraft.accessMode === 'default'
            ? null
            : editDraft.allowed_form_ids,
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
      fetchUsers();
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
      fetchUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  const deptOptions = [
    { value: '', label: 'Toàn công ty (Ban Giám Đốc / Admin)' },
    ...departments.map((d) => ({ value: d.id, label: `${d.code} · ${d.name_vi}` })),
  ];
  const roleOptions = [
    { value: 'worker', label: 'Nhân viên / ກຳມະກອນ' },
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
        <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono font-semibold text-zinc-400 uppercase">Multi-Department RBAC</span>
            <h2 className="font-semibold text-base text-zinc-950">
              {trPair(lang, 'Quản lý nhân sự & Phân quyền Biểu mẫu', 'ຈັດການບັນຊີພະນັກງານ ແລະ ສິດແບບຟອມ')}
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

        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Create User Form */}
          <form onSubmit={handleCreateUser} className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/70 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-800 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-zinc-700" />
              {trPair(lang, 'Thêm tài khoản mới', 'ເພີ່ມບັນຊີຜູ້ໃຊ້ໃໝ່')}
            </h3>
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

              {newUser.role !== 'admin' && forms.length > 0 && (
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

          {/* Users List with Inline Edit / Form Assignment / Password Reset */}
          <div className="space-y-2">
            {loading ? (
              <p className="text-xs text-zinc-400">Đang tải...</p>
            ) : (
              users.map((u) => {
                const isEditingThis = editingId === u.id && editDraft;
                const isRootAdmin = u.username === 'admin';
                const isCustomForms = u.role !== 'admin' && Array.isArray(u.allowed_form_ids);
                const assignedCodes = isCustomForms
                  ? u.allowed_form_ids
                      .map((id) => formMap.get(id)?.form_code)
                      .filter(Boolean)
                  : [];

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
                            Vai trò: <strong className="text-zinc-600">{u.role}</strong>
                          </span>
                          <span>·</span>
                          <span>
                            Ngôn ngữ: <strong className="text-zinc-600">{u.preferred_lang}</strong>
                          </span>
                          {u.role !== 'admin' && (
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
                          onClick={() => (isEditingThis ? setEditingId(null) : startEdit(u))}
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
                        onSubmit={(e) => handleSaveEdit(e, u.id)}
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
                          placeholder={trPair(lang, 'Mật khẩu mới (để trống = giữ nguyên)', 'ລະຫັດຜ່ານໃໝ່ (ວ່າງ = ບໍ່ປ່ຽນ)')}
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

                        {!isRootAdmin && editDraft.role !== 'admin' && forms.length > 0 && (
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
        </div>
      </div>
    </div>,
    document.body
  );
}

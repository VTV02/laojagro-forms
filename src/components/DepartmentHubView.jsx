import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  FileSpreadsheet,
  ArrowUpRight,
  Pin,
  Plus,
  CheckCircle2,
  Clock,
  X,
} from 'lucide-react';
import { trPair } from '../i18n';
import { apiFetch } from '../offlineStore';
import { hasFormModule } from '../modules/registry';
import PinSelect from './PinSelect';

const ACCENT_STYLES = {
  emerald: {
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  },
  amber: {
    dot: 'bg-amber-500',
    badge: 'bg-amber-50 text-amber-700 border-amber-200/80',
  },
  sky: {
    dot: 'bg-sky-500',
    badge: 'bg-sky-50 text-sky-700 border-sky-200/80',
  },
  violet: {
    dot: 'bg-violet-500',
    badge: 'bg-violet-50 text-violet-700 border-violet-200/80',
  },
  zinc: {
    dot: 'bg-zinc-500',
    badge: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  },
};

export default function DepartmentHubView({
  lang,
  user,
  departments,
  forms,
  onSelectForm,
  onRefreshWorkspace,
  showToast,
}) {
  const isAdmin = user?.role === 'admin';
  const [selectedDeptId, setSelectedDeptId] = useState(
    user?.department_id ? user.department_id : 'all'
  );
  const [newDeptModal, setNewDeptModal] = useState(false);
  const [newFormModal, setNewFormModal] = useState(false);

  const [deptForm, setDeptForm] = useState({
    code: '',
    name_vi: '',
    name_lo: '',
    description_vi: '',
    accent: 'sky',
  });
  const [regForm, setRegForm] = useState({
    department_id: departments[0]?.id || 'dept-tc',
    form_code: '',
    title_vi: '',
    title_lo: '',
    description_vi: '',
    effective_date: '24/11/2026',
  });

  const visibleForms = forms.filter(
    (f) => selectedDeptId === 'all' || f.department_id === selectedDeptId
  );

  async function handleTogglePinForm(e, form) {
    e.stopPropagation();
    try {
      await apiFetch(`/api/forms/${form.id}/pin`, { method: 'PUT' });
      onRefreshWorkspace();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleCreateDept(e) {
    e.preventDefault();
    try {
      await apiFetch('/api/departments', {
        method: 'POST',
        body: JSON.stringify(deptForm),
      });
      setNewDeptModal(false);
      setDeptForm({ code: '', name_vi: '', name_lo: '', description_vi: '', accent: 'sky' });
      onRefreshWorkspace();
      showToast(trPair(lang, 'Đã tạo phòng ban mới!', 'ສ້າງພະແນກໃໝ່ສຳເລັດແລ້ວ!'));
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleRegisterForm(e) {
    e.preventDefault();
    try {
      await apiFetch('/api/forms', {
        method: 'POST',
        body: JSON.stringify(regForm),
      });
      setNewFormModal(false);
      setRegForm({
        department_id: departments[0]?.id || 'dept-tc',
        form_code: '',
        title_vi: '',
        title_lo: '',
        description_vi: '',
        effective_date: '24/11/2026',
      });
      onRefreshWorkspace();
      showToast(trPair(lang, 'Đã đăng ký biểu mẫu mới vào danh mục!', 'ລົງທະບຽນແບບຟອມໃໝ່ແລ້ວ!'));
    } catch (err) {
      showToast(err.message);
    }
  }

  return (
    <div className="space-y-6 animate-pin-up">
      {/* Clean Top Bar (No bloated AI marketing hero card) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-950">
          {trPair(lang, 'Phòng ban & Biểu mẫu', 'ພະແນກ ແລະ ແບບຟອມ')}
        </h2>

        {isAdmin && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setNewDeptModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-zinc-200 hover:border-zinc-300 text-zinc-800 text-xs font-medium shadow-2xs transition cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" />
              {trPair(lang, '+ Phòng ban', '+ ພະແນກ')}
            </button>
            <button
              type="button"
              onClick={() => setNewFormModal(true)}
              className="pin-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {trPair(lang, 'Thêm biểu mẫu', 'ເພີ່ມແບບຟອມ')}
            </button>
          </div>
        )}
      </div>

      {/* Department Filter Pills */}
      {departments.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedDeptId('all')}
            className={`px-3.5 py-2 rounded-full text-xs font-medium border transition shrink-0 cursor-pointer ${
              selectedDeptId === 'all'
                ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                : 'bg-white text-zinc-600 border-zinc-200/80 hover:border-zinc-300'
            }`}
          >
            {trPair(lang, 'Tất cả phòng ban', 'ທຸກພະແນກ')} ({forms.length})
          </button>

          {departments.map((d) => {
            const count = forms.filter((f) => f.department_id === d.id).length;
            const active = selectedDeptId === d.id;
            const style = ACCENT_STYLES[d.accent] || ACCENT_STYLES.zinc;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDeptId(d.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium border transition shrink-0 cursor-pointer ${
                  active
                    ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                    : 'bg-white text-zinc-700 border-zinc-200/80 hover:border-zinc-300'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                <span className="font-mono text-[11px] opacity-75">{d.code}</span>
                <span>{trPair(lang, d.name_vi, d.name_lo)}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${active ? 'bg-white/20' : 'bg-zinc-100'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Forms Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleForms.map((form) => {
          const dept = departments.find((d) => d.id === form.department_id);
          const style = ACCENT_STYLES[dept?.accent] || ACCENT_STYLES.zinc;
          const isReady = hasFormModule(form.module_key);

          return (
            <div
              key={form.id}
              onClick={() => {
                if (isReady) {
                  onSelectForm(form);
                } else {
                  showToast(
                    trPair(
                      lang,
                      `Biểu mẫu ${form.form_code} đã được khởi tạo khung danh mục. Gửi file Excel mẫu để kích hoạt trường nhập liệu chi tiết!`,
                      `ແບບຟອມ ${form.form_code} ຖືກສ້າງໄວ້ແລ້ວ. ອັບໂຫຼດຟາຍ Excel ຕົ້ນສະບັບເພື່ອເປີດໃຊ້ງານ!`
                    )
                  );
                }
              }}
              className="pin-card pin-card-hover rounded-[22px] p-5 flex flex-col justify-between gap-4 cursor-pointer group"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {dept && (
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${style.badge}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                        {dept.code} · {trPair(lang, dept.name_vi, dept.name_lo)}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-800 font-mono text-[11px] font-semibold">
                      {form.form_code}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleTogglePinForm(e, form)}
                    title={trPair(lang, 'Ghim biểu mẫu lên đầu', 'ປັກໝຸດແບບຟອມ')}
                    className={`p-1.5 rounded-lg border transition cursor-pointer ${
                      form.is_pinned
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-400 border-zinc-200 opacity-70 hover:opacity-100 hover:text-zinc-700'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div>
                  <h3 className="text-base font-semibold text-zinc-950 group-hover:text-zinc-800">
                    {trPair(lang, form.title_vi, form.title_lo)}
                  </h3>
                  {form.description_vi && (
                    <p className="text-xs text-zinc-500 mt-1 line-clamp-2 leading-relaxed">
                      {trPair(lang, form.description_vi, form.description_lo || form.description_vi)}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-xs">
                {isReady ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {form.record_count || 0} {trPair(lang, 'bản ghi · Sẵn sàng xuất .xlsx', 'ລາຍການ · ພ້ອມສົ່ງອອກ')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-600 font-medium">
                    <Clock className="w-3.5 h-3.5" />
                    {trPair(lang, 'Chờ gắn template Excel', 'ລໍຖ້າຟາຍຕົ້ນສະບັບ Excel')}
                  </span>
                )}

                <span className="inline-flex items-center gap-1 font-semibold text-zinc-900 group-hover:translate-x-0.5 transition">
                  {isReady ? trPair(lang, 'Mở', 'ເປີດ') : trPair(lang, 'Xem', 'ເບິ່ງ')}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          );
        })}

        {visibleForms.length === 0 && (
          <div className="col-span-full pin-card rounded-2xl p-10 text-center space-y-2">
            <FileSpreadsheet className="w-7 h-7 text-zinc-400 mx-auto" />
            <p className="text-sm font-medium text-zinc-700">
              {trPair(
                lang,
                'Phòng ban này chưa có biểu mẫu nào được kích hoạt.',
                'ພະແນກນີ້ຍັງບໍ່ມີແບບຟອມທີ່ເປີດໃຊ້ງານ.'
              )}
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setRegForm((prev) => ({
                    ...prev,
                    department_id: selectedDeptId === 'all' ? 'dept-tc' : selectedDeptId,
                  }));
                  setNewFormModal(true);
                }}
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {trPair(lang, 'Đăng ký biểu mẫu đầu tiên', 'ເພີ່ມແບບຟອມທຳອິດ')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Admin Modal: Create Department (Portal to body so never clipped or dimmed) */}
      {newDeptModal &&
        createPortal(
          <div
            onClick={() => setNewDeptModal(false)}
            className="fixed inset-0 z-[60] bg-zinc-950/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-white rounded-t-[24px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden animate-pin-in"
            >
              <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between">
                <h3 className="font-semibold text-base text-zinc-950">
                  {trPair(lang, 'Thêm Phòng ban mới', 'ເພີ່ມພະແນກໃໝ່')}
                </h3>
                <button
                  type="button"
                  onClick={() => setNewDeptModal(false)}
                  className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateDept} className="p-6 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 mb-1.5">Mã (VD: HR)</label>
                    <input
                      required
                      value={deptForm.code}
                      onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                      placeholder="HR"
                      className="w-full px-3 py-2 rounded-xl pin-input text-sm font-mono uppercase"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-zinc-600 mb-1.5">Màu nhận diện</label>
                    <PinSelect
                      value={deptForm.accent}
                      onChange={(val) => setDeptForm({ ...deptForm, accent: val })}
                      buttonClassName="text-sm font-medium"
                      options={[
                        { value: 'emerald', label: 'Emerald (Xanh lá)', dotClass: 'bg-emerald-500' },
                        { value: 'sky', label: 'Sky (Xanh dương)', dotClass: 'bg-sky-500' },
                        { value: 'amber', label: 'Amber (Vàng cam)', dotClass: 'bg-amber-500' },
                        { value: 'violet', label: 'Violet (Tím)', dotClass: 'bg-violet-500' },
                        { value: 'zinc', label: 'Zinc (Đen xám)', dotClass: 'bg-zinc-500' },
                      ]}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1.5">Tên tiếng Việt *</label>
                  <input
                    required
                    value={deptForm.name_vi}
                    onChange={(e) => setDeptForm({ ...deptForm, name_vi: e.target.value })}
                    placeholder="VD: Phòng Hành Chính Nhân Sự"
                    className="w-full px-3 py-2 rounded-xl pin-input text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1.5">Tên tiếng Lào</label>
                  <input
                    value={deptForm.name_lo}
                    onChange={(e) => setDeptForm({ ...deptForm, name_lo: e.target.value })}
                    placeholder="ພະແນກບໍລິຫານ ແລະ ບຸກຄະລາກອນ"
                    className="w-full px-3 py-2 rounded-xl pin-input text-sm"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNewDeptModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-xs font-medium text-zinc-700 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button type="submit" className="pin-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer">
                    Tạo phòng ban
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Admin Modal: Register Form (Portal to body) */}
      {newFormModal &&
        createPortal(
          <div
            onClick={() => setNewFormModal(false)}
            className="fixed inset-0 z-[60] bg-zinc-950/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-white rounded-t-[24px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden animate-pin-in"
            >
              <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between">
                <h3 className="font-semibold text-base text-zinc-950">
                  {trPair(lang, 'Đăng ký Biểu mẫu mới vào Phòng ban', 'ລົງທະບຽນແບບຟອມໃໝ່')}
                </h3>
                <button
                  type="button"
                  onClick={() => setNewFormModal(false)}
                  className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleRegisterForm} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1.5">Thuộc Phòng ban *</label>
                  <PinSelect
                    value={regForm.department_id}
                    onChange={(val) => setRegForm({ ...regForm, department_id: val })}
                    buttonClassName="text-sm font-medium"
                    options={departments.map((d) => ({
                      value: d.id,
                      label: `${d.code} · ${d.name_vi}`,
                      dotClass: (ACCENT_STYLES[d.accent] || ACCENT_STYLES.zinc).dot,
                    }))}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 mb-1.5">Mã biểu mẫu *</label>
                    <input
                      required
                      value={regForm.form_code}
                      onChange={(e) => setRegForm({ ...regForm, form_code: e.target.value })}
                      placeholder="G-LJ-TC-08-F2"
                      className="w-full px-3 py-2 rounded-xl pin-input text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 mb-1.5">Effective date</label>
                    <input
                      value={regForm.effective_date}
                      onChange={(e) => setRegForm({ ...regForm, effective_date: e.target.value })}
                      placeholder="24/11/2026"
                      className="w-full px-3 py-2 rounded-xl pin-input text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1.5">Tên biểu mẫu (Tiếng Việt) *</label>
                  <input
                    required
                    value={regForm.title_vi}
                    onChange={(e) => setRegForm({ ...regForm, title_vi: e.target.value })}
                    placeholder="VD: Phiếu kiểm tra độ ẩm phân hữu cơ"
                    className="w-full px-3 py-2 rounded-xl pin-input text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1.5">Tên biểu mẫu (Tiếng Lào)</label>
                  <input
                    value={regForm.title_lo}
                    onChange={(e) => setRegForm({ ...regForm, title_lo: e.target.value })}
                    placeholder="ໃບກວດກາຄວາມຊຸ່ມຝຸ່ນຊີວະພາບ"
                    className="w-full px-3 py-2 rounded-xl pin-input text-sm"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNewFormModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-xs font-medium text-zinc-700 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button type="submit" className="pin-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer">
                    Lưu danh mục
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

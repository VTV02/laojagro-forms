import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Eye, EyeOff, SlidersHorizontal, Loader2 } from 'lucide-react';
import { trPair } from '../i18n';
import { apiFetch } from '../offlineStore';
import { hasFormModule } from '../modules/registry';

/**
 * Admin-only Pin UI Settings Modal to control which forms/templates are published
 * to Managers & Workers vs kept in Admin-only staging/test mode.
 */
export default function FormSettingsModal({
  open,
  lang = 'both',
  departments = [],
  forms = [],
  onClose,
  onRefreshWorkspace,
  showToast,
}) {
  const [busyId, setBusyId] = useState('');

  if (!open) return null;

  const visibleCount = forms.filter((f) => Number(f.is_visible ?? 1) === 1).length;
  const hiddenCount = forms.length - visibleCount;

  async function handleToggleVisibility(form) {
    const currentlyVisible = Number(form.is_visible ?? 1) === 1;
    const nextVisible = !currentlyVisible;
    setBusyId(form.id);
    try {
      await apiFetch(`/api/forms/${encodeURIComponent(form.id)}/visibility`, {
        method: 'PUT',
        body: JSON.stringify({ is_visible: nextVisible }),
      });
      await onRefreshWorkspace?.();
      showToast?.(
        nextVisible
          ? trPair(
              lang,
              `Đã bật hiển thị ${form.form_code} cho toàn phòng ban`,
              `ເປີດສະແດງ ${form.form_code} ແລ້ວ`
            )
          : trPair(
              lang,
              `Đã ẩn ${form.form_code} (chỉ Admin thấy để test)`,
              `ເຊື່ອງ ${form.form_code} (ສະເພາະແອັດມິນ)`
            )
      );
    } catch (err) {
      showToast?.(err.message || 'Không thể cập nhật cài đặt');
    } finally {
      setBusyId('');
    }
  }

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-white rounded-t-[26px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden animate-pin-sheet sm:animate-pin-in"
      >
        {/* Mobile drag handle */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-200" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3 pb-3.5 border-b border-zinc-100 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>{trPair(lang, 'Cài đặt quản trị viên', 'ຕັ້ງຄ່າຜູ້ບໍລິຫານ')}</span>
            </div>
            <h3 className="text-base font-semibold text-zinc-950 mt-0.5">
              {trPair(lang, 'Hiển thị biểu mẫu & chế độ thử nghiệm', 'ການສະແດງແບບຟອມ & ໂໝດທົດສອບ')}
            </h3>
            <p className="text-xs text-zinc-500 mt-1">
              {trPair(
                lang,
                'Bật để Quản lý & Nhân viên nhìn thấy và sử dụng. Tắt để chỉ Admin thấy trong giai đoạn test.',
                'ເປີດເພື່ອໃຫ້ພະນັກງານເຫັນ ແລະ ໃຊ້ງານ. ປິດເພື່ອໃຫ້ເຫັນສະເພາະແອັດມິນ.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compact Status Line */}
        <div className="px-5 py-2.5 bg-zinc-50/80 border-b border-zinc-100 flex items-center justify-between text-xs text-zinc-500 shrink-0">
          <span>
            {trPair(lang, 'Đang mở cho nhân viên', 'ກຳລັງເປີດໃຊ້ງານ')}:{' '}
            <strong className="font-mono text-zinc-900">{visibleCount}</strong>
          </span>
          <span>
            {trPair(lang, 'Chỉ Admin (Test)', 'ສະເພາະແອັດມິນ')}:{' '}
            <strong className="font-mono text-zinc-900">{hiddenCount}</strong>
          </span>
        </div>

        {/* Forms Toggle List */}
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 px-5">
          {forms.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              {trPair(lang, 'Chưa có biểu mẫu nào.', 'ຍັງບໍ່ມີແບບຟອມ.')}
            </div>
          ) : (
            forms.map((form) => {
              const dept = departments.find((d) => d.id === form.department_id);
              const isVisible = Number(form.is_visible ?? 1) === 1;
              const isBusy = busyId === form.id;
              const isReady = hasFormModule(form.module_key);

              return (
                <div
                  key={form.id}
                  className="py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {dept && (
                        <span className="font-mono text-[10.5px] font-medium text-zinc-400">
                          {dept.code}
                        </span>
                      )}
                      <span className="font-mono text-xs font-semibold text-zinc-900">
                        {form.form_code}
                      </span>
                      {!isReady && (
                        <span className="text-[10.5px] text-amber-700 font-medium">
                          · {trPair(lang, 'Chưa gắn mẫu', 'ຍັງບໍ່ມີຟາຍ')}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-medium text-zinc-900 truncate mt-0.5">
                      {trPair(lang, form.title_vi, form.title_lo)}
                    </div>
                    <div className="mt-0.5 inline-flex items-center gap-1.5 text-[11px]">
                      {isVisible ? (
                        <>
                          <Eye className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span className="text-zinc-500">
                            {trPair(lang, 'Đang hiển thị cho phòng ban', 'ສະແດງໃຫ້ພະແນກເຫັນ')}
                          </span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3 text-zinc-400 shrink-0" />
                          <span className="text-zinc-500 font-medium">
                            {trPair(lang, 'Đang ẩn · Chỉ Admin thấy (Test)', 'ເຊື່ອງໄວ້ · ສະເພາະແອັດມິນ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Monochrome Pin UI Toggle Switch */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isVisible}
                    disabled={isBusy}
                    onClick={() => handleToggleVisibility(form)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
                      isVisible ? 'bg-zinc-900' : 'bg-zinc-200'
                    }`}
                    title={
                      isVisible
                        ? trPair(lang, 'Nhấn để ẩn (chỉ Admin)', 'ກົດເພື່ອເຊື່ອງ')
                        : trPair(lang, 'Nhấn để bật hiển thị', 'ກົດເພື່ອເປີດສະແດງ')
                    }
                  >
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-xs transition-transform duration-200 ${
                        isVisible ? 'translate-x-5.5' : 'translate-x-0.5'
                      }`}
                    >
                      {isBusy && <Loader2 className="w-3 h-3 animate-spin text-zinc-500" />}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 pb-safe border-t border-zinc-100 bg-white flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium cursor-pointer transition"
          >
            {trPair(lang, 'Xong', 'ສຳເລັດ')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

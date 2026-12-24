import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Loader2,
  ChevronDown,
  Users,
  Check,
  RotateCcw,
} from 'lucide-react';
import { trPair } from '../i18n';
import { apiFetch } from '../offlineStore';
import { hasFormModule } from '../modules/registry';
import { getRoleDisplayLabel, isSystemAdmin } from '../utils/permissions';

function userCanSeeForm(u, form) {
  if (!u || !form) return false;
  if (isSystemAdmin(u)) return true;
  if (Array.isArray(u.allowed_form_ids)) {
    return u.allowed_form_ids.includes(form.id);
  }
  const deptOk = !u.department_id || u.department_id === form.department_id;
  return deptOk && Number(form.is_visible ?? 1) !== 0;
}

/**
 * Admin-only Pin UI Settings Modal:
 * 1. Global toggle per template (Publish to department vs Admin-only staging/test)
 * 2. Expandable per-account permission matrix for each template (grant specific testers
 *    or restrict individual workers to specific templates)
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
  const [busyUserKey, setBusyUserKey] = useState('');
  const [expandedFormId, setExpandedFormId] = useState('');
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingUsers(true);
    apiFetch('/api/users')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setUsers(data.users || []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingUsers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const nonAdminUsers = useMemo(
    () => users.filter((u) => !isSystemAdmin(u)),
    [users]
  );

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
              `Đã chuyển ${form.form_code} sang chế độ phân quyền riêng theo tài khoản`,
              `ປ່ຽນ ${form.form_code} ເປັນການກຳນົດສິດຕາມບັນຊີ`
            )
      );
    } catch (err) {
      showToast?.(err.message || 'Không thể cập nhật cài đặt');
    } finally {
      setBusyId('');
    }
  }

  async function handleToggleUserAccess(form, targetUser, nextAllowed) {
    const key = `${form.id}:${targetUser.id}`;
    setBusyUserKey(key);
    try {
      const res = await apiFetch(`/api/forms/${encodeURIComponent(form.id)}/access`, {
        method: 'PUT',
        body: JSON.stringify({ user_id: targetUser.id, allowed: nextAllowed }),
      });
      const data = await res.json();
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === data.user.id ? data.user : u)));
      }
      showToast?.(
        nextAllowed
          ? trPair(lang, `Đã cấp quyền ${form.form_code} cho ${targetUser.full_name}`, `ມອບສິດ ${form.form_code} ໃຫ້ ${targetUser.full_name}`)
          : trPair(lang, `Đã ẩn ${form.form_code} với ${targetUser.full_name}`, `ປິດສິດ ${form.form_code} ຂອງ ${targetUser.full_name}`)
      );
    } catch (err) {
      showToast?.(err.message || 'Không thể cập nhật quyền tài khoản');
    } finally {
      setBusyUserKey('');
    }
  }

  async function handleResetUserDefault(form, targetUser) {
    const key = `${form.id}:${targetUser.id}`;
    setBusyUserKey(key);
    try {
      const res = await apiFetch(`/api/forms/${encodeURIComponent(form.id)}/access`, {
        method: 'PUT',
        body: JSON.stringify({ user_id: targetUser.id, reset_to_default: true }),
      });
      const data = await res.json();
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === data.user.id ? data.user : u)));
      }
      showToast?.(
        trPair(
          lang,
          `Đã đưa ${targetUser.full_name} về mặc định theo phòng ban`,
          `ຕັ້ງຄ່າ ${targetUser.full_name} ກັບຄືນຕາມພະແນກ`
        )
      );
    } catch (err) {
      showToast?.(err.message || 'Không thể đặt lại quyền');
    } finally {
      setBusyUserKey('');
    }
  }

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl bg-white rounded-t-[26px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-pin-sheet sm:animate-pin-in"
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
              {trPair(lang, 'Hiển thị biểu mẫu & Phân quyền tài khoản', 'ການສະແດງແບບຟອມ & ສິດບັນຊີ')}
            </h3>
            <p className="text-xs text-zinc-500 mt-1">
              {trPair(
                lang,
                'Gạt bật/tắt cho cả phòng ban, hoặc mở "Phân quyền tài khoản" để chỉ định từng người được xem và làm việc.',
                'ເປີດ/ປິດໃຫ້ທັງພະແນກ ຫຼື ກຳນົດສະເພາະແຕ່ລະບັນຊີທີ່ສາມາດເຫັນ ແລະ ໃຊ້ງານ.'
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
            {trPair(lang, 'Mở toàn phòng ban', 'ເປີດໃຫ້ທັງພະແນກ')}:{' '}
            <strong className="font-mono text-zinc-900">{visibleCount}</strong>
          </span>
          <span>
            {trPair(lang, 'Phân quyền theo tài khoản', 'ກຳນົດສິດຕາມບັນຊີ')}:{' '}
            <strong className="font-mono text-zinc-900">{hiddenCount}</strong>
          </span>
        </div>

        {/* Forms List */}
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
              const isExpanded = expandedFormId === form.id;

              const activeNonAdmins = nonAdminUsers.filter((u) => u.active);
              const allowedUsersCount = activeNonAdmins.filter((u) => userCanSeeForm(u, form)).length;
              const explicitExtraCount = activeNonAdmins.filter(
                (u) => Array.isArray(u.allowed_form_ids) && u.allowed_form_ids.includes(form.id)
              ).length;

              // Sort users: same department first, then other departments
              const sortedUsers = [...nonAdminUsers].sort((a, b) => {
                const aSame = a.department_id === form.department_id ? 0 : 1;
                const bSame = b.department_id === form.department_id ? 0 : 1;
                if (aSame !== bSame) return aSame - bSame;
                return String(a.full_name || '').localeCompare(String(b.full_name || ''));
              });

              return (
                <div key={form.id} className="py-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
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
                      <div className="mt-1 flex items-center gap-2 flex-wrap text-[11px]">
                        <span className="inline-flex items-center gap-1 text-zinc-500">
                          {isVisible ? (
                            <>
                              <Eye className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span>{trPair(lang, 'Mở phòng ban', 'ເປີດໃຫ້ພະແນກ')}</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3 text-zinc-400 shrink-0" />
                              <span>
                                {explicitExtraCount > 0
                                  ? trPair(
                                      lang,
                                      `Phân quyền riêng · ${explicitExtraCount} tài khoản`,
                                      `ກຳນົດສິດເອງ · ${explicitExtraCount} ບັນຊີ`
                                    )
                                  : trPair(lang, 'Phân quyền riêng (chưa cấp tài khoản)', 'ກຳນົດສິດເອງ (ຍັງບໍ່ມີບັນຊີ)')}
                              </span>
                            </>
                          )}
                        </span>

                        <span className="text-zinc-300">·</span>

                        <button
                          type="button"
                          onClick={() => setExpandedFormId(isExpanded ? '' : form.id)}
                          className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-950 font-medium cursor-pointer transition"
                        >
                          <Users className="w-3 h-3 text-zinc-400" />
                          <span>
                            {trPair(lang, 'Phân quyền tài khoản', 'ສິດບັນຊີ')}
                            {!loadingUsers ? ` (${allowedUsersCount}/${activeNonAdmins.length})` : ''}
                          </span>
                          <ChevronDown
                            className={`w-3 h-3 text-zinc-400 transition-transform ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Global Department Visibility Switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isVisible}
                      disabled={isBusy}
                      onClick={() => handleToggleVisibility(form)}
                      className={`mt-1 relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
                        isVisible ? 'bg-zinc-900' : 'bg-zinc-200'
                      }`}
                      title={
                        isVisible
                          ? trPair(lang, 'Tắt hiển thị chung phòng ban', 'ປິດການສະແດງທົ່ວພະແນກ')
                          : trPair(lang, 'Bật hiển thị cho cả phòng ban', 'ເປີດສະແດງໃຫ້ທັງພະແນກ')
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

                  {/* Expandable Per-User Access Assignment Drawer */}
                  {isExpanded && (
                    <div className="rounded-2xl bg-zinc-50/90 border border-zinc-200/75 p-2.5 space-y-1.5 animate-pin-in">
                      {loadingUsers ? (
                        <div className="py-3 text-center text-xs text-zinc-400 inline-flex items-center justify-center gap-1.5 w-full">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Đang tải danh sách tài khoản...</span>
                        </div>
                      ) : sortedUsers.length === 0 ? (
                        <div className="py-3 text-center text-xs text-zinc-400">
                          {trPair(
                            lang,
                            'Chưa có tài khoản nhân viên / quản lý nào.',
                            'ຍັງບໍ່ມີບັນຊີພະນັກງານ.'
                          )}
                        </div>
                      ) : (
                        sortedUsers.map((u) => {
                          const hasAccess = userCanSeeForm(u, form);
                          const isCustom = Array.isArray(u.allowed_form_ids);
                          const uKey = `${form.id}:${u.id}`;
                          const uBusy = busyUserKey === uKey;

                          return (
                            <div
                              key={u.id}
                              className={`px-2.5 py-2 rounded-xl bg-white border border-zinc-200/70 flex items-center justify-between gap-2.5 ${
                                !u.active ? 'opacity-50' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-medium text-zinc-900 truncate">
                                    {u.full_name}
                                  </span>
                                  <span className="font-mono text-[10.5px] text-zinc-400">
                                    @{u.username}
                                  </span>
                                </div>
                                <div className="text-[10.5px] text-zinc-400 flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  <span>
                                    {u.department ? u.department.code : 'ALL'} · {getRoleDisplayLabel(u, lang)}
                                  </span>
                                  <span>·</span>
                                  <span className={isCustom ? 'text-zinc-700 font-medium' : ''}>
                                    {isCustom
                                      ? trPair(lang, 'Chỉ định riêng', 'ກຳນົດເອງ')
                                      : trPair(lang, 'Theo phòng ban', 'ຕາມພະແນກ')}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {isCustom && (
                                  <button
                                    type="button"
                                    disabled={uBusy}
                                    onClick={() => handleResetUserDefault(form, u)}
                                    title={trPair(
                                      lang,
                                      'Đưa tài khoản này về mặc định theo phòng ban',
                                      'ກັບຄືນຄ່າເລີ່ມຕົ້ນຕາມພະແນກ'
                                    )}
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 transition cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={uBusy || !u.active}
                                  onClick={() => handleToggleUserAccess(form, u, !hasAccess)}
                                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                                    hasAccess
                                      ? 'bg-zinc-900 text-white border-zinc-900 hover:bg-zinc-800'
                                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                                  }`}
                                >
                                  {uBusy ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : hasAccess ? (
                                    <Check className="w-3 h-3" />
                                  ) : null}
                                  <span>
                                    {hasAccess
                                      ? trPair(lang, 'Được xem', 'ອະນຸຍາດ')
                                      : trPair(lang, 'Chưa cấp', 'ບໍ່ອະນຸຍາດ')}
                                  </span>
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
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

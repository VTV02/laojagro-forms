import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Search,
  FileSpreadsheet,
  Download,
  Upload,
  Trash2,
  Edit3,
  Lock,
  X,
  Building2,
  Loader2,
  User,
} from 'lucide-react';
import { trPair } from '../../i18n';
import { apiFetch, getAuthSession } from '../../offlineStore';
import { hasPermission, isSystemAdmin } from '../../utils/permissions';
import { formatMetaTime, shortAuthorName } from '../../utils/compostWorkflow';
import PinDatePicker from '../../components/PinDatePicker';
import ExcelTemplateModal from '../../components/ExcelTemplateModal';

function formatDisplayVal(val, field, lang) {
  if (val === null || val === undefined || val === '') return '—';
  if (field.type === 'date') {
    const m = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1].slice(-2)}`;
    return String(val);
  }
  if (field.type === 'boolean') {
    if (val === 'yes') return trPair(lang, 'Có', 'ມີ');
    if (val === 'no') return trPair(lang, 'Không', 'ບໍ່');
    return String(val);
  }
  return String(val);
}

export default function DynamicExcelModule({
  form,
  departments = [],
  user,
  lang = 'both',
  isMobileViewport = false,
  syncVersion = 0,
  externalTrigger = null,
  onClearExternalTrigger,
  onOpenHub,
  onRefreshWorkspace,
  showToast,
  onAuthExpired,
}) {
  const isAdmin = isSystemAdmin(user);
  const canCreate = hasPermission(user, 'create_entry');
  const canEditLocked = hasPermission(user, 'edit_locked');
  const canDelete = hasPermission(user, 'delete_record');
  const canExport = hasPermission(user, 'export_excel');

  const [template, setTemplate] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  // Add / Edit record modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [editorErr, setEditorErr] = useState('');

  // Admin: update template modal
  const [templateModalOpen, setTemplateModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!form?.id) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/forms/dynamic/${form.id}/records`);
      const data = await res.json();
      setTemplate(data.template || null);
      setRecords(data.records || []);
    } catch (err) {
      if (err.status === 401) {
        onAuthExpired?.();
        return;
      }
      showToast?.(err.message || 'Không thể tải dữ liệu biểu mẫu');
    } finally {
      setLoading(false);
    }
  }, [form?.id, onAuthExpired, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, syncVersion]);

  const fields = useMemo(() => (Array.isArray(template?.fields) ? template.fields : []), [template]);
  const editableFields = useMemo(() => fields.filter((f) => f.type !== 'auto_stt'), [fields]);

  const openNewRecord = useCallback(() => {
    const init = {};
    const todayIso = new Date().toISOString().slice(0, 10);
    let setFirstDate = false;
    for (const f of editableFields) {
      if (f.type === 'date' && !setFirstDate) {
        init[f.key] = todayIso;
        setFirstDate = true;
      } else {
        init[f.key] = '';
      }
    }
    setEditingRecord(null);
    setDraft(init);
    setEditorErr('');
    setEditorOpen(true);
  }, [editableFields]);

  const openEditRecord = useCallback(
    (rec) => {
      const init = {};
      for (const f of editableFields) {
        const v = rec.data?.[f.key];
        init[f.key] = v === null || v === undefined ? '' : String(v);
      }
      setEditingRecord(rec);
      setDraft(init);
      setEditorErr('');
      setEditorOpen(true);
    },
    [editableFields]
  );

  const handleExportExcel = useCallback(async () => {
    if (!form?.id) return;
    setExporting(true);
    try {
      const { token } = getAuthSession();
      const res = await fetch(`/api/forms/dynamic/${form.id}/export/xlsx`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Không thể xuất file Excel');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${form.form_code || 'FORM'}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast?.(trPair(lang, 'Đã tải file Excel chuẩn mẫu gốc!', 'ດາວໂຫຼດຟາຍ Excel ສຳເລັດແລ້ວ!'));
    } catch (err) {
      showToast?.(err.message);
    } finally {
      setExporting(false);
    }
  }, [form?.id, form?.form_code, lang, showToast]);

  useEffect(() => {
    if (!externalTrigger) return;
    if (externalTrigger.type === 'create' && canCreate) {
      openNewRecord();
    } else if (externalTrigger.type === 'export' && canExport) {
      handleExportExcel();
    }
    onClearExternalTrigger?.();
  }, [externalTrigger, openNewRecord, handleExportExcel, canCreate, canExport, onClearExternalTrigger]);

  async function handleSaveRecord(e) {
    e.preventDefault();
    setEditorErr('');
    setSaving(true);
    try {
      if (editingRecord) {
        const res = await apiFetch(`/api/forms/dynamic/${form.id}/records/${editingRecord.id}`, {
          method: 'PUT',
          body: JSON.stringify({ data: draft }),
        });
        const { record } = await res.json();
        setRecords((prev) => prev.map((r) => (r.id === record.id ? record : r)));
        showToast?.(trPair(lang, 'Đã cập nhật bản ghi!', 'ອັບເດດຂໍ້ມູນແລ້ວ!'));
      } else {
        const res = await apiFetch(`/api/forms/dynamic/${form.id}/records`, {
          method: 'POST',
          body: JSON.stringify({ data: draft }),
        });
        const { record } = await res.json();
        setRecords((prev) => [...prev, record]);
        showToast?.(trPair(lang, 'Đã lưu bản ghi mới!', 'ບັນທຶກຂໍ້ມູນໃໝ່ແລ້ວ!'));
      }
      setEditorOpen(false);
    } catch (err) {
      if (err.status === 401) {
        onAuthExpired?.();
        return;
      }
      setEditorErr(err.message || 'Không thể lưu dữ liệu');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRecord(rec) {
    if (!canDelete || !rec?.id) return;
    const ok = window.confirm(
      trPair(lang, 'Bạn có chắc muốn xóa bản ghi này không?', 'ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບລາຍການນີ້?')
    );
    if (!ok) return;
    try {
      await apiFetch(`/api/forms/dynamic/${form.id}/records/${rec.id}`, { method: 'DELETE' });
      setRecords((prev) => prev.filter((r) => r.id !== rec.id));
      setEditorOpen(false);
      showToast?.(trPair(lang, 'Đã xóa bản ghi', 'ລຶບລາຍການແລ້ວ'));
    } catch (err) {
      showToast?.(err.message);
    }
  }

  function handleDownloadTemplate() {
    const { token } = getAuthSession();
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    window.open(`/api/forms/dynamic/${form.id}/template/download${qs}`, '_blank');
  }

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter((rec) => {
      const vals = Object.values(rec.data || {}).join(' ').toLowerCase();
      return vals.includes(q) || String(rec.updated_by || '').toLowerCase().includes(q);
    });
  }, [records, search]);

  return (
    <div className="space-y-4 animate-pin-up">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={trPair(lang, 'Tìm trong bản ghi...', 'ຄົ້ນຫາ...')}
              className="pl-8 pr-3 py-1.5 rounded-xl bg-white border border-zinc-200/90 text-[16px] sm:text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-400 w-48 sm:w-56"
            />
          </div>
          <span className="px-2.5 py-1 rounded-full bg-zinc-100 text-zinc-700 text-[11px] font-medium">
            {filteredRecords.length} {trPair(lang, 'bản ghi', 'ລາຍການ')}
            {template?.file_name ? ` · ${template.file_name}` : ''}
          </span>
        </div>

        {/* Desktop Actions */}
        <div className="hidden lg:flex items-center gap-2">
          {template && (
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:border-zinc-300 text-zinc-700 text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {trPair(lang, 'Mẫu gốc', 'ຟາຍຕົ້ນສະບັບ')}
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTemplateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:border-zinc-300 text-zinc-700 text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {trPair(lang, 'Cập nhật mẫu .xlsx', 'ອັບເດດຟາຍ .xlsx')}
            </button>
          )}
          {canExport && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-zinc-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-emerald-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
              {trPair(lang, 'Xuất Excel', 'ສົ່ງອອກ Excel')}
            </button>
          )}
          <button
            type="button"
            onClick={openNewRecord}
            className="pin-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {trPair(lang, 'Thêm bản ghi', 'ເພີ່ມລາຍການ')}
          </button>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="pin-card rounded-[22px] p-12 text-center text-sm text-zinc-400">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-zinc-400" />
          {trPair(lang, 'Đang tải biểu mẫu...', 'ກຳລັງໂຫຼດ...')}
        </div>
      ) : !isMobileViewport ? (
        /* DESKTOP TABLE VIEW */
        <div className="pin-card rounded-[22px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/50">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-zinc-900 text-white font-mono text-[11px] font-semibold">
                  {form.form_code}
                </span>
                <h2 className="text-sm font-semibold text-zinc-950">
                  {trPair(lang, form.title_vi, form.title_lo)}
                </h2>
              </div>
              {template && (
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Effective date: {form.effective_date || '—'} · Sheet: {template.sheet_name} · {fields.length} cột
                </p>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200/80 text-zinc-700">
                  {fields.map((f) => (
                    <th
                      key={f.key}
                      className="px-3 py-2.5 font-semibold whitespace-nowrap border-r border-zinc-100 last:border-r-0"
                    >
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-mono text-zinc-400">{f.colLetter}</span>
                        <span>{f.label}</span>
                      </div>
                    </th>
                  ))}
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap text-right text-zinc-500">
                    {trPair(lang, 'Người nhập', 'ຜູ້ບັນທຶກ')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredRecords.map((rec, idx) => (
                  <tr
                    key={rec.id}
                    onClick={() => openEditRecord(rec)}
                    className="hover:bg-zinc-50/90 transition cursor-pointer"
                  >
                    {fields.map((f) => {
                      const val = f.type === 'auto_stt' ? idx + 1 : rec.data?.[f.key];
                      const meta = rec.field_meta?.[f.key];
                      return (
                        <td
                          key={f.key}
                          title={
                            meta
                              ? `${shortAuthorName(meta.by || meta.username, lang)} · ${formatMetaTime(meta.at)}`
                              : undefined
                          }
                          className={`px-3 py-2.5 border-r border-zinc-100/80 last:border-r-0 ${
                            f.type === 'number' || f.type === 'auto_stt'
                              ? 'font-mono text-zinc-900'
                              : 'text-zinc-800'
                          }`}
                        >
                          {f.type === 'boolean' && val ? (
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                val === 'yes'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-zinc-100 text-zinc-600'
                              }`}
                            >
                              {formatDisplayVal(val, f, lang)}
                            </span>
                          ) : (
                            <span className="max-w-[240px] block truncate">
                              {formatDisplayVal(val, f, lang)}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 text-right whitespace-nowrap text-[11px] text-zinc-500">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3 text-zinc-400" />
                        {rec.updated_by || rec.created_by || '—'}
                      </span>
                    </td>
                  </tr>
                ))}

                {filteredRecords.length === 0 && (
                  <tr>
                    <td colSpan={fields.length + 1} className="px-6 py-12 text-center text-zinc-400">
                      <FileSpreadsheet className="w-7 h-7 mx-auto mb-2 text-zinc-300" />
                      <p className="text-sm font-medium text-zinc-600">
                        {trPair(lang, 'Chưa có bản ghi nào', 'ຍັງບໍ່ມີຂໍ້ມູນ')}
                      </p>
                      <button
                        type="button"
                        onClick={openNewRecord}
                        className="mt-3 pin-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {trPair(lang, 'Thêm bản ghi đầu tiên', 'ເພີ່ມລາຍການທຳອິດ')}
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* MOBILE CARDS VIEW */
        <div className="space-y-3">
          {filteredRecords.map((rec, idx) => {
            const previewFields = editableFields.slice(0, 6);
            return (
              <div
                key={rec.id}
                onClick={() => openEditRecord(rec)}
                className="pin-card rounded-[20px] p-4 space-y-2.5 active:scale-[0.99] transition cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-semibold text-zinc-500">#{idx + 1}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                    <User className="w-3 h-3 text-zinc-400" />
                    {rec.updated_by || rec.created_by || '—'} · {formatMetaTime(rec.updated_at)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1">
                  {previewFields.map((f) => (
                    <div key={f.key} className="min-w-0">
                      <div className="text-[10.5px] text-zinc-400 truncate">{f.label}</div>
                      <div className="text-xs font-medium text-zinc-900 truncate mt-0.5">
                        {formatDisplayVal(rec.data?.[f.key], f, lang)}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-zinc-100 flex items-center justify-end text-xs font-medium text-zinc-700 gap-1">
                  <Edit3 className="w-3.5 h-3.5 text-zinc-400" />
                  {trPair(lang, 'Mở chi tiết', 'ເປີດລາຍລະອຽດ')}
                </div>
              </div>
            );
          })}

          {filteredRecords.length === 0 && (
            <div className="pin-card rounded-[20px] p-10 text-center space-y-2">
              <FileSpreadsheet className="w-7 h-7 text-zinc-300 mx-auto" />
              <p className="text-sm font-medium text-zinc-600">
                {trPair(lang, 'Chưa có bản ghi nào', 'ຍັງບໍ່ມີຂໍ້ມູນ')}
              </p>
            </div>
          )}

          {/* Mobile Floating Dock */}
          <div className="fixed bottom-0 inset-x-0 z-30 p-3 pb-safe pointer-events-none">
            <div className="max-w-md mx-auto bg-white/95 backdrop-blur-xl border border-zinc-200/90 shadow-xl rounded-[22px] p-2 flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={onOpenHub}
                className="flex flex-col items-center justify-center px-3 py-1.5 rounded-2xl text-zinc-600 hover:bg-zinc-100 text-[10px] font-medium cursor-pointer shrink-0"
              >
                <Building2 className="w-4 h-4 mb-0.5" />
                {trPair(lang, 'Phòng ban', 'ພະແນກ')}
              </button>
              <button
                type="button"
                onClick={openNewRecord}
                className="flex-1 pin-btn-primary py-3 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {trPair(lang, 'Thêm bản ghi', 'ເພີ່ມລາຍການ')}
              </button>
              {canExport && (
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleExportExcel}
                  className="flex flex-col items-center justify-center px-3 py-1.5 rounded-2xl text-emerald-700 hover:bg-emerald-50 text-[10px] font-medium cursor-pointer shrink-0"
                >
                  <FileSpreadsheet className="w-4 h-4 mb-0.5" />
                  Excel
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Record Modal */}
      {editorOpen &&
        createPortal(
          <div
            onClick={() => setEditorOpen(false)}
            className="fixed inset-0 z-[65] bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-xl max-h-[90vh] bg-white rounded-t-[24px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden flex flex-col animate-pin-in"
            >
              <div className="px-5 sm:px-6 py-4 border-b border-zinc-100 flex items-center justify-between shrink-0">
                <div>
                  <span className="text-[11px] font-mono font-semibold text-zinc-500">{form.form_code}</span>
                  <h3 className="font-semibold text-base text-zinc-950">
                    {editingRecord
                      ? trPair(lang, 'Chi tiết / Cập nhật bản ghi', 'ລາຍລະອຽດ / ອັບເດດ')
                      : trPair(lang, 'Thêm bản ghi mới', 'ເພີ່ມລາຍການໃໝ່')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveRecord} className="overflow-y-auto p-5 sm:p-6 space-y-3.5 flex-1">
                {editorErr && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {editorErr}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {editableFields.map((f) => {
                    const prevVal = editingRecord?.data?.[f.key];
                    const hasSavedVal = prevVal !== undefined && prevVal !== null && String(prevVal).trim() !== '';
                    const isLocked = Boolean(editingRecord && !canEditLocked && hasSavedVal);
                    const meta = editingRecord?.field_meta?.[f.key];
                    const fullSpan = f.type === 'text' && f.label.length > 26;

                    return (
                      <div key={f.key} className={fullSpan ? 'sm:col-span-2' : ''}>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="text-xs font-medium text-zinc-700 truncate">
                            <span className="font-mono text-[10px] text-zinc-400 mr-1">{f.colLetter}</span>
                            {f.label}
                            {f.required && <span className="text-rose-500 ml-0.5">*</span>}
                          </label>
                          {isLocked && <Lock className="w-3 h-3 text-zinc-400 shrink-0" />}
                        </div>

                        {f.type === 'date' ? (
                          <PinDatePicker
                            value={draft[f.key] || ''}
                            disabled={isLocked}
                            lang={lang}
                            onChange={(val) => setDraft((p) => ({ ...p, [f.key]: val }))}
                          />
                        ) : f.type === 'boolean' ? (
                          <div className="grid grid-cols-3 gap-1.5">
                            {[
                              { v: 'yes', label: trPair(lang, 'Có', 'ມີ') },
                              { v: 'no', label: trPair(lang, 'Không', 'ບໍ່') },
                              { v: '', label: '—' },
                            ].map((opt) => {
                              const active = (draft[f.key] || '') === opt.v;
                              return (
                                <button
                                  key={opt.v || 'empty'}
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => setDraft((p) => ({ ...p, [f.key]: opt.v }))}
                                  className={`py-2 rounded-xl border text-xs font-medium transition cursor-pointer disabled:opacity-60 ${
                                    active
                                      ? 'bg-zinc-900 text-white border-zinc-900'
                                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-300'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <input
                            type={f.type === 'number' ? 'text' : 'text'}
                            inputMode={f.type === 'number' ? 'decimal' : 'text'}
                            required={Boolean(f.required && !isLocked)}
                            disabled={isLocked}
                            value={draft[f.key] ?? ''}
                            onChange={(e) => setDraft((p) => ({ ...p, [f.key]: e.target.value }))}
                            placeholder={f.type === 'number' ? '0' : ''}
                            className={`w-full px-3 py-2 rounded-xl pin-input text-[16px] sm:text-sm ${
                              f.type === 'number' ? 'font-mono' : ''
                            } disabled:bg-zinc-100 disabled:text-zinc-500`}
                          />
                        )}

                        {meta && (
                          <div className="text-[10.5px] text-zinc-400 mt-1">
                            {shortAuthorName(meta.by || meta.username, lang)} · {formatMetaTime(meta.at)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                  {editingRecord && canDelete ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteRecord(editingRecord)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-medium cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {trPair(lang, 'Xóa', 'ລຶບ')}
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditorOpen(false)}
                      className="px-4 py-2.5 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-xs font-medium text-zinc-700 cursor-pointer"
                    >
                      {trPair(lang, 'Đóng', 'ປິດ')}
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="pin-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {trPair(lang, 'Lưu dữ liệu', 'ບັນທຶກຂໍ້ມູນ')}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Admin: Re-upload / Edit Excel Template */}
      {isAdmin && (
        <ExcelTemplateModal
          open={templateModalOpen}
          mode="attach"
          initialForm={form}
          defaultDepartmentId={form.department_id}
          departments={
            departments.length > 0
              ? departments
              : [{ id: form.department_id, code: 'DEPT', name_vi: form.form_code, accent: 'emerald' }]
          }
          lang={lang}
          onClose={() => setTemplateModalOpen(false)}
          onSuccess={() => {
            loadData();
            onRefreshWorkspace?.();
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}

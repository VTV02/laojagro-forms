import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  Trash2,
  Plus,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { trPair } from '../i18n';
import { apiFetch } from '../offlineStore';
import PinSelect from './PinSelect';

const ACCENT_DOTS = {
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
  zinc: 'bg-zinc-500',
};

const FIELD_TYPE_OPTIONS = [
  { value: 'text', label: 'Văn bản' },
  { value: 'number', label: 'Số' },
  { value: 'date', label: 'Ngày' },
  { value: 'boolean', label: 'Có / Không' },
  { value: 'auto_stt', label: 'STT tự động' },
];

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf('base64,');
      resolve(idx >= 0 ? res.slice(idx + 7) : res);
    };
    reader.onerror = () => reject(new Error('Không thể đọc file vừa chọn'));
    reader.readAsDataURL(file);
  });
}

export default function ExcelTemplateModal({
  open,
  mode = 'create', // 'create' | 'attach'
  initialForm = null,
  defaultDepartmentId = 'dept-tc',
  departments = [],
  lang = 'both',
  onClose,
  onSuccess,
  showToast,
}) {
  const fileInputRef = useRef(null);
  const [meta, setMeta] = useState({
    department_id: defaultDepartmentId,
    form_code: '',
    title_vi: '',
    title_lo: '',
    description_vi: '',
    effective_date: new Date().toLocaleDateString('en-GB'),
  });
  const [fileName, setFileName] = useState('');
  const [fileBase64, setFileBase64] = useState('');
  const [sheetInfo, setSheetInfo] = useState(null); // { sheetName, sheetPath, headerStartRow, headerEndRow, dataStartRow, footerStartRow }
  const [fields, setFields] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setFileName('');
    setFileBase64('');
    setSheetInfo(null);
    setFields([]);

    if (mode === 'attach' && initialForm) {
      setMeta({
        department_id: initialForm.department_id || defaultDepartmentId,
        form_code: initialForm.form_code || '',
        title_vi: initialForm.title_vi || '',
        title_lo: initialForm.title_lo || '',
        description_vi: initialForm.description_vi || '',
        effective_date: initialForm.effective_date || new Date().toLocaleDateString('en-GB'),
      });
      // If form already has a template, fetch current schema so Admin can edit columns even without re-uploading
      if (initialForm.module_key === 'dynamic_excel') {
        apiFetch(`/api/forms/dynamic/${initialForm.id}/template`)
          .then((r) => r.json())
          .then((d) => {
            if (d.template) {
              setFileName(d.template.file_name || '');
              setSheetInfo({
                sheetName: d.template.sheet_name,
                sheetPath: d.template.sheet_path,
                headerStartRow: d.template.header_start_row,
                headerEndRow: d.template.header_end_row,
                dataStartRow: d.template.data_start_row,
                footerStartRow: d.template.footer_start_row,
              });
              setFields(Array.isArray(d.template.fields) ? d.template.fields : []);
            }
          })
          .catch(() => {});
      }
    } else {
      setMeta({
        department_id: defaultDepartmentId || departments[0]?.id || 'dept-tc',
        form_code: '',
        title_vi: '',
        title_lo: '',
        description_vi: '',
        effective_date: new Date().toLocaleDateString('en-GB'),
      });
    }
  }, [open, mode, initialForm?.id, defaultDepartmentId]);

  if (!open) return null;

  async function handleFileSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) {
      setError('Vui lòng chọn đúng định dạng file Excel .xlsx');
      return;
    }
    if (file.size > 3.5 * 1024 * 1024) {
      setError('File Excel quá lớn (tối đa 3.5 MB)');
      return;
    }

    setParsing(true);
    setError('');
    try {
      const b64 = await fileToBase64(file);
      const res = await apiFetch('/api/forms/dynamic/parse-excel', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, fileBase64: b64 }),
      });
      const { parsed } = await res.json();
      setFileName(file.name);
      setFileBase64(b64);
      setSheetInfo({
        sheetName: parsed.sheetName,
        sheetPath: parsed.sheetPath,
        headerStartRow: parsed.headerStartRow,
        headerEndRow: parsed.headerEndRow,
        dataStartRow: parsed.dataStartRow,
        footerStartRow: parsed.footerStartRow,
      });
      setFields(parsed.fields || []);

      // Auto-fill blank metadata fields from Excel header/textbox
      if (parsed.suggestedMeta) {
        setMeta((prev) => ({
          ...prev,
          form_code: prev.form_code || parsed.suggestedMeta.form_code || '',
          title_vi: prev.title_vi || parsed.suggestedMeta.title_vi || '',
          title_lo: prev.title_lo || parsed.suggestedMeta.title_lo || '',
          effective_date: parsed.suggestedMeta.effective_date || prev.effective_date,
        }));
      }
    } catch (err) {
      setError(err.message || 'Không thể đọc cấu trúc file Excel này');
    } finally {
      setParsing(false);
    }
  }

  function updateField(idx, patch) {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  }

  function removeField(idx) {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  }

  function addCustomField() {
    const maxIdx = fields.reduce((m, f) => Math.max(m, Number(f.colIndex) || 0), 0);
    const nextIdx = maxIdx + 1;
    let letter = '';
    let n = nextIdx;
    while (n > 0) {
      const rem = (n - 1) % 26;
      letter = String.fromCharCode(65 + rem) + letter;
      n = Math.floor((n - 1) / 26);
    }
    setFields((prev) => [
      ...prev,
      {
        key: `col_${letter}`,
        colIndex: nextIdx,
        colLetter: letter,
        label: `Cột ${letter}`,
        group: '',
        subLabel: `Cột ${letter}`,
        type: 'text',
        required: false,
        styleId: null,
      },
    ]);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const templatePayload =
        fileBase64 || (mode === 'attach' && fields.length > 0 && sheetInfo)
          ? {
              fileName,
              ...(fileBase64 ? { fileBase64 } : {}),
              sheetName: sheetInfo?.sheetName || 'Sheet1',
              sheetPath: sheetInfo?.sheetPath || 'xl/worksheets/sheet1.xml',
              headerStartRow: Number(sheetInfo?.headerStartRow) || 1,
              headerEndRow: Number(sheetInfo?.headerEndRow) || 1,
              dataStartRow: Number(sheetInfo?.dataStartRow) || 2,
              footerStartRow: sheetInfo?.footerStartRow ? Number(sheetInfo.footerStartRow) : null,
              fields,
            }
          : null;

      if (mode === 'create') {
        const res = await apiFetch('/api/forms', {
          method: 'POST',
          body: JSON.stringify({
            ...meta,
            template: templatePayload,
          }),
        });
        const data = await res.json();
        showToast?.(
          templatePayload
            ? trPair(lang, 'Đã tải mẫu Excel và kích hoạt biểu mẫu!', 'ອັບໂຫຼດຟາຍ Excel ແລະ ເປີດໃຊ້ງານແລ້ວ!')
            : trPair(lang, 'Đã đăng ký biểu mẫu mới vào danh mục!', 'ລົງທະບຽນແບບຟອມໃໝ່ແລ້ວ!')
        );
        onSuccess?.(data.form);
        onClose();
      } else if (initialForm) {
        if (!templatePayload) {
          setError('Vui lòng chọn file mẫu Excel (.xlsx) để kích hoạt biểu mẫu');
          setSaving(false);
          return;
        }
        // Update form metadata if changed
        await apiFetch(`/api/forms/${initialForm.id}`, {
          method: 'PUT',
          body: JSON.stringify(meta),
        });
        const res = await apiFetch(`/api/forms/dynamic/${initialForm.id}/template`, {
          method: 'PUT',
          body: JSON.stringify(templatePayload),
        });
        const data = await res.json();
        showToast?.(trPair(lang, 'Đã gắn file Excel và kích hoạt biểu mẫu!', 'ອັບເດດຟາຍ Excel ສຳເລັດແລ້ວ!'));
        onSuccess?.(data.form);
        onClose();
      }
    } catch (err) {
      setError(err.message || 'Không thể lưu biểu mẫu');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[65] bg-zinc-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-[24px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden flex flex-col animate-pin-in"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-100 flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-semibold text-base text-zinc-950">
              {mode === 'create'
                ? trPair(lang, 'Thêm & Upload Biểu mẫu Excel (.xlsx)', 'ເພີ່ມ ແລະ ອັບໂຫຼດແບບຟອມ Excel')
                : trPair(lang, `Gắn / Cập nhật mẫu Excel · ${initialForm?.form_code || ''}`, `ອັບໂຫຼດຟາຍ Excel · ${initialForm?.form_code || ''}`)}
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              {trPair(
                lang,
                'Tải trực tiếp file .xlsx mẫu của công ty — hệ thống tự đọc các cột để tạo giao diện nhập liệu & xuất file giữ nguyên 100% mẫu gốc.',
                'ອັບໂຫຼດຟາຍ .xlsx ຕົ້ນສະບັບ — ລະບົບຈະອ່ານຖັນອັດຕະໂນມັດເພື່ອປ້ອນຂໍ້ມູນ ແລະ ສົ່ງອອກ Excel.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 sm:p-6 space-y-5 flex-1">
          {/* Upload Dropzone */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full rounded-2xl border-2 border-dashed p-4 text-left transition flex items-center gap-3.5 cursor-pointer ${
                fileName
                  ? 'border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50'
                  : 'border-zinc-300 bg-zinc-50/70 hover:border-zinc-400 hover:bg-zinc-50'
              }`}
            >
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  fileName ? 'bg-emerald-600 text-white' : 'bg-zinc-900 text-white'
                }`}
              >
                {parsing ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : fileName ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Upload className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-zinc-900 truncate">
                  {parsing
                    ? 'Đang phân tích cấu trúc file Excel...'
                    : fileName
                    ? fileName
                    : 'Chọn file mẫu Excel (.xlsx) từ máy tính'}
                </div>
                <div className="text-xs text-zinc-500 mt-0.5">
                  {fileName && sheetInfo
                    ? `Sheet "${sheetInfo.sheetName}" · ${fields.length} cột · Dữ liệu bắt đầu dòng ${sheetInfo.dataStartRow} (Bấm để chọn lại file khác)`
                    : 'Hỗ trợ .xlsx (tối đa 3.5 MB) · Giữ nguyên Logo, khung bảng & định dạng in gốc'}
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-xs font-medium text-zinc-700 shrink-0">
                {fileName ? 'Đổi file' : 'Chọn .xlsx'}
              </span>
            </button>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Form Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1.5">Thuộc Phòng ban *</label>
              <PinSelect
                value={meta.department_id}
                onChange={(val) => setMeta((p) => ({ ...p, department_id: val }))}
                buttonClassName="text-sm font-medium"
                options={departments.map((d) => ({
                  value: d.id,
                  label: `${d.code} · ${d.name_vi}`,
                  dotClass: ACCENT_DOTS[d.accent] || ACCENT_DOTS.zinc,
                }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1.5">Mã biểu mẫu *</label>
                <input
                  required
                  value={meta.form_code}
                  onChange={(e) => setMeta((p) => ({ ...p, form_code: e.target.value }))}
                  placeholder="G-LJ-LP-01-F1"
                  className="w-full px-3 py-2 rounded-xl pin-input text-[16px] sm:text-sm font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1.5">Effective date</label>
                <input
                  value={meta.effective_date}
                  onChange={(e) => setMeta((p) => ({ ...p, effective_date: e.target.value }))}
                  placeholder="14/12/2026"
                  className="w-full px-3 py-2 rounded-xl pin-input text-[16px] sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1.5">Tên biểu mẫu (Tiếng Việt) *</label>
              <input
                required
                value={meta.title_vi}
                onChange={(e) => setMeta((p) => ({ ...p, title_vi: e.target.value }))}
                placeholder="VD: Nhật ký cho ăn trang trại bò"
                className="w-full px-3 py-2 rounded-xl pin-input text-[16px] sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1.5">Tên biểu mẫu (Tiếng Lào)</label>
              <input
                value={meta.title_lo}
                onChange={(e) => setMeta((p) => ({ ...p, title_lo: e.target.value }))}
                placeholder="ບັນທຶກການໃຫ້ອາຫານງົວ"
                className="w-full px-3 py-2 rounded-xl pin-input text-[16px] sm:text-sm"
              />
            </div>
          </div>

          {/* Detected Columns Editor (shown once .xlsx is parsed) */}
          {sheetInfo && (
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-semibold text-zinc-900">
                    Các cột nhận diện từ Excel ({fields.length} cột)
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600">
                    <span>Dòng bắt đầu ghi:</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={sheetInfo.dataStartRow}
                      onChange={(e) =>
                        setSheetInfo((p) => ({ ...p, dataStartRow: Math.max(1, Number(e.target.value) || 2) }))
                      }
                      className="w-16 px-2 py-1 rounded-lg bg-white border border-zinc-200 text-xs font-mono text-center"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={addCustomField}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-zinc-200 hover:border-zinc-300 text-[11px] font-medium text-zinc-700 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Thêm cột
                  </button>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                {fields.map((f, idx) => (
                  <div
                    key={`${f.key}-${idx}`}
                    className="flex items-center gap-2 bg-white rounded-xl border border-zinc-200/80 px-2.5 py-1.5"
                  >
                    <span className="w-8 text-center py-0.5 rounded-md bg-zinc-100 text-zinc-700 font-mono text-[11px] font-semibold shrink-0">
                      {f.colLetter}
                    </span>
                    <input
                      value={f.label}
                      onChange={(e) => updateField(idx, { label: e.target.value })}
                      className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-transparent hover:border-zinc-200 focus:border-zinc-400 focus:outline-none text-xs text-zinc-900"
                    />
                    <select
                      value={f.type}
                      onChange={(e) => updateField(idx, { type: e.target.value })}
                      className="px-2 py-1 rounded-lg bg-zinc-50 border border-zinc-200 text-[11px] font-medium text-zinc-700 shrink-0 cursor-pointer"
                    >
                      {FIELD_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {f.type !== 'auto_stt' && (
                      <label className="inline-flex items-center gap-1 text-[11px] text-zinc-500 shrink-0 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(f.required)}
                          onChange={(e) => updateField(idx, { required: e.target.checked })}
                          className="rounded border-zinc-300"
                        />
                        <span>Bắt buộc</span>
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => removeField(idx)}
                      title="Bỏ cột này khỏi form nhập"
                      className="p-1 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-400">
              {fileBase64 || (mode === 'attach' && sheetInfo)
                ? 'Sẵn sàng kích hoạt nhập liệu & xuất .xlsx ngay'
                : mode === 'create'
                ? 'Chưa chọn .xlsx sẽ tạo thẻ danh mục giữ chỗ'
                : 'Chọn file .xlsx để kích hoạt biểu mẫu'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-xs font-medium text-zinc-700 cursor-pointer"
              >
                {trPair(lang, 'Hủy', 'ຍົກເລີກ')}
              </button>
              <button
                type="submit"
                disabled={saving || parsing}
                className="pin-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {fileBase64 || (mode === 'attach' && sheetInfo)
                  ? trPair(lang, 'Lưu & Kích hoạt biểu mẫu', 'ບັນທຶກ ແລະ ເປີດໃຊ້ງານ')
                  : trPair(lang, 'Lưu danh mục', 'ບັນທຶກ')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

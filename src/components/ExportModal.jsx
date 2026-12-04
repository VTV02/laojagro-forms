import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, FileSpreadsheet, Printer, AlertCircle } from 'lucide-react';
import { trPair } from '../i18n';
import { apiFetch, flushOfflineQueue, getOfflineQueue } from '../offlineStore';
import PinSelect from './PinSelect';

export default function ExportModal({
  open,
  lang,
  year,
  years,
  formNo,
  onChangeFormNo,
  moldFormat,
  onChangeMoldFormat,
  onClose,
  onPrintPreview,
}) {
  const fallbackYear = years[0] || new Date().getFullYear();
  const [exportYear, setExportYear] = useState(year === 'all' ? fallbackYear : year);
  const [dateFormat, setDateFormat] = useState('dd/mm/yy');
  const [pageMode, setPageMode] = useState('expand');
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setError('');
      setExportYear(year === 'all' ? (years[0] || new Date().getFullYear()) : year);
    }
  }, [open, year, years]);

  if (!open) return null;

  async function handleDownloadExcel() {
    setError('');
    setDownloading(true);
    try {
      if (!navigator.onLine) {
        throw new Error(
          trPair(
            lang,
            'Cần kết nối mạng để xuất file Excel từ máy chủ. Dữ liệu bạn nhập vẫn đang được lưu an toàn trên máy!',
            'ຕ້ອງເຊື່ອມຕໍ່ອິນເຕີເນັດເພື່ອດາວໂຫຼດຟາຍ Excel ຈາກເຊີບເວີ.'
          )
        );
      }
      if (getOfflineQueue().length > 0) {
        await flushOfflineQueue();
      }

      const res = await apiFetch('/api/forms/compost-f1/export/xlsx', {
        method: 'POST',
        timeoutMs: 65000,
        body: JSON.stringify({
          year: exportYear,
          formNo,
          dateFormat,
          moldFormat,
          pageMode,
        }),
      });

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const cleanNo = formNo ? `_No-${formNo.replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
      a.href = url;
      a.download = `G-LJ-TC-08-F1_NHAT-KY-U-PHAN_${exportYear}${cleanNo}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Delay revoking blob URL so iOS Safari / Android Chrome finishes saving the file
      setTimeout(() => window.URL.revokeObjectURL(url), 15000);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloading(false);
    }
  }

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-zinc-950/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-lg rounded-t-[24px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden animate-pin-in"
      >
        <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono font-semibold text-zinc-400 uppercase">Ban Kỹ Thuật · TC</span>
            <h2 className="font-semibold text-base text-zinc-950">
              {trPair(lang, 'Xuất biểu mẫu G-LJ-TC-08-F1 (.xlsx)', 'ສົ່ງອອກແບບຟອມ G-LJ-TC-08-F1 (.xlsx)')}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">
                {trPair(lang, 'Năm báo cáo (NĂM/ປີ)', 'ປີທີ່ສົ່ງອອກ (NĂM/ປີ)')}
              </label>
              <PinSelect
                value={exportYear}
                onChange={(val) => setExportYear(Number(val))}
                buttonClassName="text-sm font-medium"
                options={years.map((y) => ({ value: y, label: String(y) }))}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">
                {trPair(lang, 'Số phiếu (No.) góc phải', 'ເລກທີແບບຟອມ (No.)')}
              </label>
              <input
                type="text"
                placeholder="VD: 01/2026"
                value={formNo}
                onChange={(e) => onChangeFormNo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl pin-input text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 mb-1.5">
              {trPair(
                lang,
                'Cột Mốc trắng (Cột P) khi Có mốc trắng:',
                'ຮູບແບບຊ່ອງເຫັດຂາວ (ຖັນ P) ເມື່ອມີເຫັດຂາວ:'
              )}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'both', title: 'ມີ / Có', sub: 'Song ngữ' },
                { id: 'lo', title: 'ມີ', sub: 'Tiếng Lào' },
                { id: 'vi', title: 'Có', sub: 'Tiếng Việt' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMoldFormat(opt.id)}
                  className={`p-2.5 rounded-xl border text-center transition cursor-pointer ${
                    moldFormat === opt.id
                      ? 'bg-zinc-900 text-white border-zinc-900 shadow-2xs'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <div className="text-sm font-semibold">{opt.title}</div>
                  <div className={`text-[10px] ${moldFormat === opt.id ? 'text-zinc-300' : 'text-zinc-400'}`}>
                    {opt.sub}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">
                {trPair(lang, 'Định dạng ngày tháng', 'ຮູບແບບວັນທີ')}
              </label>
              <PinSelect
                value={dateFormat}
                onChange={(val) => setDateFormat(val)}
                buttonClassName="text-xs font-medium"
                options={[
                  { value: 'dd/mm/yy', label: 'dd/mm/yy (24/11/26 · Chuẩn mẫu)' },
                  { value: 'dd/mm/yyyy', label: 'dd/mm/yyyy (24/11/2026)' },
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 mb-1">
                {trPair(lang, 'Khi vượt quá 20 dòng', 'ກໍລະນີເກີນ 20 ແຖວ')}
              </label>
              <PinSelect
                value={pageMode}
                onChange={(val) => setPageMode(val)}
                buttonClassName="text-xs font-medium"
                options={[
                  { value: 'expand', label: 'Nối dòng trên 1 Sheet F1' },
                  { value: 'paginate', label: 'Tách nhiều Sheet (20 dòng/phiếu)' },
                ]}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onPrintPreview}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-zinc-700 text-xs font-medium cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {trPair(lang, 'In / Lưu PDF', 'ພິມ / PDF')}
            </button>

            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={downloading}
              className="pin-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-60"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              {downloading
                ? trPair(lang, 'Đang tạo file...', 'ກຳລັງສ້າງຟາຍ...')
                : trPair(lang, 'Tải file Excel (.xlsx)', 'ດາວໂຫຼດ Excel (.xlsx)')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Droplets, Camera, Check, Lock, Loader2, Eye, AlertTriangle } from 'lucide-react';
import { trPair } from '../../i18n';
import { compressAndWatermarkTempPhoto } from '../../utils/tempPhoto';
import { formatMetaTime, shortAuthorName } from '../../utils/compostWorkflow';
import { hasPermission } from '../../utils/permissions';
import {
  WELL_NUMBERS,
  formatWellNum,
  formatYmLabel,
  getWellPhotoSrc,
  wellCode,
  wellTitleLo,
  wellTitleVi,
} from './wellUtils';

function parseNum(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(String(raw).replace(',', '.').trim());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export default function WellWaterLevelModal({
  open,
  ledger,
  user,
  lang = 'both',
  onClose,
  onSave,
  onInspectPhoto,
}) {
  const canEditLocked = hasPermission(user, 'edit_locked');

  const [levels, setLevels] = useState({});
  const [pendingPhotos, setPendingPhotos] = useState({});
  const photoFilesRef = useRef({});
  const [busyWell, setBusyWell] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open || !ledger) return;
    const init = {};
    for (const w of WELL_NUMBERS) {
      const k = String(w);
      const v = ledger.waterLevels?.[k];
      init[k] = v !== null && v !== undefined ? String(v) : '';
    }
    setLevels(init);
    setPendingPhotos({});
    photoFilesRef.current = {};
    setBusyWell('');
    setErr('');
  }, [open, ledger]);

  if (!open || !ledger) return null;

  function isLocked(k) {
    if (canEditLocked) return false;
    const saved = ledger.waterLevels?.[k];
    return saved !== null && saved !== undefined;
  }

  async function handleCapturePhoto(w, file) {
    if (!file) return;
    const k = String(w);
    setBusyWell(k);
    setErr('');
    try {
      const val = parseNum(levels[k]);
      const dataUrl = await compressAndWatermarkTempPhoto(file, {
        batchCode: wellCode(w),
        location: wellTitleVi(w),
        dayLabel: `Mức nước 01/${String(ledger.month).padStart(2, '0')}`,
        valueLabel: val !== null ? `${formatWellNum(val)} m` : 'Mức nước (m)',
        authorName: user?.full_name || user?.username || '',
      });
      setPendingPhotos((prev) => ({ ...prev, [k]: dataUrl }));
      photoFilesRef.current[k] = { file, stampedVal: val };
    } catch (e) {
      setErr(e?.message || 'Không thể xử lý ảnh');
    } finally {
      setBusyWell('');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr('');

    // Validate mandatory proof photo for every newly entered/changed water level
    const missing = [];
    for (const w of WELL_NUMBERS) {
      const k = String(w);
      if (isLocked(k)) continue;
      const prevVal = ledger.waterLevels?.[k] ?? null;
      const val = parseNum(levels[k]);
      if (val !== null && String(prevVal ?? '') !== String(val)) {
        const hasPhoto = Boolean(
          pendingPhotos[k] || ledger.monthMeta?.water_level_meta?.[k]?.photoId
        );
        if (!hasPhoto) missing.push(wellCode(w));
      }
    }
    if (missing.length > 0) {
      setErr(
        trPair(
          lang,
          `Bắt buộc chụp ảnh minh chứng mức nước (${missing.join(', ')}) trước khi lưu!`,
          `ຕ້ອງຖ່າຍຮູບລະດັບນ້ຳ (${missing.join(', ')}) ກ່ອນບັນທຶກ!`
        )
      );
      return;
    }

    setSaving(true);
    try {
      const payloadLevels = {};
      const finalPhotos = {};
      for (const w of WELL_NUMBERS) {
        const k = String(w);
        if (isLocked(k)) continue;
        const val = parseNum(levels[k]);
        payloadLevels[k] = val;

        let dataUrl = pendingPhotos[k];
        const info = photoFilesRef.current[k];
        if (dataUrl && info?.file && String(info.stampedVal ?? '') !== String(val ?? '')) {
          try {
            dataUrl = await compressAndWatermarkTempPhoto(info.file, {
              batchCode: wellCode(w),
              location: wellTitleVi(w),
              dayLabel: `Mức nước 01/${String(ledger.month).padStart(2, '0')}`,
              valueLabel: val !== null ? `${formatWellNum(val)} m` : 'Mức nước (m)',
              authorName: user?.full_name || user?.username || '',
            });
          } catch {
            // keep existing
          }
        }
        if (dataUrl) finalPhotos[`level_${k}`] = dataUrl;
      }

      await onSave(ledger.ym, { water_levels: payloadLevels, photos: finalPhotos });
      onClose();
    } catch (e) {
      setErr(e?.message || 'Lỗi lưu mức nước');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl bg-white rounded-t-[26px] sm:rounded-[26px] border border-zinc-200/90 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-pin-sheet sm:animate-pin-in"
      >
        <div className="px-4 sm:px-5 py-4 border-b border-zinc-100 flex items-start justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
              <Droplets className="w-3.5 h-3.5 text-zinc-400" />
              <span>{trPair(lang, 'Đo vào ngày 01 hàng tháng', 'ແທກໃນວັນທີ 1 ທຸກເດືອນ')}</span>
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-zinc-950 mt-0.5">
              {trPair(lang, 'Mức nước giếng khoan (m)', 'ລະດັບນ້ຳບາດານ (m)')} · {formatYmLabel(ledger.ym, lang)}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-2.5 bg-zinc-50/60">
          {err && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{err}</span>
            </div>
          )}

          {WELL_NUMBERS.map((w) => {
            const k = String(w);
            const locked = isLocked(k);
            const prevLvl = ledger.prevWaterLevels?.[k];
            const metaObj = ledger.monthMeta?.water_level_meta?.[k];
            const existingPhotoId = metaObj?.photoId || null;
            const previewPhoto = pendingPhotos[k] || null;
            const hasPhoto = Boolean(previewPhoto || existingPhotoId);

            return (
              <div key={w} className="rounded-2xl border border-zinc-200/80 bg-white p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-zinc-400">
                      {wellCode(w)}
                    </span>
                    <span className="text-xs font-semibold text-zinc-900">
                      {trPair(lang, wellTitleVi(w), wellTitleLo(w))}
                    </span>
                    {locked && <Lock className="w-3.5 h-3.5 text-zinc-400" />}
                  </div>
                  {prevLvl !== null && prevLvl !== undefined && (
                    <span className="text-[11px] text-zinc-500 font-mono">
                      {trPair(lang, 'Tháng trước', 'ເດືອນກ່ອນ')}: {formatWellNum(prevLvl)} m
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={locked}
                      value={levels[k] ?? ''}
                      onChange={(e) =>
                        setLevels((prev) => ({
                          ...prev,
                          [k]: e.target.value.replace(/[^0-9.,]/g, ''),
                        }))
                      }
                      placeholder={trPair(lang, 'Nhập mức nước (m)...', 'ປ້ອນລະດັບນ້ຳ (m)...')}
                      className={`w-full px-3 py-2 pr-9 rounded-xl pin-input font-mono font-semibold text-sm ${
                        locked ? 'bg-zinc-100 text-zinc-500 cursor-not-allowed' : ''
                      }`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400">
                      m
                    </span>
                  </div>

                  {!locked && (
                    <label
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer shrink-0 transition ${
                        hasPhoto
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : parseNum(levels[k]) !== null
                          ? 'bg-amber-50 border-amber-400 text-amber-900'
                          : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400'
                      }`}
                    >
                      {busyWell === k ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : hasPhoto ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Camera className="w-4 h-4" />
                      )}
                      <span className="hidden sm:inline">
                        {hasPhoto
                          ? trPair(lang, 'Đổi ảnh', 'ປ່ຽນຮູບ')
                          : trPair(lang, 'Chụp ảnh *', 'ຖ່າຍຮູບ *')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) handleCapturePhoto(w, f);
                        }}
                      />
                    </label>
                  )}

                  {hasPhoto && (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectPhoto?.({
                          key: `level_${k}`,
                          kind: 'water_level',
                          well: w,
                          ym: ledger.ym,
                          levelVal: parseNum(levels[k]),
                          photoId: existingPhotoId,
                          localDataUrl: previewPhoto,
                          by: metaObj?.by || user?.full_name || '',
                          username: metaObj?.username || user?.username || '',
                          at: metaObj?.at || new Date().toISOString(),
                        })
                      }
                      className="w-9 h-9 rounded-xl overflow-hidden border border-emerald-300 bg-zinc-900 shrink-0 relative group cursor-pointer"
                    >
                      <img
                        src={getWellPhotoSrc(existingPhotoId, previewPhoto)}
                        alt={wellCode(w)}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                        <Eye className="w-3.5 h-3.5 text-white" />
                      </span>
                    </button>
                  )}
                </div>

                {metaObj?.by && (
                  <div className="mt-1.5 text-[10.5px] text-zinc-400">
                    {shortAuthorName(metaObj.by, lang)} · {formatMetaTime(metaObj.at)}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-4 sm:px-5 py-3.5 pb-safe bg-white border-t border-zinc-100 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-medium cursor-pointer"
          >
            {trPair(lang, 'Đóng', 'ປິດ')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="pin-btn-primary px-5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            {trPair(lang, 'Lưu mức nước', 'ບັນທຶກລະດັບນ້ຳ')}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Camera, Thermometer, User, Clock, ExternalLink, CheckCircle2 } from 'lucide-react';
import { trPair } from '../i18n';
import { formatMetaTime, shortAuthorName } from '../utils/compostWorkflow';
import { getTempPhotoSrc, phaseShortLabel, proofPhotoShortLabel } from '../utils/tempPhoto';

export default function PhotoProofModal({
  open,
  batch,
  photos = [],
  initialKey = null,
  lang = 'both',
  onClose,
  onOpenBatchDetail = null,
}) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!open || photos.length === 0) return;
    if (initialKey) {
      const idx = photos.findIndex((p) => p.key === initialKey);
      setIndex(idx >= 0 ? idx : 0);
    } else {
      setIndex(0);
    }
  }, [open, initialKey, photos.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') setIndex((i) => (i > 0 ? i - 1 : photos.length - 1));
      if (e.key === 'ArrowRight') setIndex((i) => (i < photos.length - 1 ? i + 1 : 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, photos.length, onClose]);

  if (!open || photos.length === 0) return null;

  const current = photos[Math.min(index, photos.length - 1)];
  const isMoldPhoto = current.kind === 'white_mold' || current.key === 'white_mold';
  const src = getTempPhotoSrc(current.photoId, current.localDataUrl);
  const authorDisplay = current.by ? shortAuthorName(current.by, lang) : current.username || '—';
  const timeDisplay = formatMetaTime(current.at);

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-zinc-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-pin-in"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] text-zinc-500">
              <Camera className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="font-semibold text-zinc-800 truncate">
                {batch?.batch_code || 'Mẻ ủ'}
                {batch?.location ? ` · ${batch.location.split('/')[0].trim()}` : ''}
              </span>
              <span className="font-mono text-zinc-400">
                ({index + 1}/{photos.length})
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-semibold text-zinc-950 mt-0.5 truncate">
              {isMoldPhoto
                ? trPair(lang, 'Ảnh minh chứng mốc trắng', 'ຮູບຢືນຢັນກວດເຫັດຂາວ')
                : `${trPair(lang, 'Ảnh đối chiếu bảng nhiệt độ', 'ຮູບຢືນຢັນໜ້າຈໍອຸນຫະພູມ')} · ${phaseShortLabel(current.phaseIdx, current.dayNum, lang)}`}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenBatchDetail && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBatchDetail(batch, current.phaseIdx);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-medium cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{trPair(lang, 'Mở chi tiết mẻ', 'ເປີດລາຍລະອຽດ')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Image Stage */}
        <div className="relative bg-zinc-950 flex items-center justify-center min-h-[260px] max-h-[58vh] overflow-hidden">
          <img
            src={src}
            alt={`${batch?.batch_code || ''} ${current.key}`}
            className="max-w-full max-h-[58vh] object-contain select-none"
          />

          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setIndex((i) => (i > 0 ? i - 1 : photos.length - 1))}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setIndex((i) => (i < photos.length - 1 ? i + 1 : 0))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* Verification Comparison Strip */}
        <div className="px-4 sm:px-5 py-3.5 bg-zinc-50 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3">
          {isMoldPhoto ? (
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold ${
                  current.moldVal === 'yes'
                    ? 'bg-emerald-900 text-white'
                    : 'bg-zinc-900 text-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                {current.moldVal === 'yes'
                  ? trPair(lang, 'Có mốc trắng (ມີ / Có)', 'ມີເຫັດຂາວ (ມີ)')
                  : current.moldVal === 'no'
                  ? trPair(lang, 'Không có mốc trắng', 'ບໍ່ມີເຫັດຂາວ')
                  : trPair(lang, 'Kiểm tra mốc trắng', 'ກວດເຫັດຂາວ')}
              </span>
              <span className="text-xs text-zinc-500">
                {trPair(lang, 'Kết quả nhân viên đã chọn', 'ຜົນກວດກາທີ່ພະນັກງານບັນທຶກ')}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 text-white text-sm font-mono font-bold">
                <Thermometer className="w-4 h-4 text-emerald-400" />
                {current.tempVal !== null && current.tempVal !== undefined ? `${current.tempVal}°C` : '—'}
              </span>
              <span className="text-xs text-zinc-500">
                {trPair(lang, 'Số nhiệt độ nhân viên đã nhập', 'ອຸນຫະພູມທີ່ພະນັກງານບັນທຶກ')}
              </span>
            </div>
          )}

          <div className="flex items-center gap-3 text-xs text-zinc-600">
            <span className="inline-flex items-center gap-1 font-medium text-zinc-800">
              <User className="w-3.5 h-3.5 text-zinc-400" />
              {authorDisplay}
            </span>
            {timeDisplay && (
              <span className="inline-flex items-center gap-1 font-mono text-zinc-500">
                <Clock className="w-3.5 h-3.5 text-zinc-400" />
                {timeDisplay}
              </span>
            )}
          </div>
        </div>

        {/* Thumbnail Strip if multiple photos */}
        {photos.length > 1 && (
          <div className="px-4 sm:px-5 py-2.5 bg-white border-t border-zinc-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {photos.map((p, i) => {
              const active = i === index;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setIndex(i)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
                    active
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  {proofPhotoShortLabel(p, 'vi')}
                  {p.kind !== 'white_mold' && p.key !== 'white_mold' && p.tempVal !== null && p.tempVal !== undefined
                    ? ` · ${p.tempVal}°`
                    : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

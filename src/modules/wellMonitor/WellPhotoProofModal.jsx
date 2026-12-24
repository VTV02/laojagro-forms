import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Camera, Droplets, Gauge, User, Clock, Pencil } from 'lucide-react';
import { trPair } from '../../i18n';
import { formatMetaTime, shortAuthorName } from '../../utils/compostWorkflow';
import {
  formatShortDayDate,
  formatWellNum,
  getWellPhotoSrc,
  wellCode,
  wellTitleVi,
} from './wellUtils';

export default function WellPhotoProofModal({
  open,
  photos = [],
  initialKey = null,
  lang = 'both',
  canEdit = false,
  onEdit,
  onClose,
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
  const src = getWellPhotoSrc(current.photoId, current.localDataUrl);
  const authorDisplay = current.by ? shortAuthorName(current.by, lang) : current.username || '—';
  const timeDisplay = formatMetaTime(current.at);
  const isLevel = current.kind === 'water_level';
  const isOpening = current.kind === 'opening';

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
              <span className="font-mono font-semibold text-zinc-800">
                {wellCode(current.well)} · {wellTitleVi(current.well)}
              </span>
              {current.logDate && (
                <span className="text-zinc-500">· {formatShortDayDate(current.logDate)}</span>
              )}
              <span className="font-mono text-zinc-400">
                ({index + 1}/{photos.length})
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-semibold text-zinc-950 mt-0.5 truncate">
              {isLevel
                ? trPair(lang, 'Ảnh minh chứng mức nước ngày 01', 'ຮູບຢືນຢັນລະດັບນ້ຳວັນທີ 1')
                : isOpening
                ? trPair(lang, 'Ảnh đối chiếu chỉ số đầu kỳ (Hàng 6)', 'ຮູບຢືນຢັນເລກໂມງຕົ້ນເດືອນ')
                : trPair(lang, 'Ảnh đối chiếu mặt đồng hồ nước (9h sáng)', 'ຮູບຢືນຢັນໜ້າໂມງນ້ຳ (9 ໂມງເຊົ້າ)')}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(current)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-medium cursor-pointer transition"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{trPair(lang, 'Chỉnh sửa / Xóa', 'ແກ້ໄຂ / ລຶບ')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Image Stage */}
        <div className="relative bg-zinc-950 flex items-center justify-center min-h-[260px] max-h-[58vh] overflow-hidden">
          <img
            src={src}
            alt={`${wellCode(current.well)} proof`}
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

        {/* Verification Strip */}
        <div className="px-4 sm:px-5 py-3.5 bg-zinc-50 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {isLevel ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-900 text-white text-sm font-mono font-bold">
                <Droplets className="w-4 h-4 text-sky-300" />
                {current.levelVal !== null && current.levelVal !== undefined
                  ? `${formatWellNum(current.levelVal)} m`
                  : '—'}
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 text-white text-sm font-mono font-bold">
                  <Gauge className="w-4 h-4 text-emerald-400" />
                  {current.meterVal !== null && current.meterVal !== undefined
                    ? `${formatWellNum(current.meterVal)} m³`
                    : '—'}
                </span>
                {current.consumptionVal !== null && current.consumptionVal !== undefined && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 border border-amber-300/70 text-xs font-mono font-semibold">
                    +{formatWellNum(current.consumptionVal)} m³
                  </span>
                )}
              </>
            )}
          </div>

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

        {/* Pill strip when multiple photos */}
        {photos.length > 1 && (
          <div className="px-4 sm:px-5 py-2.5 bg-white border-t border-zinc-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {photos.map((p, i) => {
              const active = i === index;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setIndex(i)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap transition cursor-pointer shrink-0 font-mono ${
                    active
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  {wellCode(p.well)}
                  {p.kind === 'water_level' && p.levelVal != null
                    ? ` · ${formatWellNum(p.levelVal)}m`
                    : p.meterVal != null
                    ? ` · ${formatWellNum(p.meterVal)}`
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

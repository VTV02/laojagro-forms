import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Check,
  Camera,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  Lock,
  RotateCcw,
  Droplets,
  Gauge,
  Minus,
  Plus,
  Loader2,
  Eye,
  Trash2,
} from 'lucide-react';
import { trPair } from '../../i18n';
import { compressAndWatermarkTempPhoto } from '../../utils/tempPhoto';
import { formatMetaTime, shortAuthorName } from '../../utils/compostWorkflow';
import { hasPermission } from '../../utils/permissions';
import {
  WELL_NUMBERS,
  formatShortDayDate,
  formatWellNum,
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

/**
 * 1-Thumb Mobile Bottom Sheet for Well Monitoring (mirrors QuickEntrySheet from compost_f1).
 * Supports 3 modes:
 * - 'day': Daily 9:00 AM meter reading (with rear camera proof, live consumption, 0m3 idle, meter reset, Save & Next well)
 * - 'opening': Row 6 opening baseline (end of previous month)
 * - 'water_level': Table 2 Day-01 monthly water level (meters)
 */
export default function WellQuickEntrySheet({
  open,
  mode = 'day',
  dayNum = 1,
  initialWell = 1,
  ledger,
  user,
  lang = 'both',
  onClose,
  onSaveDay,
  onSaveOpening,
  onSaveWaterLevels,
  onInspectPhoto,
}) {
  const canEditLocked = hasPermission(user, 'edit_locked');
  const canDelete = hasPermission(user, 'delete_record');
  const canViewAnalytics = hasPermission(user, 'view_analytics');
  const isWorker = !canEditLocked;
  const requirePhoto = true;

  const [well, setWell] = useState(initialWell);
  const [inputStr, setInputStr] = useState('');
  const [resetOn, setResetOn] = useState(false);
  const [oldFinalStr, setOldFinalStr] = useState('');
  const [resetReason, setResetReason] = useState('Thay đồng hồ mới');

  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoStampedVal, setPhotoStampedVal] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const cameraInputRef = useRef(null);
  const numberInputRef = useRef(null);

  const dayRow = useMemo(() => {
    if (!ledger || mode !== 'day') return null;
    return ledger.days?.find((d) => d.day === Number(dayNum)) || null;
  }, [ledger, mode, dayNum]);

  useEffect(() => {
    if (!open) return;
    setWell(initialWell || 1);
  }, [open, initialWell, dayNum, mode]);

  // Helper to read current saved state for well `w`
  function getWellState(w) {
    const k = String(w);
    if (!ledger) return { savedVal: null, prevVal: null, meta: null, resetObj: null, locked: false };

    if (mode === 'opening') {
      const manual = ledger.manualOpeningMeters?.[k] ?? null;
      const eff = ledger.openingMeters?.[k] ?? null;
      const meta = ledger.monthMeta?.opening_meta?.[k] || null;
      const carryoverPhotoId = !isWorker ? ledger.carryoverPhotoIds?.[k] || null : null;
      return {
        savedVal: manual !== null ? manual : eff,
        manualVal: manual,
        prevVal: null,
        meta,
        carryoverPhotoId,
        resetObj: null,
        locked: !canEditLocked && manual !== null,
        isCarryover: ledger.openingSources?.[k] === 'carryover',
      };
    }

    if (mode === 'water_level') {
      const savedVal = ledger.waterLevels?.[k] ?? null;
      const prevVal = ledger.prevWaterLevels?.[k] ?? null;
      const meta = ledger.monthMeta?.water_level_meta?.[k] || null;
      return {
        savedVal,
        prevVal,
        meta,
        resetObj: null,
        locked: !canEditLocked && savedVal !== null,
      };
    }

    // mode === 'day'
    const savedVal = dayRow?.meters?.[k] ?? null;
    const prevVal = dayRow?.prevMeters?.[k] ?? null;
    const meta = dayRow?.field_meta?.[k] || null;
    const resetObj = dayRow?.resets?.[k] || null;
    return {
      savedVal,
      prevVal,
      meta,
      resetObj,
      locked: !canEditLocked && savedVal !== null,
    };
  }

  const currentWellState = getWellState(well);

  // Sync draft input whenever modal opens or user switches wells
  useEffect(() => {
    if (!open || !ledger) return;
    const st = getWellState(well);
    setInputStr(st.savedVal !== null && st.savedVal !== undefined ? String(st.savedVal) : '');
    setResetOn(Boolean(st.resetObj?.enabled));
    setOldFinalStr(
      st.resetObj?.old_final !== null && st.resetObj?.old_final !== undefined
        ? String(st.resetObj.old_final)
        : ''
    );
    setResetReason(st.resetObj?.reason || 'Thay đồng hồ mới');
    setPhotoDataUrl(null);
    setPhotoFile(null);
    setPhotoStampedVal(null);
    setPhotoBusy(false);
    setErrorMsg('');
  }, [open, well, mode, dayNum, ledger]);

  const parsedVal = parseNum(inputStr);
  const prevVal = currentWellState.prevVal;
  const locked = currentWellState.locked;
  const existingPhotoId = currentWellState.meta?.photoId || currentWellState.carryoverPhotoId || null;
  const hasPhoto = Boolean(photoDataUrl || existingPhotoId);
  const canSubmitWithoutNewPhoto =
    hasPhoto ||
    (canEditLocked &&
      mode === 'opening' &&
      currentWellState.manualVal !== null &&
      currentWellState.manualVal !== undefined);
  const canDeleteCurrent =
    canDelete &&
    !locked &&
    (mode === 'opening'
      ? currentWellState.manualVal !== null && currentWellState.manualVal !== undefined
      : currentWellState.savedVal !== null && currentWellState.savedVal !== undefined);

  // Live consumption / delta computation
  const liveInfo = useMemo(() => {
    if (parsedVal === null) return { cons: null, status: 'empty' };
    if (mode === 'opening') return { cons: null, status: 'ok' };
    if (mode === 'water_level') {
      const delta = prevVal !== null ? Math.round((parsedVal - prevVal) * 100) / 100 : null;
      return { cons: delta, status: 'ok' };
    }
    if (resetOn) {
      const oldFinal = parseNum(oldFinalStr);
      const cons =
        oldFinal !== null && prevVal !== null && oldFinal >= prevVal
          ? Math.round(((oldFinal - prevVal) + parsedVal) * 100) / 100
          : parsedVal;
      return { cons, status: 'reset' };
    }
    if (prevVal === null) return { cons: null, status: 'no_opening' };
    const diff = Math.round((parsedVal - prevVal) * 100) / 100;
    if (diff < 0) return { cons: null, status: 'decrease' };
    return { cons: diff, status: diff === 0 ? 'idle' : 'ok' };
  }, [parsedVal, prevVal, mode, resetOn, oldFinalStr]);

  // Find next unrecorded well for seamless "Lưu & sang GK tiếp →"
  const nextPendingWell = useMemo(() => {
    if (!ledger) return null;
    const isFilled = (w) => {
      const k = String(w);
      if (mode === 'opening') return ledger.openingMeters?.[k] != null;
      if (mode === 'water_level') return ledger.waterLevels?.[k] != null;
      return dayRow?.meters?.[k] != null;
    };
    // Search forward from well+1..9, then wrap 1..well-1
    for (let offset = 1; offset < WELL_NUMBERS.length; offset++) {
      const candidate = ((well - 1 + offset) % WELL_NUMBERS.length) + 1;
      if (!isFilled(candidate)) return candidate;
    }
    return null;
  }, [ledger, dayRow, mode, well]);

  if (!open || !ledger) return null;

  function applyQuickDelta(delta) {
    if (locked) return;
    setErrorMsg('');
    if (mode === 'water_level') {
      const base = parsedVal !== null ? parsedVal : prevVal !== null ? prevVal : 10;
      const next = Math.max(0, Math.round((base + delta) * 100) / 100);
      setInputStr(String(next));
      return;
    }
    if (delta === 0 && prevVal !== null) {
      setInputStr(String(prevVal));
      setResetOn(false);
      return;
    }
    const base = parsedVal !== null ? parsedVal : prevVal !== null ? prevVal : 0;
    const next = Math.max(0, Math.round((base + delta) * 100) / 100);
    setInputStr(String(next));
  }

  async function handleCapturePhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setErrorMsg('');
    try {
      const dateStr =
        mode === 'opening'
          ? `Đầu kỳ ${ledger.ym}`
          : mode === 'water_level'
          ? `Mức nước 01/${String(ledger.month).padStart(2, '0')}`
          : formatShortDayDate(dayRow?.log_date || '');
      const unitLabel =
        mode === 'water_level'
          ? parsedVal !== null
            ? `${formatWellNum(parsedVal)} m`
            : 'Mức nước (m)'
          : parsedVal !== null
          ? `${formatWellNum(parsedVal)} m³`
          : 'Đồng hồ nước';
      const dataUrl = await compressAndWatermarkTempPhoto(file, {
        batchCode: wellCode(well),
        location: wellTitleVi(well),
        dayLabel: dateStr,
        valueLabel: unitLabel,
        authorName: user?.full_name || user?.username || '',
      });
      setPhotoDataUrl(dataUrl);
      setPhotoFile(file);
      setPhotoStampedVal(parsedVal);
    } catch (err) {
      setErrorMsg(err?.message || 'Không thể xử lý ảnh chụp');
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleCommit({ advanceNext = false } = {}) {
    if (locked) return;
    setErrorMsg('');

    if (parsedVal === null) {
      setErrorMsg(
        mode === 'water_level'
          ? trPair(lang, 'Vui lòng nhập mức nước (m)!', 'ກະລຸນາປ້ອນລະດັບນ້ຳ (m)!')
          : trPair(lang, 'Vui lòng nhập chỉ số đồng hồ (m³)!', 'ກະລຸນາປ້ອນເລກໂມງນ້ຳ (m³)!')
      );
      numberInputRef.current?.focus();
      return;
    }

    if (mode === 'day' && liveInfo.status === 'decrease' && !resetOn) {
      setErrorMsg(
        trPair(
          lang,
          `Số mới (${formatWellNum(parsedVal)}) nhỏ hơn kỳ trước (${formatWellNum(prevVal)}). Kiểm tra lại hoặc bật "Đã thay đồng hồ mới".`,
          `ເລກໃໝ່ (${formatWellNum(parsedVal)}) ນ້ອຍກວ່າກ່ອນ (${formatWellNum(prevVal)}).`
        )
      );
      return;
    }

    if (requirePhoto && !canSubmitWithoutNewPhoto) {
      setErrorMsg(
        trPair(
          lang,
          'Bắt buộc chụp ảnh mặt đồng hồ nước trước khi lưu!',
          'ຕ້ອງຖ່າຍຮູບໜ້າໂມງນ້ຳກ່ອນບັນທຶກ!'
        )
      );
      return;
    }

    setSaving(true);
    try {
      let finalPhoto = photoDataUrl;
      if (photoFile && String(photoStampedVal ?? '') !== String(parsedVal ?? '')) {
        try {
          const dateStr =
            mode === 'opening'
              ? `Đầu kỳ ${ledger.ym}`
              : mode === 'water_level'
              ? `Mức nước 01/${String(ledger.month).padStart(2, '0')}`
              : formatShortDayDate(dayRow?.log_date || '');
          const unitLabel =
            mode === 'water_level'
              ? `${formatWellNum(parsedVal)} m`
              : `${formatWellNum(parsedVal)} m³`;
          finalPhoto = await compressAndWatermarkTempPhoto(photoFile, {
            batchCode: wellCode(well),
            location: wellTitleVi(well),
            dayLabel: dateStr,
            valueLabel: unitLabel,
            authorName: user?.full_name || user?.username || '',
          });
        } catch {
          // keep previously compressed image
        }
      }

      const k = String(well);
      if (mode === 'opening') {
        await onSaveOpening(ledger.ym, {
          opening_meters: { [k]: parsedVal },
          ...(finalPhoto ? { photos: { [`opening_${k}`]: finalPhoto } } : {}),
        });
      } else if (mode === 'water_level') {
        await onSaveWaterLevels(ledger.ym, {
          water_levels: { [k]: parsedVal },
          ...(finalPhoto ? { photos: { [`level_${k}`]: finalPhoto } } : {}),
        });
      } else {
        await onSaveDay(dayRow.log_date, {
          meters: { [k]: parsedVal },
          resets: {
            [k]: resetOn
              ? {
                  enabled: true,
                  old_final: parseNum(oldFinalStr),
                  reason: resetReason || 'Thay đồng hồ mới',
                }
              : null,
          },
          ...(finalPhoto ? { photos: { [`meter_${k}`]: finalPhoto } } : {}),
        });
      }

      if (advanceNext && nextPendingWell) {
        setWell(nextPendingWell);
      } else {
        onClose();
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi khi lưu dữ liệu');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCurrent() {
    if (!canDeleteCurrent || saving) return;
    const label =
      mode === 'opening'
        ? trPair(lang, `Xóa mốc đầu kỳ ${wellCode(well)}?`, `ລຶບຕົ້ນເດືອນ ${wellCode(well)} ບໍ່?`)
        : mode === 'water_level'
        ? trPair(lang, `Xóa mức nước ${wellCode(well)}?`, `ລຶບລະດັບນ້ຳ ${wellCode(well)} ບໍ່?`)
        : trPair(lang, `Xóa chỉ số 9h của ${wellCode(well)}?`, `ລຶບເລກໂມງ ${wellCode(well)} ບໍ່?`);
    if (!window.confirm(label)) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const k = String(well);
      if (mode === 'opening') {
        await onSaveOpening(ledger.ym, { opening_meters: { [k]: null } });
      } else if (mode === 'water_level') {
        await onSaveWaterLevels(ledger.ym, { water_levels: { [k]: null } });
      } else {
        await onSaveDay(dayRow.log_date, {
          meters: { [k]: null },
          resets: { [k]: null },
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || 'Không thể xóa dữ liệu');
    } finally {
      setSaving(false);
    }
  }

  const unit = mode === 'water_level' ? 'm' : 'm³';
  const canSubmit =
    !locked &&
    !saving &&
    !photoBusy &&
    parsedVal !== null &&
    !(mode === 'day' && liveInfo.status === 'decrease' && !resetOn) &&
    (!requirePhoto || canSubmitWithoutNewPhoto);

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-zinc-950/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white rounded-t-[28px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden animate-pin-sheet sm:animate-pin-in max-h-[94vh] flex flex-col"
      >
        {/* Mobile Drag Indicator */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-200" />
        </div>

        {/* Header */}
        <div className="px-5 pt-2 pb-3 border-b border-zinc-100 shrink-0 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400 truncate">
                {mode === 'water_level' ? (
                  <Droplets className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                ) : (
                  <Gauge className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                )}
                <span className="truncate">
                  {mode === 'opening'
                    ? `${trPair(lang, 'Đầu kỳ (Hàng 6)', 'ຕົ້ນເດືອນ (ແຖວ 6)')} · ${String(ledger.month).padStart(2, '0')}/${ledger.year}`
                    : mode === 'water_level'
                    ? `${trPair(lang, 'Mức nước ngày 01', 'ລະດັບນ້ຳວັນທີ 1')} · ${String(ledger.month).padStart(2, '0')}/${ledger.year}`
                    : `${trPair(lang, 'Ghi 9h sáng', 'ຈົດ 9 ໂມງ')} · ${formatShortDayDate(dayRow?.log_date)}`}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <h3 className="text-base font-semibold text-zinc-950">
                  {wellCode(well)} · {trPair(lang, wellTitleVi(well), wellTitleLo(well))}
                </h3>
                {locked && <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 -mr-1 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 1-Thumb Well Switcher Strip (GK01 .. GK09) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {WELL_NUMBERS.map((w) => {
              const k = String(w);
              const active = w === well;
              const filled =
                mode === 'opening'
                  ? ledger.openingMeters?.[k] != null
                  : mode === 'water_level'
                  ? ledger.waterLevels?.[k] != null
                  : dayRow?.meters?.[k] != null;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWell(w)}
                  className={`h-8 px-2.5 rounded-xl text-[11px] font-mono font-medium inline-flex items-center gap-1.5 border transition cursor-pointer shrink-0 ${
                    active
                      ? 'bg-zinc-950 text-white border-zinc-950 shadow-2xs'
                      : filled
                      ? 'bg-white text-zinc-900 border-zinc-200 hover:border-zinc-400'
                      : 'bg-zinc-50 text-zinc-500 border-zinc-200/70 hover:border-zinc-300'
                  }`}
                >
                  <span>{wellCode(w)}</span>
                  {filled && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        active ? 'bg-emerald-400' : 'bg-emerald-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 pb-safe space-y-4 overflow-y-auto">
          {/* Previous Reading & Live Consumption Pill */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="text-zinc-500">
              {mode === 'opening' ? (
                currentWellState.isCarryover ? (
                  <span className="text-sky-700 font-medium">
                    {trPair(lang, 'Đang tự kéo từ tháng trước', 'ດຶງມາຈາກເດືອນກ່ອນອັດຕະໂນມັດ')}
                  </span>
                ) : (
                  trPair(lang, 'Chỉ số đồng hồ chốt cuối tháng trước', 'ເລກໂມງທ້າຍເດືອນກ່ອນ')
                )
              ) : (
                <>
                  {mode === 'water_level'
                    ? trPair(lang, 'Tháng trước', 'ເດືອນກ່ອນ')
                    : trPair(lang, 'Kỳ trước', 'ກ່ອນໜ້າ')}
                  :{' '}
                  <strong className="font-mono text-zinc-900">
                    {prevVal !== null && prevVal !== undefined ? `${formatWellNum(prevVal)} ${unit}` : '—'}
                  </strong>
                </>
              )}
            </div>

            {canViewAnalytics && mode === 'day' && liveInfo.cons !== null && (
              <span className="font-mono text-xs font-semibold text-zinc-900 tabular-nums">
                {trPair(lang, 'Tiêu thụ', 'ໃຊ້ໄດ້')}: +{formatWellNum(liveInfo.cons)} m³
              </span>
            )}
            {mode === 'day' && liveInfo.status === 'no_opening' && (
              <span className="text-[11px] text-amber-700 font-medium">
                {trPair(lang, 'Chưa có mốc đầu kỳ', 'ຍັງບໍ່ມີຕົ້ນເດືອນ')}
              </span>
            )}
          </div>

          {/* Big Sunlight-Readable Numeric Input + Stepper */}
          <div className="flex items-center gap-2">
            {!locked && (
              <button
                type="button"
                onClick={() => applyQuickDelta(mode === 'water_level' ? -0.5 : -1)}
                className="h-14 w-12 rounded-2xl bg-zinc-100 active:bg-zinc-200 text-zinc-900 flex items-center justify-center cursor-pointer shrink-0 transition"
                title="-1"
              >
                <Minus className="w-5 h-5" />
              </button>
            )}

            <div className="relative flex-1 min-w-0">
              <input
                ref={numberInputRef}
                type="text"
                inputMode="decimal"
                disabled={locked}
                value={inputStr}
                onChange={(e) => {
                  setInputStr(e.target.value.replace(/[^0-9.,]/g, ''));
                  setErrorMsg('');
                }}
                placeholder={
                  prevVal !== null && prevVal !== undefined
                    ? String(prevVal)
                    : mode === 'water_level'
                    ? 'VD: 14.5'
                    : 'VD: 12450'
                }
                className={`w-full h-14 px-4 pr-11 rounded-2xl pin-input text-2xl font-bold font-mono text-center ${
                  locked
                    ? 'bg-zinc-100 text-zinc-500 cursor-not-allowed'
                    : liveInfo.status === 'decrease'
                    ? 'border-rose-400 bg-rose-50/40'
                    : ''
                }`}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-mono font-medium text-zinc-400 pointer-events-none">
                {unit}
              </span>
            </div>

            {!locked && (
              <button
                type="button"
                onClick={() => applyQuickDelta(mode === 'water_level' ? 0.5 : 1)}
                className="h-14 w-12 rounded-2xl bg-zinc-100 active:bg-zinc-200 text-zinc-900 flex items-center justify-center cursor-pointer shrink-0 transition"
                title="+1"
              >
                <Plus className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* 44px Quick 1-Thumb Presets (Daily mode with previous reading) */}
          {!locked && mode === 'day' && prevVal !== null && (
            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => applyQuickDelta(0)}
                className={`h-11 rounded-xl border text-xs font-mono font-semibold transition cursor-pointer ${
                  parsedVal === prevVal
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-zinc-50 text-zinc-800 border-zinc-200 active:bg-zinc-200'
                }`}
              >
                = 0 m³
              </button>
              {[10, 50, 100].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => applyQuickDelta(d)}
                  className="h-11 rounded-xl border bg-white text-zinc-800 border-zinc-200 active:bg-zinc-100 text-xs font-mono font-semibold transition cursor-pointer"
                >
                  +{d}
                </button>
              ))}
            </div>
          )}

          {/* Decrease Alert & Meter Replacement Reset Toggle */}
          {mode === 'day' && !locked && (liveInfo.status === 'decrease' || resetOn) && (
            <div
              className={`p-3 rounded-2xl border space-y-2.5 ${
                resetOn
                  ? 'bg-sky-50/80 border-sky-200'
                  : 'bg-rose-50 border-rose-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-medium ${
                    resetOn ? 'text-sky-950' : 'text-rose-800'
                  }`}
                >
                  {resetOn
                    ? trPair(lang, 'Đang bật: Đã thay đồng hồ mới', 'ເປີດ: ປ່ຽນໂມງໃໝ່ແລ້ວ')
                    : trPair(
                        lang,
                        `Số mới nhỏ hơn kỳ trước (${formatWellNum(prevVal)} m³)`,
                        `ເລກໃໝ່ນ້ອຍກວ່າກ່ອນ (${formatWellNum(prevVal)} m³)`
                      )}
                </span>
                <button
                  type="button"
                  onClick={() => setResetOn((r) => !r)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer shrink-0 ${
                    resetOn
                      ? 'bg-white border border-sky-300 text-sky-900'
                      : 'bg-rose-600 text-white'
                  }`}
                >
                  <RotateCcw className="w-3 h-3" />
                  {resetOn
                    ? trPair(lang, 'Tắt', 'ປິດ')
                    : trPair(lang, 'Thay đồng hồ', 'ປ່ຽນໂມງ')}
                </button>
              </div>

              {resetOn && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] font-medium text-sky-900 mb-1">
                      {trPair(lang, 'Số cuối đồng hồ cũ', 'ເລກສຸດທ້າຍໂມງເກົ່າ')}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={oldFinalStr}
                      onChange={(e) => setOldFinalStr(e.target.value.replace(/[^0-9.,]/g, ''))}
                      placeholder={prevVal != null ? `>= ${prevVal}` : 'Tùy chọn'}
                      className="w-full px-2.5 py-2 rounded-xl bg-white border border-sky-200 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-medium text-sky-900 mb-1">
                      {trPair(lang, 'Lý do', 'ເຫດຜົນ')}
                    </label>
                    <input
                      type="text"
                      value={resetReason}
                      onChange={(e) => setResetReason(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-white border border-sky-200 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Big Dashed Rear-Camera Proof Card (Same signature UX as compost QuickEntrySheet) */}
          <div className="space-y-2">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleCapturePhoto}
              className="hidden"
            />

            {hasPhoto ? (
              <div className="p-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onInspectPhoto?.({
                      key: `${mode}_${well}`,
                      kind: mode === 'water_level' ? 'water_level' : mode === 'opening' ? 'opening' : 'meter',
                      well,
                      logDate: dayRow?.log_date || '',
                      meterVal: mode === 'water_level' ? null : parsedVal,
                      levelVal: mode === 'water_level' ? parsedVal : null,
                      consumptionVal: mode === 'day' ? liveInfo.cons : null,
                      photoId: existingPhotoId,
                      localDataUrl: photoDataUrl,
                      by: currentWellState.meta?.by || user?.full_name || '',
                      username: currentWellState.meta?.username || user?.username || '',
                      at: currentWellState.meta?.at || new Date().toISOString(),
                    })
                  }
                  className="w-16 h-12 rounded-xl overflow-hidden border border-emerald-200 shrink-0 bg-zinc-900 relative group cursor-pointer"
                >
                  <img
                    src={getWellPhotoSrc(existingPhotoId, photoDataUrl)}
                    alt={`${wellCode(well)} proof`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                    <Eye className="w-4 h-4 text-white" />
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-emerald-900 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">
                      {mode === 'water_level'
                        ? trPair(lang, 'Đã chụp ảnh mức nước', 'ຖ່າຍຮູບລະດັບນ້ຳແລ້ວ')
                        : trPair(lang, 'Đã chụp ảnh mặt đồng hồ', 'ຖ່າຍຮູບໜ້າໂມງນ້ຳແລ້ວ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-700/80 mt-0.5 truncate">
                    {trPair(lang, 'Tự động đóng dấu ngày giờ & người nhập', 'ປະທັບວັນເວລາອັດຕະໂນມັດ')}
                  </div>
                </div>
                {!locked && (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => cameraInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 active:bg-emerald-100"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {trPair(lang, 'Chụp lại', 'ຖ່າຍໃໝ່')}
                  </button>
                )}
              </div>
            ) : !locked ? (
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => cameraInputRef.current?.click()}
                className={`w-full p-3.5 rounded-2xl border border-dashed flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                  requirePhoto
                    ? 'bg-amber-50/60 border-amber-300 hover:border-amber-500 active:bg-amber-50'
                    : 'bg-zinc-50 border-zinc-300 hover:border-zinc-500 active:bg-zinc-100'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      requirePhoto ? 'bg-amber-500 text-white' : 'bg-zinc-900 text-white'
                    }`}
                  >
                    {photoBusy ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Camera className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-900 truncate">
                      {photoBusy
                        ? trPair(lang, 'Đang xử lý ảnh...', 'ກຳລັງປະມວນຜົນຮູບ...')
                        : mode === 'water_level'
                        ? trPair(lang, 'Chụp ảnh thước đo mức nước', 'ຖ່າຍຮູບລະດັບນ້ຳ')
                        : trPair(lang, 'Chụp ảnh mặt đồng hồ nước', 'ຖ່າຍຮູບໜ້າໂມງນ້ຳ')}
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                      {trPair(
                        lang,
                        `Mở camera chụp trực tiếp tại ${wellTitleVi(well)}`,
                        `ເປີດກ້ອງຖ່າຍໂດຍກົງຢູ່ ${wellTitleLo(well)}`
                      )}
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                    requirePhoto
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-zinc-200/80 text-zinc-600'
                  }`}
                >
                  {requirePhoto
                    ? trPair(lang, 'Bắt buộc', 'ບັງຄັບ')
                    : trPair(lang, 'Tùy chọn', 'ທາງເລືອກ')}
                </span>
              </button>
            ) : null}

            {currentWellState.meta?.by && (
              <div className="text-[11px] text-zinc-400 px-1">
                {trPair(lang, 'Đã ghi bởi', 'ບັນທຶກໂດຍ')}:{' '}
                <strong className="text-zinc-600 font-medium">
                  {shortAuthorName(currentWellState.meta.by, lang)}
                </strong>{' '}
                · {formatMetaTime(currentWellState.meta.at)}
              </div>
            )}

            {errorMsg && (
              <div className="flex items-center gap-1.5 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Locked Notice or Full-Width Thumb Confirm Buttons */}
          {locked ? (
            <div className="space-y-2">
              <div className="p-3 rounded-2xl bg-zinc-100 text-zinc-600 text-xs flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0 text-zinc-400" />
                <span>
                  {trPair(
                    lang,
                    'Giếng này đã lưu & khóa. Chỉ Quản lý/Admin mới được chỉnh sửa.',
                    'ບາດານນີ້ບັນທຶກແລ້ວ. ສະເພາະຜູ້ຈັດການ/ແອັດມິນຈຶ່ງແກ້ໄຂໄດ້.'
                  )}
                </span>
              </div>
              {nextPendingWell && (
                <button
                  type="button"
                  onClick={() => setWell(nextPendingWell)}
                  className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>
                    {trPair(lang, `Chuyển sang ${wellCode(nextPendingWell)}`, `ໄປຕໍ່ ${wellCode(nextPendingWell)}`)}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {nextPendingWell ? (
                <>
                  <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => handleCommit({ advanceNext: true })}
                    className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <span>
                          {requirePhoto && !canSubmitWithoutNewPhoto
                            ? trPair(lang, 'Chụp ảnh đồng hồ để lưu', 'ຖ່າຍຮູບກ່ອນບັນທຶກ')
                            : `${trPair(lang, 'Lưu', 'ບັນທຶກ')} ${wellCode(well)} & ${trPair(lang, 'sang', 'ໄປ')} ${wellCode(nextPendingWell)}`}
                        </span>
                        {(!requirePhoto || canSubmitWithoutNewPhoto) && <ArrowRight className="w-4 h-4" />}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => handleCommit({ advanceNext: false })}
                    className="w-full h-10 rounded-xl bg-zinc-100 active:bg-zinc-200 text-zinc-700 text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    {trPair(lang, `Chỉ lưu ${wellCode(well)} rồi đóng`, `ບັນທຶກ ${wellCode(well)} ແລ້ວປິດ`)}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => handleCommit({ advanceNext: false })}
                  className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>
                        {requirePhoto && !canSubmitWithoutNewPhoto
                          ? trPair(lang, 'Chụp ảnh đồng hồ để lưu', 'ຖ່າຍຮູບກ່ອນບັນທຶກ')
                          : `${trPair(lang, 'Lưu', 'ບັນທຶກ')} ${wellCode(well)}${
                              parsedVal !== null ? ` · ${formatWellNum(parsedVal)} ${unit}` : ''
                            }`}
                      </span>
                    </>
                  )}
                </button>
              )}
              {canDeleteCurrent && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDeleteCurrent}
                  className="w-full h-10 rounded-xl bg-rose-50 hover:bg-rose-100 active:bg-rose-100 border border-rose-200/80 text-rose-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-45"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {mode === 'opening'
                      ? trPair(lang, `Xóa mốc đầu kỳ ${wellCode(well)}`, `ລຶບຕົ້ນເດືອນ ${wellCode(well)}`)
                      : mode === 'water_level'
                      ? trPair(lang, `Xóa mức nước ${wellCode(well)}`, `ລຶບລະດັບນ້ຳ ${wellCode(well)}`)
                      : trPair(lang, `Xóa chỉ số ${wellCode(well)}`, `ລຶບເລກໂມງ ${wellCode(well)}`)}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

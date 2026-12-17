import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, X, Keyboard, Check, Camera, RefreshCw, AlertCircle, CheckCircle2 } from 'lucide-react';
import { trPair } from '../i18n';
import PinDatePicker from './PinDatePicker';
import {
  buildTempPresets,
  formatShortDate,
  offsetIsoDate,
  todayIso,
  setBatchDayTemp,
  QUICK_NOTE_PRESETS,
  getFieldAuthor,
} from '../utils/compostWorkflow';
import { compressAndWatermarkTempPhoto, phaseShortLabel } from '../utils/tempPhoto';

/**
 * Ergonomic Pin UI Bottom Sheet for 1-thumb mobile field entry.
 * Large 48px tap targets, zero iOS auto-zoom, safe-area inset support.
 */
export default function QuickEntrySheet({
  open,
  batch,
  action,
  latestTemp,
  lang,
  user = null,
  requirePhoto = true,
  onClose,
  onSaveBatch,
}) {
  const [tempVal, setTempVal] = useState(58);
  const [manualTemp, setManualTemp] = useState(false);
  const [manualInputStr, setManualInputStr] = useState('');

  const [photoFile, setPhotoFile] = useState(null);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoStampedTemp, setPhotoStampedTemp] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoErr, setPhotoErr] = useState('');
  const cameraInputRef = useRef(null);

  const [moldVal, setMoldVal] = useState(null);
  const [moldPhotoFile, setMoldPhotoFile] = useState(null);
  const [moldPhotoDataUrl, setMoldPhotoDataUrl] = useState('');
  const [moldPhotoStampedVal, setMoldPhotoStampedVal] = useState(null);
  const [moldPhotoBusy, setMoldPhotoBusy] = useState(false);
  const [moldPhotoErr, setMoldPhotoErr] = useState('');
  const moldCameraRef = useRef(null);

  const [customDate, setCustomDate] = useState('');
  const [completeNotes, setCompleteNotes] = useState('');

  const [tons, setTons] = useState(16);
  const [unit, setUnit] = useState('tấn');
  const [manualOut, setManualOut] = useState(false);
  const [outStr, setOutStr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !action || !batch) return;
    setSaving(false);
    setManualTemp(false);
    setManualOut(false);
    setPhotoFile(null);
    setPhotoDataUrl('');
    setPhotoStampedTemp(null);
    setPhotoBusy(false);
    setPhotoErr('');
    setMoldPhotoFile(null);
    setMoldPhotoDataUrl('');
    setMoldPhotoStampedVal(null);
    setMoldPhotoBusy(false);
    setMoldPhotoErr('');

    if (action.type === 'temp') {
      const start = latestTemp && Number.isFinite(Number(latestTemp)) ? Number(latestTemp) : 58;
      setTempVal(start);
      setManualInputStr(String(start));
    } else if (action.type === 'date' || action.type === 'turn2_combo') {
      setCustomDate('');
      setMoldVal(batch.white_mold ?? null);
    } else if (action.type === 'complete_batch') {
      setCustomDate('');
      setCompleteNotes(batch.notes || '');
    } else if (action.type === 'output') {
      setTons(16);
      setUnit('tấn');
      setOutStr('16 tấn');
    }
  }, [open, action, batch, latestTemp]);

  if (!open || !action || !batch) return null;

  async function handleCapturePhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setPhotoErr('');
    try {
      const currentTemp = manualTemp ? manualInputStr : tempVal;
      const dataUrl = await compressAndWatermarkTempPhoto(file, {
        batchCode: batch.batch_code,
        location: batch.location,
        dayLabel: phaseShortLabel(action.phaseIdx, action.dayNum, 'vi'),
        tempVal: currentTemp,
        authorName: user?.full_name || user?.username || '',
      });
      setPhotoFile(file);
      setPhotoDataUrl(dataUrl);
      setPhotoStampedTemp(String(currentTemp));
    } catch {
      setPhotoErr(
        trPair(
          lang,
          'Không thể đọc ảnh vừa chụp, vui lòng chụp lại!',
          'ບໍ່ສາມາດອ່ານຮູບທີ່ຖ່າຍໄດ້, ກະລຸນາຖ່າຍໃໝ່!'
        )
      );
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleCaptureMoldPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMoldPhotoBusy(true);
    setMoldPhotoErr('');
    try {
      const stampLabel =
        moldVal === 'yes' ? 'Có mốc trắng' : moldVal === 'no' ? 'Không có mốc' : 'Kiểm tra mốc trắng';
      const dataUrl = await compressAndWatermarkTempPhoto(file, {
        batchCode: batch.batch_code,
        location: batch.location,
        dayLabel: 'Mốc trắng',
        valueLabel: stampLabel,
        authorName: user?.full_name || user?.username || '',
      });
      setMoldPhotoFile(file);
      setMoldPhotoDataUrl(dataUrl);
      setMoldPhotoStampedVal(moldVal);
    } catch {
      setMoldPhotoErr(
        trPair(
          lang,
          'Không thể đọc ảnh vừa chụp, vui lòng chụp lại!',
          'ບໍ່ສາມາດອ່ານຮູບທີ່ຖ່າຍໄດ້, ກະລຸນາຖ່າຍໃໝ່!'
        )
      );
    } finally {
      setMoldPhotoBusy(false);
    }
  }

  async function commitTurn2(isoDate) {
    if (moldVal !== 'yes' && moldVal !== 'no') {
      setMoldPhotoErr(
        trPair(
          lang,
          'Vui lòng chọn kết quả kiểm tra mốc trắng (Có hoặc Không)!',
          'ກະລຸນາເລືອກຜົນກວດເຫັດຂາວ (ມີ ຫຼື ບໍ່ມີ)!'
        )
      );
      return;
    }
    const existingMoldMeta = getFieldAuthor(batch, 'white_mold');
    const hasExistingMoldPhoto = Boolean(existingMoldMeta?.photoId || existingMoldMeta?.localPhoto);
    if (requirePhoto && !moldPhotoDataUrl && !hasExistingMoldPhoto) {
      setMoldPhotoErr(
        trPair(
          lang,
          'Bắt buộc chụp ảnh minh chứng mốc trắng trước khi lưu!',
          'ຕ້ອງຖ່າຍຮູບຢືນຢັນເຫັດຂາວກ່ອນບັນທຶກ!'
        )
      );
      return;
    }
    setSaving(true);
    try {
      let finalMoldPhoto = moldPhotoDataUrl;
      if (moldPhotoFile && moldVal !== moldPhotoStampedVal) {
        try {
          finalMoldPhoto = await compressAndWatermarkTempPhoto(moldPhotoFile, {
            batchCode: batch.batch_code,
            location: batch.location,
            dayLabel: 'Mốc trắng',
            valueLabel: moldVal === 'yes' ? 'Có mốc trắng' : 'Không có mốc',
            authorName: user?.full_name || user?.username || '',
          });
        } catch {
          // keep already-compressed preview if re-stamp fails
        }
      }
      const patch = {
        white_mold: moldVal,
        turn2_date: isoDate,
        ...(finalMoldPhoto ? { temp_photos: { white_mold: finalMoldPhoto } } : {}),
      };
      await onSaveBatch({ ...batch, ...patch });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function commitPatch(patch) {
    setSaving(true);
    try {
      await onSaveBatch({ ...batch, ...patch });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function commitTemp(finalTemp) {
    const num = Number(String(finalTemp).replace(',', '.'));
    if (!Number.isFinite(num)) return;
    if (requirePhoto && !photoDataUrl) {
      setPhotoErr(
        trPair(
          lang,
          'Bắt buộc chụp ảnh bảng hiển thị nhiệt độ trước khi lưu!',
          'ຕ້ອງຖ່າຍຮູບໜ້າຈໍສະແດງອຸນຫະພູມກ່ອນບັນທຶກ!'
        )
      );
      return;
    }
    setSaving(true);
    try {
      let finalPhoto = photoDataUrl;
      // If user adjusted temperature after capturing photo, re-stamp watermark with final saved temp
      if (photoFile && String(num) !== String(photoStampedTemp)) {
        try {
          finalPhoto = await compressAndWatermarkTempPhoto(photoFile, {
            batchCode: batch.batch_code,
            location: batch.location,
            dayLabel: phaseShortLabel(action.phaseIdx, action.dayNum, 'vi'),
            tempVal: num,
            authorName: user?.full_name || user?.username || '',
          });
        } catch {
          // keep already-compressed preview if re-stamp fails
        }
      }

      const updated = setBatchDayTemp(batch, action.phaseIdx, action.dayNum, num);
      if (finalPhoto) {
        const key = `t${action.phaseIdx}_d${action.dayNum}`;
        updated.temp_photos = { [key]: finalPhoto };
      }
      await onSaveBatch(updated);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function stepTemp(delta) {
    const next = Math.min(85, Math.max(25, Math.round((tempVal + delta) * 10) / 10));
    setTempVal(next);
    setManualInputStr(String(next));
  }

  function toggleHalfTemp() {
    const base = Math.floor(tempVal);
    const hasHalf = Math.abs(tempVal - base - 0.5) < 0.05;
    const next = hasHalf ? base : base + 0.5;
    setTempVal(next);
    setManualInputStr(String(next));
  }

  const today = todayIso();
  const yesterday = offsetIsoDate(-1);
  const tempPresets = buildTempPresets(latestTemp);
  const hasHalf = Math.abs((tempVal % 1) - 0.5) < 0.05;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-zinc-950/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white rounded-t-[28px] sm:rounded-[24px] border border-zinc-200/90 shadow-2xl overflow-hidden animate-pin-sheet sm:animate-pin-in"
      >
        {/* Mobile Drag Indicator */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden">
          <div className="w-10 h-1 rounded-full bg-zinc-200" />
        </div>

        {/* Sheet Header */}
        <div className="px-5 pt-2.5 pb-3.5 border-b border-zinc-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-zinc-400 truncate">
              {batch.batch_code || 'Mẻ ủ'}
              {batch.location ? ` · ${batch.location.split('/')[0].trim()}` : ''}
              {latestTemp && action.type === 'temp'
                ? ` · ${trPair(lang, 'Trước đó', 'ກ່ອນໜ້ານີ້')} ${latestTemp}°C`
                : ''}
            </div>
            <h3 className="text-base font-semibold text-zinc-950 mt-0.5">
              {trPair(lang, action.labelVi, action.labelLo)}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sheet Body */}
        <div className="p-5 pb-safe space-y-4">
          {/* 1. TEMPERATURE ENTRY */}
          {action.type === 'temp' && (
            <div className="space-y-4">
              {manualTemp ? (
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      step="0.1"
                      inputMode="decimal"
                      autoFocus
                      value={manualInputStr}
                      onChange={(e) => {
                        setManualInputStr(e.target.value);
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) setTempVal(n);
                      }}
                      className="w-full h-14 px-4 pr-12 rounded-2xl pin-input text-2xl font-bold font-mono text-center"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-base font-medium text-zinc-400">
                      °C
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManualTemp(false)}
                    className="h-14 px-4 rounded-2xl bg-zinc-100 text-zinc-700 text-xs font-medium cursor-pointer"
                  >
                    +/-
                  </button>
                </div>
              ) : (
                /* Big 1-Thumb Stepper Display */
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stepTemp(-1)}
                    className="h-14 w-14 rounded-2xl bg-zinc-100 active:bg-zinc-200 text-zinc-900 flex items-center justify-center cursor-pointer shrink-0 transition"
                  >
                    <Minus className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setManualTemp(true)}
                    className="h-14 flex-1 rounded-2xl bg-zinc-50 border border-zinc-200/80 flex items-baseline justify-center gap-1 pt-3 cursor-pointer"
                  >
                    <span className="text-3xl font-bold tracking-tight text-zinc-950 font-mono">
                      {tempVal}
                    </span>
                    <span className="text-sm font-medium text-zinc-400">°C</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => stepTemp(1)}
                    className="h-14 w-14 rounded-2xl bg-zinc-100 active:bg-zinc-200 text-zinc-900 flex items-center justify-center cursor-pointer shrink-0 transition"
                  >
                    <Plus className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={toggleHalfTemp}
                    className={`h-14 px-3.5 rounded-2xl border text-sm font-mono font-semibold cursor-pointer shrink-0 transition ${
                      hasHalf
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-700 border-zinc-200 active:bg-zinc-100'
                    }`}
                  >
                    .5
                  </button>
                </div>
              )}

              {/* Big 44px Quick Temperature Presets */}
              <div className="grid grid-cols-4 gap-2">
                {tempPresets.map((t) => {
                  const selected = Number(tempVal) === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setTempVal(t);
                        setManualInputStr(String(t));
                        setManualTemp(false);
                      }}
                      className={`h-11 rounded-xl border text-sm font-mono font-semibold transition cursor-pointer ${
                        selected
                          ? 'bg-zinc-900 text-white border-zinc-900 shadow-2xs'
                          : 'bg-white text-zinc-800 border-zinc-200 active:bg-zinc-100'
                      }`}
                    >
                      {t}°
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setManualTemp((m) => !m)}
                  className={`h-11 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    manualTemp
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-zinc-50 text-zinc-600 border-zinc-200'
                  }`}
                >
                  <Keyboard className="w-4 h-4" />
                </button>
              </div>

              {/* Mandatory Rear-Camera Proof of Temperature Display */}
              <div className="space-y-2">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleCapturePhoto}
                  className="hidden"
                />

                {photoDataUrl ? (
                  <div className="p-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-3">
                    <img
                      src={photoDataUrl}
                      alt="Temp display proof"
                      className="w-16 h-12 rounded-xl object-cover border border-emerald-200 shrink-0 bg-zinc-900"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-emerald-900 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">
                          {trPair(lang, 'Đã chụp ảnh bảng nhiệt độ', 'ຖ່າຍຮູບໜ້າຈໍອຸນຫະພູມແລ້ວ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-emerald-700/80 mt-0.5 truncate">
                        {trPair(lang, 'Tự động đóng dấu ngày giờ & người nhập', 'ປະທັບວັນເວລາອັດຕະໂນມັດ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => cameraInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 active:bg-emerald-100"
                    >
                      <RefreshCw className="w-3 h-3" />
                      {trPair(lang, 'Chụp lại', 'ຖ່າຍໃໝ່')}
                    </button>
                  </div>
                ) : (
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
                        <Camera className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-900 truncate">
                          {photoBusy
                            ? trPair(lang, 'Đang xử lý ảnh...', 'ກຳລັງປະມວນຜົນຮູບ...')
                            : trPair(lang, 'Chụp ảnh bảng hiển thị nhiệt độ', 'ຖ່າຍຮູບໜ້າຈໍສະແດງອຸນຫະພູມ')}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {trPair(
                            lang,
                            'Mở camera chụp trực tiếp tại hố ủ',
                            'ເປີດກ້ອງຖ່າຍໂດຍກົງຢູ່ໜ້າກອງຝຸ່ນ'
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
                )}

                {photoErr && (
                  <div className="flex items-center gap-1.5 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{photoErr}</span>
                  </div>
                )}
              </div>

              {/* Full-Width Thumb Confirm Button */}
              <button
                type="button"
                disabled={saving || photoBusy || (requirePhoto && !photoDataUrl)}
                onClick={() => commitTemp(manualTemp ? manualInputStr : tempVal)}
                className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Check className="w-4 h-4" />
                <span>
                  {requirePhoto && !photoDataUrl
                    ? trPair(lang, 'Chụp ảnh bảng nhiệt độ để lưu', 'ຖ່າຍຮູບໜ້າຈໍກ່ອນບັນທຶກ')
                    : `${trPair(lang, 'Lưu nhiệt độ', 'ບັນທຶກອຸນຫະພູມ')} ${manualTemp ? manualInputStr : tempVal}°C`}
                </span>
              </button>
            </div>
          )}

          {/* 2. TURN 1 OR TURN 3 DATE */}
          {action.type === 'date' && (
            <div className="space-y-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => commitPatch({ [action.key]: today })}
                className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {trPair(lang, 'Xác nhận hôm nay', 'ຢືນຢັນມື້ນີ້')} ({formatShortDate(today)})
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => commitPatch({ [action.key]: yesterday })}
                className="w-full h-12 rounded-2xl bg-zinc-100 active:bg-zinc-200 text-zinc-900 text-sm font-medium cursor-pointer"
              >
                {trPair(lang, 'Hôm qua', 'ມື້ວານ')} ({formatShortDate(yesterday)})
              </button>

              <div className="pt-1">
                <div className="text-xs text-zinc-500 mb-1.5">
                  {trPair(lang, 'Hoặc chọn ngày khác:', 'ຫຼື ເລືອກວັນທີອື່ນ:')}
                </div>
                <PinDatePicker
                  value={customDate}
                  onChange={(iso) => {
                    if (iso) commitPatch({ [action.key]: iso });
                  }}
                  lang={lang}
                  allowClear={false}
                />
              </div>
            </div>
          )}

          {/* 3. TURN 2 + WHITE MOLD COMBO + MANDATORY WHITE MOLD PROOF PHOTO */}
          {action.type === 'turn2_combo' && (() => {
            const existingMoldMeta = getFieldAuthor(batch, 'white_mold');
            const hasExistingMoldPhoto = Boolean(existingMoldMeta?.photoId || existingMoldMeta?.localPhoto);
            const moldHasPhoto = Boolean(moldPhotoDataUrl || hasExistingMoldPhoto);
            const moldChoiceValid = moldVal === 'yes' || moldVal === 'no';
            const canSubmitTurn2 = !saving && !moldPhotoBusy && moldChoiceValid && (!requirePhoto || moldHasPhoto);

            return (
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-medium text-zinc-500 mb-2">
                    {trPair(
                      lang,
                      '1. Kiểm tra mốc trắng trước khi đảo lần 2',
                      '1. ກວດກາເຫັດຂາວກ່ອນຄົນເທື່ອທີ 2'
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMoldVal('yes');
                        setMoldPhotoErr('');
                      }}
                      className={`h-12 rounded-2xl border text-sm font-medium transition cursor-pointer ${
                        moldVal === 'yes'
                          ? 'bg-zinc-900 text-white border-zinc-900 shadow-2xs'
                          : 'bg-white text-zinc-800 border-zinc-200'
                      }`}
                    >
                      {trPair(lang, 'Có mốc (ມີ / Có)', 'ມີເຫັດຂາວ (ມີ)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoldVal('no');
                        setMoldPhotoErr('');
                      }}
                      className={`h-12 rounded-2xl border text-sm font-medium transition cursor-pointer ${
                        moldVal === 'no'
                          ? 'bg-zinc-900 text-white border-zinc-900 shadow-2xs'
                          : 'bg-white text-zinc-800 border-zinc-200'
                      }`}
                    >
                      {trPair(lang, 'Không (Để trống)', 'ບໍ່ມີ (ວ່າງ)')}
                    </button>
                  </div>
                </div>

                {/* Step 2: Mandatory Rear-Camera Proof of White Mold */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-zinc-500">
                    {trPair(
                      lang,
                      '2. Chụp ảnh minh chứng mốc trắng tại hố ủ',
                      '2. ຖ່າຍຮູບຢືນຢັນເຫັດຂາວຢູ່ອ່າງໝັກ'
                    )}
                  </div>
                  <input
                    ref={moldCameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleCaptureMoldPhoto}
                    className="hidden"
                  />
                  {moldPhotoDataUrl ? (
                    <div className="p-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-3">
                      <img
                        src={moldPhotoDataUrl}
                        alt="White mold proof"
                        className="w-16 h-12 rounded-xl object-cover border border-emerald-200 shrink-0 bg-zinc-900"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-emerald-900 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">
                            {trPair(lang, 'Đã chụp ảnh minh chứng mốc trắng', 'ຖ່າຍຮູບຢືນຢັນເຫັດຂາວແລ້ວ')}
                          </span>
                        </div>
                        <div className="text-[11px] text-emerald-700/80 mt-0.5 truncate">
                          {trPair(lang, 'Tự động đóng dấu ngày giờ & người chụp', 'ປະທັບວັນເວລາອັດຕະໂນມັດ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={moldPhotoBusy}
                        onClick={() => moldCameraRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 active:bg-emerald-100"
                      >
                        <RefreshCw className="w-3 h-3" />
                        {trPair(lang, 'Chụp lại', 'ຖ່າຍໃໝ່')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={moldPhotoBusy}
                      onClick={() => moldCameraRef.current?.click()}
                      className={`w-full p-3.5 rounded-2xl border border-dashed flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                        hasExistingMoldPhoto
                          ? 'bg-emerald-50/50 border-emerald-300 hover:border-emerald-500'
                          : 'bg-amber-50/60 border-amber-300 hover:border-amber-500 active:bg-amber-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            hasExistingMoldPhoto ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'
                          }`}
                        >
                          <Camera className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 truncate">
                            {moldPhotoBusy
                              ? trPair(lang, 'Đang xử lý ảnh...', 'ກຳລັງປະມວນຜົນຮູບ...')
                              : hasExistingMoldPhoto
                              ? trPair(lang, 'Đã có ảnh mốc trắng · Bấm chụp lại', 'ມີຮູບແລ້ວ · ກົດຖ່າຍໃໝ່')
                              : trPair(lang, 'Chụp ảnh minh chứng mốc trắng', 'ຖ່າຍຮູບຢືນຢັນເຫັດຂາວ')}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                            {trPair(
                              lang,
                              'Mở camera chụp trực tiếp bề mặt đống ủ',
                              'ເປີດກ້ອງຖ່າຍໂດຍກົງຢູ່ໜ້າກອງຝຸ່ນ'
                            )}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                          hasExistingMoldPhoto
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {hasExistingMoldPhoto
                          ? trPair(lang, 'Đã có', 'ມີແລ້ວ')
                          : trPair(lang, 'Bắt buộc', 'ບັງຄັບ')}
                      </span>
                    </button>
                  )}

                  {moldPhotoErr && (
                    <div className="flex items-center gap-1.5 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{moldPhotoErr}</span>
                    </div>
                  )}
                </div>

                {/* Step 3: Turn 2 Date */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-zinc-500">
                    {trPair(lang, '3. Chọn ngày đảo phân lần 2', '3. ເລືອກມື້ຄົນຝຸ່ນເທື່ອທີ 2')}
                  </div>
                  <button
                    type="button"
                    disabled={!canSubmitTurn2}
                    onClick={() => commitTurn2(today)}
                    className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {!moldChoiceValid
                      ? trPair(lang, 'Chọn kết quả mốc trắng trước', 'ເລືອກຜົນເຫັດຂາວກ່ອນ')
                      : !moldHasPhoto
                      ? trPair(lang, 'Chụp ảnh mốc trắng để lưu', 'ຖ່າຍຮູບເຫັດຂາວກ່ອນບັນທຶກ')
                      : `${trPair(lang, 'Đảo lần 2 hôm nay', 'ຄົນເທື່ອ 2 ມື້ນີ້')} (${formatShortDate(today)})`}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!canSubmitTurn2}
                      onClick={() => commitTurn2(yesterday)}
                      className="h-11 rounded-xl bg-zinc-100 active:bg-zinc-200 text-zinc-800 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {trPair(lang, 'Hôm qua', 'ມື້ວານ')} ({formatShortDate(yesterday).slice(0, 5)})
                    </button>
                    <PinDatePicker
                      value={customDate}
                      disabled={!canSubmitTurn2}
                      onChange={(iso) => iso && commitTurn2(iso)}
                      lang={lang}
                      placeholder={trPair(lang, 'Ngày khác', 'ວັນທີອື່ນ')}
                      allowClear={false}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 4. COMPLETE BATCH (Replaces Turn 3) */}
          {action.type === 'complete_batch' && (
            <div className="space-y-4">
              {batch.estimated_output && (
                <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between text-xs">
                  <span className="text-emerald-800 font-medium">
                    {trPair(lang, 'Khối lượng phân tươi đầu vào', 'ປະລິມານຝຸ່ນສົດເລີ່ມຕົ້ນ')}
                  </span>
                  <span className="font-mono font-bold text-emerald-950">{batch.estimated_output}</span>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-500">
                  {trPair(lang, 'Ghi chú hoàn thành (tùy chọn)', 'ໝາຍເຫດສຳເລັດ (ທາງເລືອກ)')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_NOTE_PRESETS.slice(0, 3).map((preset) => {
                    const txt = lang === 'lo' ? preset.lo : preset.vi;
                    return (
                      <button
                        key={preset.vi}
                        type="button"
                        onClick={() =>
                          setCompleteNotes((prev) => (prev ? `${prev} · ${txt}` : txt))
                        }
                        className="px-2.5 py-1 rounded-full bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-[11px] text-zinc-700 cursor-pointer"
                      >
                        + {txt}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={completeNotes}
                  onChange={(e) => setCompleteNotes(e.target.value)}
                  placeholder={trPair(lang, 'VD: Đạt chuẩn nhập kho...', 'ຕົວຢ່າງ: ຜ່ານມາດຕະຖານເຂົ້າສາງ...')}
                  className="w-full px-3.5 py-2.5 rounded-xl pin-input text-[16px] sm:text-sm"
                />
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    commitPatch({
                      turn3_date: today,
                      status: 'completed',
                      notes: completeNotes,
                    })
                  }
                  className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {trPair(lang, 'Hoàn thành hôm nay', 'ສຳເລັດມື້ນີ້')} ({formatShortDate(today)})
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      commitPatch({
                        turn3_date: yesterday,
                        status: 'completed',
                        notes: completeNotes,
                      })
                    }
                    className="h-11 rounded-xl bg-zinc-100 active:bg-zinc-200 text-zinc-800 text-xs font-medium cursor-pointer"
                  >
                    {trPair(lang, 'Hôm qua', 'ມື້ວານ')} ({formatShortDate(yesterday).slice(0, 5)})
                  </button>
                  <PinDatePicker
                    value={customDate}
                    onChange={(iso) =>
                      iso &&
                      commitPatch({
                        turn3_date: iso,
                        status: 'completed',
                        notes: completeNotes,
                      })
                    }
                    lang={lang}
                    placeholder={trPair(lang, 'Ngày khác', 'ວັນທີອື່ນ')}
                    allowClear={false}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 4. ESTIMATED OUTPUT ENTRY */}
          {action.type === 'output' && (
            <div className="space-y-4">
              {manualOut ? (
                <input
                  type="text"
                  autoFocus
                  value={outStr}
                  onChange={(e) => setOutStr(e.target.value)}
                  placeholder="VD: 18.5 tấn"
                  className="w-full h-12 px-4 rounded-2xl pin-input text-base font-medium"
                />
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(0.5, Math.round((tons - 0.5) * 10) / 10);
                        setTons(next);
                        setOutStr(`${next} ${unit}`);
                      }}
                      className="h-13 w-13 rounded-2xl bg-zinc-100 active:bg-zinc-200 flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-5 h-5" />
                    </button>
                    <div className="h-13 flex-1 rounded-2xl bg-zinc-50 border border-zinc-200/80 flex items-baseline justify-center gap-1.5 pt-2.5">
                      <span className="text-2xl font-bold font-mono text-zinc-950">{tons}</span>
                      <span className="text-sm text-zinc-500">{unit}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.round((tons + 0.5) * 10) / 10;
                        setTons(next);
                        setOutStr(`${next} ${unit}`);
                      }}
                      className="h-13 w-13 rounded-2xl bg-zinc-100 active:bg-zinc-200 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {[12, 14, 15, 16, 18, 20, 22].map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setTons(p);
                          setUnit('tấn');
                          setOutStr(`${p} tấn`);
                        }}
                        className={`h-11 rounded-xl border text-xs font-semibold font-mono cursor-pointer ${
                          tons === p && unit === 'tấn'
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-white text-zinc-700 border-zinc-200'
                        }`}
                      >
                        {p} tấn
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setManualOut(true)}
                      className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-600 flex items-center justify-center cursor-pointer"
                    >
                      <Keyboard className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => commitPatch({ estimated_output: outStr || `${tons} ${unit}` })}
                className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                <span>{trPair(lang, 'Lưu khối lượng', 'ບັນທຶກປະລິມານ')} ({outStr || `${tons} ${unit}`})</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

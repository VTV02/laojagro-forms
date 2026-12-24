import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Camera,
  Check,
  Lock,
  AlertTriangle,
  RotateCcw,
  Trash2,
  Loader2,
  Calendar,
  Gauge,
  Eye,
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
import PinSelect from '../../components/PinSelect';

function parseNum(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(String(raw).replace(',', '.').trim());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export default function WellDailyEntryModal({
  open,
  mode = 'day', // 'day' | 'opening'
  dayNum = 1,
  ledger,
  user,
  lang = 'both',
  onClose,
  onSaveDay,
  onSaveOpening,
  onDeleteDay,
  onDeleteOpening,
  onInspectPhoto,
}) {
  const canEditLocked = hasPermission(user, 'edit_locked');
  const canDelete = hasPermission(user, 'delete_record');
  const isWorker = !canEditLocked;
  const requirePhoto = true;

  const [activeMode, setActiveMode] = useState(mode);
  const [selectedDay, setSelectedDay] = useState(dayNum);
  const [meters, setMeters] = useState({});
  const [resets, setResets] = useState({});
  const [operatorName, setOperatorName] = useState('');
  const [notes, setNotes] = useState('');
  const [pendingPhotos, setPendingPhotos] = useState({}); // { "1": dataUrl }
  const photoFilesRef = useRef({}); // { "1": { file, stampedVal } }
  const [photoBusyWell, setPhotoBusyWell] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const dayRow = useMemo(() => {
    if (!ledger || activeMode !== 'day') return null;
    return ledger.days?.find((d) => d.day === Number(selectedDay)) || null;
  }, [ledger, activeMode, selectedDay]);

  useEffect(() => {
    if (!open) return;
    setActiveMode(mode);
    setSelectedDay(dayNum);
  }, [open, mode, dayNum]);

  useEffect(() => {
    if (!open || !ledger) return;
    setErrorMsg('');
    setPendingPhotos({});
    photoFilesRef.current = {};
    setPhotoBusyWell('');

    if (activeMode === 'opening') {
      const initMeters = {};
      for (const w of WELL_NUMBERS) {
        const k = String(w);
        const manual = ledger.manualOpeningMeters?.[k];
        const eff = ledger.openingMeters?.[k];
        const v = manual !== undefined && manual !== null ? manual : eff;
        initMeters[k] = v !== null && v !== undefined ? String(v) : '';
      }
      setMeters(initMeters);
      setResets({});
      setOperatorName('');
      setNotes('');
    } else {
      const target = ledger.days?.find((d) => d.day === Number(selectedDay));
      const initMeters = {};
      const initResets = {};
      for (const w of WELL_NUMBERS) {
        const k = String(w);
        const v = target?.meters?.[k];
        initMeters[k] = v !== null && v !== undefined ? String(v) : '';
        if (target?.resets?.[k]?.enabled) {
          initResets[k] = {
            enabled: true,
            old_final: target.resets[k].old_final != null ? String(target.resets[k].old_final) : '',
            reason: target.resets[k].reason || 'Thay đồng hồ mới',
          };
        }
      }
      setMeters(initMeters);
      setResets(initResets);
      setOperatorName(target?.operator_name || user?.full_name || user?.username || '');
      setNotes(target?.notes || '');
    }
  }, [open, activeMode, selectedDay, ledger, user?.full_name, user?.username]);

  const liveCalc = useMemo(() => {
    const perWell = {};
    let totalCons = 0;
    let hasAnyCons = false;
    let filledCount = 0;
    let hasDecreaseError = false;

    for (const w of WELL_NUMBERS) {
      const k = String(w);
      const val = parseNum(meters[k]);
      const prev = activeMode === 'day' ? (dayRow?.prevMeters?.[k] ?? null) : null;
      const rst = resets[k]?.enabled ? resets[k] : null;
      let cons = null;
      let status = 'empty'; // 'empty' | 'ok' | 'idle' | 'reset' | 'decrease' | 'no_opening'

      if (val !== null) {
        filledCount++;
        if (activeMode === 'opening') {
          status = 'ok';
        } else if (rst) {
          const oldFinal = parseNum(rst.old_final);
          if (oldFinal !== null && prev !== null && oldFinal >= prev) {
            cons = Math.round(((oldFinal - prev) + val) * 100) / 100;
          } else {
            cons = val;
          }
          status = 'reset';
          totalCons = Math.round((totalCons + cons) * 100) / 100;
          hasAnyCons = true;
        } else if (prev !== null) {
          const diff = Math.round((val - prev) * 100) / 100;
          if (diff < 0) {
            status = 'decrease';
            hasDecreaseError = true;
          } else {
            cons = diff;
            status = diff === 0 ? 'idle' : 'ok';
            totalCons = Math.round((totalCons + diff) * 100) / 100;
            hasAnyCons = true;
          }
        } else {
          status = 'no_opening';
        }
      }

      perWell[k] = { val, prev, cons, status };
    }

    return {
      perWell,
      totalCons: hasAnyCons ? totalCons : null,
      filledCount,
      hasDecreaseError,
    };
  }, [meters, resets, activeMode, dayRow]);

  if (!open || !ledger) return null;

  function isWellLocked(k) {
    if (canEditLocked) return false;
    if (activeMode === 'opening') {
      const manualVal = ledger.manualOpeningMeters?.[k];
      return manualVal !== undefined && manualVal !== null && manualVal !== '';
    }
    const savedVal = dayRow?.meters?.[k];
    return savedVal !== undefined && savedVal !== null;
  }

  async function handleCapturePhoto(w, file) {
    if (!file) return;
    const k = String(w);
    setPhotoBusyWell(k);
    setErrorMsg('');
    try {
      const currentVal = parseNum(meters[k]);
      const dateStr =
        activeMode === 'opening'
          ? `Đầu kỳ ${ledger.ym}`
          : formatShortDayDate(dayRow?.log_date || '');
      const dataUrl = await compressAndWatermarkTempPhoto(file, {
        batchCode: wellCode(w),
        location: wellTitleVi(w),
        dayLabel: dateStr,
        valueLabel: currentVal !== null ? `${formatWellNum(currentVal)} m³` : 'Đồng hồ nước',
        authorName: user?.full_name || user?.username || '',
      });
      setPendingPhotos((prev) => ({ ...prev, [k]: dataUrl }));
      photoFilesRef.current[k] = { file, stampedVal: currentVal };
    } catch (err) {
      setErrorMsg(err?.message || 'Không thể xử lý ảnh chụp');
    } finally {
      setPhotoBusyWell('');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');

    if (activeMode === 'day' && liveCalc.hasDecreaseError) {
      setErrorMsg(
        trPair(
          lang,
          'Có giếng có chỉ số nhỏ hơn kỳ trước! Kiểm tra lại số đã nhập hoặc bật "Đã thay đồng hồ mới".',
          'ມີບາດານທີ່ເລກໂມງນ້ອຍກວ່າມື້ກ່ອນ! ກວດສອບຄືນ ຫຼື ເປີດໂໝດປ່ຽນໂມງໃໝ່.'
        )
      );
      return;
    }

    // Re-stamp any photo if the user adjusted the meter reading AFTER taking the photo
    const finalPhotos = {};
    for (const w of WELL_NUMBERS) {
      const k = String(w);
      const val = parseNum(meters[k]);
      let dataUrl = pendingPhotos[k];
      const fileInfo = photoFilesRef.current[k];
      if (dataUrl && fileInfo?.file && String(fileInfo.stampedVal ?? '') !== String(val ?? '')) {
        try {
          const dateStr =
            activeMode === 'opening'
              ? `Đầu kỳ ${ledger.ym}`
              : formatShortDayDate(dayRow?.log_date || '');
          dataUrl = await compressAndWatermarkTempPhoto(fileInfo.file, {
            batchCode: wellCode(w),
            location: wellTitleVi(w),
            dayLabel: dateStr,
            valueLabel: val !== null ? `${formatWellNum(val)} m³` : 'Đồng hồ nước',
            authorName: user?.full_name || user?.username || '',
          });
        } catch {
          // keep original compressed photo
        }
      }
      if (dataUrl) {
        const prefix = activeMode === 'opening' ? 'opening' : 'meter';
        finalPhotos[`${prefix}_${k}`] = dataUrl;
      }
    }

    // Client-side mandatory photo validation (all modes & roles, matching compost_f1)
    if (requirePhoto) {
      const missing = [];
      for (const w of WELL_NUMBERS) {
        const k = String(w);
        if (isWellLocked(k)) continue;
        const nextVal = parseNum(meters[k]);
        if (nextVal === null) continue;
        if (activeMode === 'opening') {
          const prevManual = ledger.manualOpeningMeters?.[k] ?? null;
          const isCarry = ledger.openingSources?.[k] === 'carryover';
          if (isCarry && String(nextVal) === String(ledger.openingMeters?.[k] ?? '')) continue;
          if (String(prevManual ?? '') !== String(nextVal)) {
            const isAdminEditingExisting = canEditLocked && prevManual !== null;
            const hasPhoto = Boolean(
              isAdminEditingExisting ||
                finalPhotos[`opening_${k}`] ||
                ledger.monthMeta?.opening_meta?.[k]?.photoId ||
                (!isWorker && ledger.carryoverPhotoIds?.[k])
            );
            if (!hasPhoto) missing.push(wellCode(w));
          }
        } else {
          const prevSaved = dayRow?.meters?.[k] ?? null;
          if (String(prevSaved ?? '') !== String(nextVal)) {
            const hasPhoto = Boolean(finalPhotos[`meter_${k}`] || dayRow?.field_meta?.[k]?.photoId);
            if (!hasPhoto) missing.push(wellCode(w));
          }
        }
      }
      if (missing.length > 0) {
        setErrorMsg(
          trPair(
            lang,
            `Bắt buộc chụp ảnh mặt đồng hồ nước (${missing.join(', ')}) trước khi lưu!`,
            `ຕ້ອງຖ່າຍຮູບໜ້າໂມງນ້ຳ (${missing.join(', ')}) ກ່ອນບັນທຶກ!`
          )
        );
        return;
      }
    }

    setSaving(true);
    try {
      if (activeMode === 'opening') {
        const openingPayload = {};
        for (const w of WELL_NUMBERS) {
          const k = String(w);
          if (isWellLocked(k)) continue;
          const val = parseNum(meters[k]);
          const prevManual = ledger.manualOpeningMeters?.[k] ?? null;
          const isCarry = ledger.openingSources?.[k] === 'carryover';
          // Only send changed manual fields (don't overwrite carryover unless user changed it or explicitly entered)
          if (isCarry && String(val ?? '') === String(ledger.openingMeters?.[k] ?? '') && !finalPhotos[`opening_${k}`]) {
            continue;
          }
          if (String(val ?? '') !== String(prevManual ?? '') || finalPhotos[`opening_${k}`]) {
            openingPayload[k] = val;
          }
        }
        await onSaveOpening(ledger.ym, {
          opening_meters: openingPayload,
          photos: finalPhotos,
        });
      } else {
        const metersPayload = {};
        const resetsPayload = {};
        for (const w of WELL_NUMBERS) {
          const k = String(w);
          if (isWellLocked(k)) continue;
          metersPayload[k] = parseNum(meters[k]);
          if (resets[k]?.enabled) {
            resetsPayload[k] = {
              enabled: true,
              old_final: parseNum(resets[k].old_final),
              reason: resets[k].reason || 'Thay đồng hồ mới',
            };
          } else {
            resetsPayload[k] = null;
          }
        }
        await onSaveDay(dayRow.log_date, {
          meters: metersPayload,
          resets: resetsPayload,
          operator_name: operatorName,
          notes,
          photos: finalPhotos,
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi khi lưu dữ liệu');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!dayRow?.exists || !onDeleteDay) return;
    const ok = window.confirm(
      trPair(
        lang,
        `Xóa toàn bộ chỉ số ngày ${formatShortDayDate(dayRow.log_date)}?`,
        `ລຶບຂໍ້ມູນວັນທີ ${formatShortDayDate(dayRow.log_date)} ທັງໝົດບໍ່?`
      )
    );
    if (!ok) return;
    setSaving(true);
    try {
      await onDeleteDay(dayRow.log_date);
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || 'Không thể xóa');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteOpeningAll() {
    if (!onDeleteOpening) return;
    const ok = window.confirm(
      trPair(
        lang,
        `Xóa toàn bộ chỉ số đầu kỳ thủ công tháng ${String(ledger.month).padStart(2, '0')}/${ledger.year}? (Nếu tháng trước có dữ liệu, hệ thống sẽ tự lấy lại mốc tháng trước.)`,
        `ລຶບເລກໂມງຕົ້ນເດືອນ ${String(ledger.month).padStart(2, '0')}/${ledger.year} ທັງໝົດບໍ່?`
      )
    );
    if (!ok) return;
    setSaving(true);
    try {
      await onDeleteOpening(ledger.ym);
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || 'Không thể xóa chỉ số đầu kỳ');
    } finally {
      setSaving(false);
    }
  }

  const hasAnyManualOpening = WELL_NUMBERS.some(
    (w) => ledger.manualOpeningMeters?.[String(w)] !== undefined && ledger.manualOpeningMeters?.[String(w)] !== null
  );

  const daysList = Array.from({ length: ledger.daysInMonth }, (_, i) => i + 1);

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl bg-white rounded-t-[26px] sm:rounded-[26px] border border-zinc-200/90 shadow-2xl flex flex-col max-h-[93vh] overflow-hidden animate-pin-sheet sm:animate-pin-in"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-zinc-100 shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                <Gauge className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span>
                  {activeMode === 'opening'
                    ? trPair(lang, 'Chỉ số đồng hồ đầu kỳ (Hàng 6)', 'ເລກໂມງຕົ້ນເດືອນ (ແຖວ 6)')
                    : trPair(lang, 'Ghi chỉ số 9h sáng hàng ngày', 'ຈົດເລກໂມງນ້ຳ 9 ໂມງເຊົ້າ')}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-semibold text-zinc-950 tracking-tight mt-0.5">
                {activeMode === 'opening'
                  ? `${trPair(lang, 'Mốc đầu kỳ', 'ຕົ້ນເດືອນ')} · ${String(ledger.month).padStart(2, '0')}/${ledger.year}`
                  : `${trPair(lang, 'Ngày', 'ວັນທີ')} ${formatShortDayDate(dayRow?.log_date)}`}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mode & Day Picker */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center bg-zinc-100 p-0.5 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setActiveMode('day')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  activeMode === 'day'
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {trPair(lang, 'Ghi theo ngày', 'ບັນທຶກປະຈຳວັນ')}
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('opening')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  activeMode === 'opening'
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {trPair(lang, 'Đầu kỳ (Hàng 6)', 'ຕົ້ນເດືອນ (ແຖວ 6)')}
              </button>
            </div>

            {activeMode === 'day' && (
              <PinSelect
                value={selectedDay}
                onChange={(val) => setSelectedDay(Number(val))}
                minMenuWidth={172}
                buttonClassName="px-3 py-1.5 text-xs font-mono font-medium"
                options={daysList.map((d) => {
                  const row = ledger.days?.find((x) => x.day === d);
                  const badge = row?.filledCount ? ` (${row.filledCount}/9)` : '';
                  return {
                    value: d,
                    label: `${String(d).padStart(2, '0')}/${String(ledger.month).padStart(2, '0')}/${ledger.year}${badge}`,
                  };
                })}
              />
            )}

            <span className="ml-auto text-xs font-mono text-zinc-500">
              {liveCalc.filledCount}/9 {trPair(lang, 'giếng', 'ບາດານ')}
            </span>
          </div>
        </div>

        {/* Scrollable 9-well list */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 bg-zinc-50/60">
          {activeMode === 'opening' && (
            <div className="p-3 rounded-2xl bg-zinc-100/80 border border-zinc-200/80 text-xs text-zinc-600">
              {trPair(
                lang,
                'Hàng 6 lưu chỉ số đồng hồ cuối tháng trước làm mốc trừ ra lượng nước tiêu thụ cho Ngày 01. Nếu tháng trước đã có dữ liệu, hệ thống tự động kéo sang.',
                'ແຖວ 6 ບັນທຶກເລກໂມງທ້າຍເດືອນກ່ອນເພື່ອຄິດໄລ່ປະລິມານນ້ຳວັນທີ 1. ຖ້າເດືອນກ່ອນມີຂໍ້ມູນ ລະບົບຈະດຶງມາອັດຕະໂນມັດ.'
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-2.5">
            {WELL_NUMBERS.map((w) => {
              const k = String(w);
              const locked = isWellLocked(k);
              const info = liveCalc.perWell[k];
              const metaObj =
                activeMode === 'opening'
                  ? ledger.monthMeta?.opening_meta?.[k]
                  : dayRow?.field_meta?.[k];
              const existingPhotoId =
                metaObj?.photoId ||
                (activeMode === 'opening' && !isWorker ? ledger.carryoverPhotoIds?.[k] || null : null);
              const previewPhoto = pendingPhotos[k] || null;
              const hasAnyPhoto = Boolean(previewPhoto || existingPhotoId);
              const isResetOn = Boolean(resets[k]?.enabled);
              const isCarryover = activeMode === 'opening' && ledger.openingSources?.[k] === 'carryover';
              const needsPhotoNow =
                requirePhoto &&
                !locked &&
                info.val !== null &&
                !(activeMode === 'opening' && isCarryover && String(info.val) === String(ledger.openingMeters?.[k] ?? '')) &&
                !hasAnyPhoto;

              return (
                <div
                  key={w}
                  className={`rounded-2xl border p-3.5 bg-white transition ${
                    info.status === 'decrease'
                      ? 'border-rose-300 bg-rose-50/30'
                      : needsPhotoNow
                      ? 'border-amber-300'
                      : info.val !== null
                      ? 'border-zinc-200/90'
                      : 'border-zinc-200/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs text-zinc-400 shrink-0">
                        {wellCode(w)}
                      </span>
                      <span className="text-xs font-semibold text-zinc-900 truncate">
                        {trPair(lang, wellTitleVi(w), wellTitleLo(w))}
                      </span>
                      {locked && <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />}
                    </div>

                    {/* Live consumption or carryover pill */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {activeMode === 'opening' && isCarryover && (
                        <span className="text-[11px] text-zinc-500 font-medium">
                          {trPair(lang, 'Kéo từ tháng trước', 'ດຶງຈາກເດືອນກ່ອນ')}
                        </span>
                      )}
                      {activeMode === 'day' && info.cons !== null && (
                        <span className="font-mono text-xs font-semibold text-zinc-900 tabular-nums">
                          +{formatWellNum(info.cons)} m³
                        </span>
                      )}
                      {activeMode === 'day' && info.status === 'no_opening' && (
                        <span className="text-[11px] text-amber-700 font-medium">
                          {trPair(lang, 'Chưa có đầu kỳ', 'ຍັງບໍ່ມີຕົ້ນເດືອນ')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Input row + Quick 0m3 + Camera button */}
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={locked}
                        value={meters[k] ?? ''}
                        onChange={(e) =>
                          setMeters((prev) => ({
                            ...prev,
                            [k]: e.target.value.replace(/[^0-9.,]/g, ''),
                          }))
                        }
                        placeholder={
                          activeMode === 'day' && info.prev !== null
                            ? `${trPair(lang, 'Trước', 'ກ່ອນ')}: ${formatWellNum(info.prev)}`
                            : trPair(lang, 'Nhập chỉ số đồng hồ (m³)', 'ປ້ອນເລກໂມງ (m³)')
                        }
                        className={`w-full px-3 py-2.5 pr-10 rounded-xl pin-input font-mono font-semibold text-sm ${
                          locked ? 'bg-zinc-100 text-zinc-500 cursor-not-allowed' : ''
                        }`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-zinc-400 pointer-events-none">
                        m³
                      </span>
                    </div>

                    {/* 1-tap Idle button (= previous reading, 0 m³) */}
                    {activeMode === 'day' && !locked && info.prev !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          setMeters((prev) => ({ ...prev, [k]: String(info.prev) }))
                        }
                        title={trPair(lang, 'Giếng không chạy (= chỉ số trước, 0 m³)', 'ບໍ່ໄດ້ແລ່ນ (= ເລກກ່ອນ)')}
                        className="px-2.5 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition"
                      >
                        = 0 m³
                      </button>
                    )}

                    {/* Quick clear button for Manager/Admin */}
                    {canEditLocked && !locked && (meters[k] ?? '') !== '' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMeters((prev) => ({ ...prev, [k]: '' }));
                          setPendingPhotos((prev) => {
                            if (!prev[k]) return prev;
                            const next = { ...prev };
                            delete next[k];
                            return next;
                          });
                        }}
                        title={trPair(lang, 'Xóa chỉ số giếng này', 'ລຶບເລກໂມງບາດານນີ້')}
                        className="p-2.5 rounded-xl bg-white border border-zinc-200 hover:border-rose-300 hover:bg-rose-50 text-zinc-400 hover:text-rose-600 cursor-pointer shrink-0 transition"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}

                    {/* Rear Camera Proof Photo Button */}
                    {!locked && (
                      <label
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-medium cursor-pointer shrink-0 transition ${
                          hasAnyPhoto
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                            : needsPhotoNow
                            ? 'bg-amber-50 border-amber-400 text-amber-900 hover:bg-amber-100'
                            : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400'
                        }`}
                      >
                        {photoBusyWell === k ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : hasAnyPhoto ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Camera className="w-4 h-4" />
                        )}
                        <span className="hidden sm:inline">
                          {hasAnyPhoto
                            ? trPair(lang, 'Đổi ảnh', 'ປ່ຽນຮູບ')
                            : trPair(lang, 'Chụp ảnh', 'ຖ່າຍຮູບ')}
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

                    {/* View existing/captured photo button */}
                    {hasAnyPhoto && (
                      <button
                        type="button"
                        onClick={() =>
                          onInspectPhoto?.({
                            key: `${activeMode}_${k}`,
                            kind: activeMode === 'opening' ? 'opening' : 'meter',
                            well: w,
                            logDate: dayRow?.log_date || '',
                            meterVal: info.val,
                            consumptionVal: info.cons,
                            photoId: existingPhotoId,
                            localDataUrl: previewPhoto,
                            by: metaObj?.by || user?.full_name || '',
                            username: metaObj?.username || user?.username || '',
                            at: metaObj?.at || new Date().toISOString(),
                          })
                        }
                        className="w-10 h-10 rounded-xl overflow-hidden border border-emerald-300 bg-zinc-900 shrink-0 relative group cursor-pointer"
                        title={trPair(lang, 'Xem ảnh đối chiếu', 'ເບິ່ງຮູບຢືນຢັນ')}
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

                  {/* Helper subtitle: previous reading + author meta + reset toggle */}
                  <div className="mt-2 flex items-center justify-between gap-2 flex-wrap text-[11px] text-zinc-500">
                    <div className="flex items-center gap-2 flex-wrap">
                      {activeMode === 'day' && (
                        <span>
                          {trPair(lang, 'Kỳ trước', 'ກ່ອນໜ້າ')}:{' '}
                          <strong className="font-mono text-zinc-700">
                            {info.prev !== null ? `${formatWellNum(info.prev)} m³` : '—'}
                          </strong>
                        </span>
                      )}
                      {metaObj?.by && (
                        <span className="text-zinc-400">
                          · {shortAuthorName(metaObj.by, lang)} {formatMetaTime(metaObj.at)}
                        </span>
                      )}
                    </div>

                    {activeMode === 'day' && !locked && (info.status === 'decrease' || isResetOn) && (
                      <button
                        type="button"
                        onClick={() =>
                          setResets((prev) => ({
                            ...prev,
                            [k]: prev[k]?.enabled
                              ? null
                              : { enabled: true, old_final: '', reason: 'Thay đồng hồ mới' },
                          }))
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                          isResetOn
                            ? 'bg-sky-100 text-sky-900 border border-sky-300'
                            : 'bg-rose-100 text-rose-800 border border-rose-300 hover:bg-rose-200'
                        }`}
                      >
                        <RotateCcw className="w-3 h-3" />
                        {isResetOn
                          ? trPair(lang, 'Đã bật: Thay đồng hồ mới', 'ເປີດ: ປ່ຽນໂມງໃໝ່')
                          : trPair(lang, 'Bật chế độ thay đồng hồ mới?', 'ປ່ຽນໂມງໃໝ່ບໍ່?')}
                      </button>
                    )}
                  </div>

                  {/* Decrease Warning Box */}
                  {activeMode === 'day' && info.status === 'decrease' && !isResetOn && (
                    <div className="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-800 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span>
                        {trPair(
                          lang,
                          `Số mới (${formatWellNum(info.val)}) nhỏ hơn kỳ trước (${formatWellNum(info.prev)}). Kiểm tra lại hoặc bấm "Thay đồng hồ mới".`,
                          `ເລກໃໝ່ (${formatWellNum(info.val)}) ນ້ອຍກວ່າກ່ອນ (${formatWellNum(info.prev)}).`
                        )}
                      </span>
                    </div>
                  )}

                  {/* Meter Replacement Details */}
                  {activeMode === 'day' && isResetOn && !locked && (
                    <div className="mt-2.5 p-2.5 rounded-xl bg-sky-50/70 border border-sky-200 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-medium text-sky-900 mb-1">
                          {trPair(lang, 'Chỉ số cuối đồng hồ cũ (tùy chọn)', 'ເລກສຸດທ້າຍໂມງເກົ່າ')}
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={resets[k]?.old_final ?? ''}
                          onChange={(e) =>
                            setResets((prev) => ({
                              ...prev,
                              [k]: {
                                ...prev[k],
                                old_final: e.target.value.replace(/[^0-9.,]/g, ''),
                              },
                            }))
                          }
                          placeholder={info.prev != null ? `>= ${formatWellNum(info.prev)}` : 'VD: 99990'}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-sky-200 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-medium text-sky-900 mb-1">
                          {trPair(lang, 'Lý do', 'ເຫດຜົນ')}
                        </label>
                        <input
                          type="text"
                          value={resets[k]?.reason ?? ''}
                          onChange={(e) =>
                            setResets((prev) => ({
                              ...prev,
                              [k]: { ...prev[k], reason: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-sky-200 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Operator Name & Notes for Daily Entry */}
          {activeMode === 'day' && (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">
                  {trPair(lang, 'Nhân viên thực hiện (Cột V)', 'ພ/ງທີ່ປະຕິບັດ')}
                </label>
                <input
                  type="text"
                  disabled={isWorker}
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl pin-input text-xs ${
                    isWorker ? 'bg-zinc-100 text-zinc-500' : ''
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">
                  {trPair(lang, 'Ghi chú vận hành (tùy chọn)', 'ໝາຍເຫດ (ທາງເລືອກ)')}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={trPair(lang, 'VD: Giếng 4 bảo trì bơm...', 'ຕົວຢ່າງ: ບາດານ 4 ສ້ອມແປງ...')}
                  className="w-full px-3 py-2 rounded-xl pin-input text-xs"
                />
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-5 py-3.5 pb-safe bg-white border-t border-zinc-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {activeMode === 'day' && canDelete && dayRow?.exists && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="p-2.5 rounded-xl text-rose-600 hover:bg-rose-50 border border-rose-200/80 cursor-pointer shrink-0"
                title={trPair(lang, 'Xóa dữ liệu ngày này', 'ລຶບຂໍ້ມູນມື້ນີ້')}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            {activeMode === 'opening' && canDelete && hasAnyManualOpening && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDeleteOpeningAll}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 border border-rose-200/80 text-xs font-medium cursor-pointer shrink-0 transition"
                title={trPair(lang, 'Xóa toàn bộ chỉ số đầu kỳ tháng này', 'ລຶບເລກໂມງຕົ້ນເດືອນທັງໝົດ')}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{trPair(lang, 'Xóa đầu kỳ', 'ລຶບຕົ້ນເດືອນ')}</span>
              </button>
            )}
            {activeMode === 'day' && (
              <div className="min-w-0">
                <div className="text-[10.5px] text-zinc-500">
                  {trPair(lang, 'Tổng tiêu thụ ngày', 'ລວມມື້ນີ້')}
                </div>
                <div className="text-sm font-mono font-bold text-zinc-950">
                  {liveCalc.totalCons !== null ? `${formatWellNum(liveCalc.totalCons)} m³` : '—'}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-medium cursor-pointer"
            >
              {trPair(lang, 'Đóng', 'ປິດ')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="pin-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {trPair(lang, 'Lưu ghi nhận', 'ບັນທຶກ')}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}

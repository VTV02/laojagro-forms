import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, X, Keyboard, Check } from 'lucide-react';
import { trPair } from '../i18n';
import PinDatePicker from './PinDatePicker';
import {
  buildTempPresets,
  formatShortDate,
  offsetIsoDate,
  todayIso,
  setBatchDayTemp,
} from '../utils/compostWorkflow';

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
  onClose,
  onSaveBatch,
}) {
  const [tempVal, setTempVal] = useState(58);
  const [manualTemp, setManualTemp] = useState(false);
  const [manualInputStr, setManualInputStr] = useState('');

  const [moldVal, setMoldVal] = useState(null);
  const [customDate, setCustomDate] = useState('');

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

    if (action.type === 'temp') {
      const start = latestTemp && Number.isFinite(Number(latestTemp)) ? Number(latestTemp) : 58;
      setTempVal(start);
      setManualInputStr(String(start));
    } else if (action.type === 'date' || action.type === 'turn2_combo') {
      setCustomDate('');
      setMoldVal(batch.white_mold ?? null);
    } else if (action.type === 'output') {
      setTons(16);
      setUnit('tấn');
      setOutStr('16 tấn');
    }
  }, [open, action, batch, latestTemp]);

  if (!open || !action || !batch) return null;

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
    setSaving(true);
    try {
      const updated = setBatchDayTemp(batch, action.phaseIdx, action.dayNum, num);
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

              {/* Full-Width Thumb Confirm Button */}
              <button
                type="button"
                disabled={saving}
                onClick={() => commitTemp(manualTemp ? manualInputStr : tempVal)}
                className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                <span>
                  {trPair(lang, 'Lưu nhiệt độ', 'ບັນທຶກອຸນຫະພູມ')} {manualTemp ? manualInputStr : tempVal}°C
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

          {/* 3. TURN 2 + WHITE MOLD COMBO */}
          {action.type === 'turn2_combo' && (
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
                    onClick={() => setMoldVal('yes')}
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
                    onClick={() => setMoldVal('no')}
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

              <div className="space-y-2">
                <div className="text-xs font-medium text-zinc-500">
                  {trPair(lang, '2. Chọn ngày đảo phân lần 2', '2. ເລືອກມື້ຄົນຝຸ່ນເທື່ອທີ 2')}
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => commitPatch({ white_mold: moldVal, turn2_date: today })}
                  className="pin-btn-primary w-full h-12 rounded-2xl text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {trPair(lang, 'Đảo hôm nay', 'ຄົນມື້ນີ້')} ({formatShortDate(today)})
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => commitPatch({ white_mold: moldVal, turn2_date: yesterday })}
                    className="h-11 rounded-xl bg-zinc-100 active:bg-zinc-200 text-zinc-800 text-xs font-medium cursor-pointer"
                  >
                    {trPair(lang, 'Hôm qua', 'ມື້ວານ')} ({formatShortDate(yesterday).slice(0, 5)})
                  </button>
                  <PinDatePicker
                    value={customDate}
                    onChange={(iso) =>
                      iso && commitPatch({ white_mold: moldVal, turn2_date: iso })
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
                <span>{trPair(lang, 'Lưu sản lượng', 'ບັນທຶກປະລິມານ')} ({outStr || `${tons} ${unit}`})</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Thermometer, Calendar, CheckCircle2, Trash2, Lock, Plus, User } from 'lucide-react';
import { tr, trPair } from '../i18n';
import PinDatePicker from './PinDatePicker';
import {
  analyzeBatch,
  getPhaseTemps,
  isFilled,
  todayIso,
  offsetIsoDate,
  suggestNextBatchCode,
  STANDARD_BAYS,
  QUICK_NOTE_PRESETS,
  buildTempPresets,
  isFieldLockedForUser,
  getFieldAuthor,
  shortAuthorName,
  formatMetaTime,
} from '../utils/compostWorkflow';

const EMPTY_BATCH = (nextCode = 'MẺ-01') => ({
  batch_code: nextCode,
  location: '',
  start_date: todayIso(),
  t0_temps: [],
  turn1_date: '',
  t1_temps: [],
  white_mold: null,
  turn2_date: '',
  t2_temps: [],
  turn3_date: '',
  estimated_output: '',
  notes: '',
});

export default function BatchEditorModal({
  open,
  batch,
  allBatches = [],
  initialTab = null,
  lang,
  canDelete,
  canEditLocked = false,
  onClose,
  onSave,
  onDelete,
}) {
  const [form, setForm] = useState(() => EMPTY_BATCH());
  const [phaseCounts, setPhaseCounts] = useState([6, 6, 5]);
  const [activeTab, setActiveTab] = useState(0);
  const [focusedTemp, setFocusedTemp] = useState({ phase: 0, day: 1 });
  const [saving, setSaving] = useState(false);

  const isLocked = (fieldKey) => isFieldLockedForUser(batch, fieldKey, canEditLocked);

  function firstUnlockedDay(phaseIdx, count, sourceBatch) {
    for (let d = 1; d <= count; d++) {
      if (!isFieldLockedForUser(sourceBatch, `t${phaseIdx}_d${d}`, canEditLocked)) return d;
    }
    return null;
  }

  function isPhaseCompletelyLocked(phaseIdx) {
    if (canEditLocked || !batch?.id) return false;
    if (phaseIdx === 0 && isFilled(batch.turn1_date)) return true;
    if (phaseIdx === 1 && isFilled(batch.turn2_date)) return true;
    if (phaseIdx === 2 && isFilled(batch.turn3_date)) return true;
    return false;
  }

  useEffect(() => {
    if (!open) return;
    if (batch) {
      const t0 = getPhaseTemps(batch, 0);
      const t1 = getPhaseTemps(batch, 1);
      const t2 = getPhaseTemps(batch, 2);
      const counts = [Math.max(6, t0.length), Math.max(6, t1.length), Math.max(5, t2.length)];
      setPhaseCounts(counts);

      setForm({
        ...EMPTY_BATCH(),
        ...batch,
        t0_temps: t0.map((v) => (v === null ? '' : v)),
        t1_temps: t1.map((v) => (v === null ? '' : v)),
        t2_temps: t2.map((v) => (v === null ? '' : v)),
        turn1_date: batch.turn1_date || '',
        turn2_date: batch.turn2_date || '',
        turn3_date: batch.turn3_date || '',
        estimated_output: batch.estimated_output || '',
        notes: batch.notes || '',
      });

      const analysis = analyzeBatch(batch);
      const tabToOpen = initialTab !== null ? initialTab : analysis.stageIndex;
      setActiveTab(tabToOpen);
      if (tabToOpen <= 2) {
        const d = firstUnlockedDay(tabToOpen, counts[tabToOpen], batch) || 1;
        setFocusedTemp({ phase: tabToOpen, day: d });
      }
    } else {
      const nextCode = suggestNextBatchCode(allBatches);
      const occupied = new Set(
        allBatches
          .filter((b) => b.status === 'active' && b.location)
          .map((b) => b.location.split('/')[0].trim())
      );
      const firstFreeBay = STANDARD_BAYS.find((bay) => !occupied.has(bay)) || '';
      setPhaseCounts([6, 6, 5]);
      setForm({ ...EMPTY_BATCH(nextCode), location: firstFreeBay });
      setActiveTab(0);
      setFocusedTemp({ phase: 0, day: 1 });
    }
  }, [open, batch, initialTab]);

  if (!open) return null;

  const isEditing = Boolean(batch?.id);
  const analysis = analyzeBatch(form);
  const nextField = analysis.nextField;

  function updateField(key, val) {
    if (isLocked(key)) return;
    setForm((prev) => ({ ...prev, [key]: val }));
  }

  function updateTemp(phaseIdx, dayNum, val) {
    if (isLocked(`t${phaseIdx}_d${dayNum}`)) return;
    setForm((prev) => {
      const arrKey = `t${phaseIdx}_temps`;
      const arr = [...(prev[arrKey] || [])];
      while (arr.length < dayNum) arr.push('');
      arr[dayNum - 1] = val;
      return { ...prev, [arrKey]: arr };
    });
    if (dayNum > phaseCounts[phaseIdx]) {
      setPhaseCounts((prev) => prev.map((c, idx) => (idx === phaseIdx ? dayNum : c)));
    }
  }

  function addExtraDay(phaseIdx) {
    if (isPhaseCompletelyLocked(phaseIdx)) return;
    const nextDay = phaseCounts[phaseIdx] + 1;
    setPhaseCounts((prev) => prev.map((c, idx) => (idx === phaseIdx ? nextDay : c)));
    setFocusedTemp({ phase: phaseIdx, day: nextDay });
  }

  function applyQuickTemp(phaseIdx, tempVal) {
    let targetDay = focusedTemp.phase === phaseIdx ? focusedTemp.day : null;
    if (!targetDay || isLocked(`t${phaseIdx}_d${targetDay}`)) {
      targetDay = firstUnlockedDay(phaseIdx, phaseCounts[phaseIdx], batch);
    }
    if (!targetDay) {
      if (isPhaseCompletelyLocked(phaseIdx)) return;
      targetDay = phaseCounts[phaseIdx] + 1;
      setPhaseCounts((prev) => prev.map((c, idx) => (idx === phaseIdx ? targetDay : c)));
    }
    updateTemp(phaseIdx, targetDay, tempVal);
    // Advance to next unlocked day (or keep ready)
    const maxC = Math.max(phaseCounts[phaseIdx], targetDay);
    for (let d = targetDay + 1; d <= maxC; d++) {
      if (!isLocked(`t${phaseIdx}_d${d}`)) {
        setFocusedTemp({ phase: phaseIdx, day: d });
        return;
      }
    }
    setFocusedTemp({ phase: phaseIdx, day: targetDay + 1 });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanArr = (arr) => {
        const mapped = (arr || []).map((v) =>
          isFilled(v) ? Number(String(v).replace(',', '.')) : null
        );
        while (mapped.length > 0 && mapped[mapped.length - 1] === null) mapped.pop();
        return mapped;
      };
      const payload = {
        ...form,
        t0_temps: cleanArr(form.t0_temps),
        t1_temps: cleanArr(form.t1_temps),
        t2_temps: cleanArr(form.t2_temps),
      };
      // Remove stale individual tX_dN fields so arrays are the single source of truth
      for (const k of Object.keys(payload)) {
        if (/^t[012]_d\d+$/.test(k)) delete payload[k];
      }
      await onSave(payload);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteClick() {
    if (!batch?.id) return;
    if (window.confirm(trPair(lang, 'Bạn có chắc chắn muốn xóa mẻ ủ này không?', 'ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບກອງຝຸ່ນນີ້?'))) {
      await onDelete(batch.id);
      onClose();
    }
  }

  const tabs = [
    { idx: 0, vi: '1. Ủ đầu', lo: '1. ໝັກທຳອິດ' },
    { idx: 1, vi: '2. Đảo lần 1', lo: '2. ຄົນເທື່ອ 1' },
    { idx: 2, vi: '3. Mốc & Đảo 2', lo: '3. ເຫັດຂາວ & ຄົນ 2' },
    { idx: 3, vi: '4. Đảo 3 & Kho', lo: '4. ຄົນ 3 & ສາງ' },
  ];

  const quickTemps = buildTempPresets(analysis.latestTemp);

  function renderAuthorTag(fieldKey, compact = false) {
    const meta = getFieldAuthor(batch, fieldKey);
    if (!meta) return null;
    const displayName = shortAuthorName(meta.by || meta.username, lang);
    const timeStr = formatMetaTime(meta.at);
    const titleParts = [
      `${trPair(lang, 'Người nhập', 'ຜູ້ບັນທຶກ')}: ${meta.by || meta.username}${meta.username ? ` (@${meta.username})` : ''}`,
      timeStr ? `${trPair(lang, 'Lúc', 'ເວລາ')}: ${timeStr}` : '',
      meta.origBy
        ? `${trPair(lang, 'Nhập gốc', 'ບັນທຶກເດີມ')}: ${shortAuthorName(meta.origBy, lang)}`
        : '',
    ].filter(Boolean);

    if (compact) {
      return (
        <div title={titleParts.join(' · ')} className="mt-1.5 space-y-0.5 leading-tight">
          <div className="flex items-center gap-1 text-[10px] text-zinc-500 font-medium">
            <User className="w-2.5 h-2.5 shrink-0 text-zinc-400" />
            <span className="truncate">{displayName}</span>
          </div>
          {timeStr && <div className="pl-3.5 font-mono text-[9.5px] text-zinc-400">{timeStr}</div>}
        </div>
      );
    }

    return (
      <div
        title={titleParts.join(' · ')}
        className="mt-1.5 flex items-center gap-1 text-[10px] text-zinc-400 leading-tight"
      >
        <User className="w-2.5 h-2.5 shrink-0 text-zinc-400" />
        <span className="truncate font-medium text-zinc-500">{displayName}</span>
        {timeStr && <span className="font-mono text-[9.5px] text-zinc-400 shrink-0">· {timeStr}</span>}
      </div>
    );
  }

  function renderPhaseGrid(phaseIdx, presets, dayLabelPrefix) {
    const count = phaseCounts[phaseIdx];
    const temps = form[`t${phaseIdx}_temps`] || [];
    const phaseLocked = isPhaseCompletelyLocked(phaseIdx);
    const hasEditable = !phaseLocked;

    return (
      <div className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/70 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-xs font-semibold text-zinc-700 flex items-center gap-1.5">
            <Thermometer className="w-3.5 h-3.5 text-zinc-500" />
            {tr(lang, phaseIdx === 0 ? 'phase1Title' : phaseIdx === 1 ? 'phase2Title' : 'phase3Title')}
          </h3>
          {hasEditable && (
            <div className="flex flex-wrap gap-1">
              {presets.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => applyQuickTemp(phaseIdx, t)}
                  className="px-2 py-0.5 rounded-lg bg-white hover:bg-zinc-900 hover:text-white border border-zinc-200 text-[11px] font-semibold text-zinc-700 transition cursor-pointer"
                >
                  {t}°
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {Array.from({ length: count }, (_, i) => i + 1).map((d) => {
            const key = `t${phaseIdx}_d${d}`;
            const locked = isLocked(key);
            const val = temps[d - 1] ?? '';
            const isFocused = focusedTemp.phase === phaseIdx && focusedTemp.day === d;

            return (
              <div
                key={key}
                onClick={() => !locked && setFocusedTemp({ phase: phaseIdx, day: d })}
                className={`p-2.5 rounded-xl border transition ${
                  locked
                    ? 'bg-zinc-100/70 border-zinc-200/70'
                    : isFocused
                    ? 'bg-white border-zinc-900 ring-2 ring-zinc-900/5'
                    : 'bg-white border-zinc-200/80'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-zinc-500">
                    {dayLabelPrefix} {d}
                  </label>
                  {locked && <Lock className="w-3 h-3 text-zinc-400" />}
                </div>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    disabled={locked}
                    placeholder="--"
                    value={val}
                    onFocus={() => !locked && setFocusedTemp({ phase: phaseIdx, day: d })}
                    onChange={(e) => updateTemp(phaseIdx, d, e.target.value)}
                    className={`w-full pr-7 pl-2.5 py-1.5 rounded-lg text-base font-semibold ${
                      locked
                        ? 'bg-transparent text-zinc-500 border border-transparent cursor-not-allowed'
                        : 'pin-input'
                    }`}
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400">
                    °C
                  </span>
                </div>
                {val !== '' && renderAuthorTag(key, true)}
              </div>
            );
          })}

          {/* Unlimited Day Expansion Button */}
          {!phaseLocked && (
            <button
              type="button"
              onClick={() => addExtraDay(phaseIdx)}
              className="p-2.5 rounded-xl border border-dashed border-zinc-300 hover:border-zinc-900 hover:bg-white text-zinc-500 hover:text-zinc-950 flex flex-col items-center justify-center gap-1 min-h-[74px] transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="text-[11px] font-medium">
                {trPair(lang, `Thêm ngày ${count + 1}`, `ເພີ່ມມື້ ${count + 1}`)}
              </span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-zinc-950/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-2xl max-h-[93vh] sm:rounded-[24px] rounded-t-[24px] border border-zinc-200/90 shadow-2xl flex flex-col overflow-hidden animate-pin-in"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-100 flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 font-mono text-[10px] font-semibold">
                G-LJ-TC-08-F1
              </span>
              <span className="text-xs text-zinc-400">
                {trPair(lang, analysis.phaseVi, analysis.phaseLo)}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-semibold text-zinc-950 mt-0.5">
              {isEditing
                ? `${trPair(lang, 'Cập nhật mẻ ủ', 'ອັບເດດກອງຝຸ່ນ')} ${form.batch_code ? `(${form.batch_code})` : ''}`
                : tr(lang, 'newBatch')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Next-Step Banner */}
        {isEditing && nextField && (
          <div className="px-5 sm:px-6 py-3 bg-zinc-50 border-b border-zinc-200/70 shrink-0 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-zinc-800">
              <span>{trPair(lang, nextField.labelVi, nextField.labelLo)}</span>
              {analysis.altTurnAction && (
                <button
                  type="button"
                  onClick={() => setActiveTab(analysis.stageIndex + 1)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-zinc-200 hover:border-zinc-400 text-[11px] font-medium text-zinc-700 cursor-pointer shrink-0"
                >
                  {trPair(lang, `Chuyển ${analysis.altTurnAction.shortVi} →`, `${analysis.altTurnAction.shortLo} →`)}
                </button>
              )}
            </div>

            {nextField.type === 'temp' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {quickTemps.map((t) => {
                    const currVal = (form[`t${nextField.phaseIdx}_temps`] || [])[nextField.dayNum - 1];
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => updateTemp(nextField.phaseIdx, nextField.dayNum, t)}
                        className={`px-2.5 py-1 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                          Number(currVal) === t
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                        }`}
                      >
                        {t}°C
                      </button>
                    );
                  })}
                </div>
                <div className="relative">
                  <Thermometer className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    placeholder="VD: 62.5"
                    value={(form[`t${nextField.phaseIdx}_temps`] || [])[nextField.dayNum - 1] ?? ''}
                    onChange={(e) => updateTemp(nextField.phaseIdx, nextField.dayNum, e.target.value)}
                    className="w-full pl-9 pr-12 py-2 rounded-xl pin-input text-base font-semibold"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-zinc-400">
                    °C
                  </span>
                </div>
              </div>
            )}

            {(nextField.type === 'output' || nextField.type === 'text') && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {['12 tấn', '15 tấn', '16 tấn', '18 tấn', '20 tấn'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => updateField(nextField.key, p)}
                      className={`px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer ${
                        form[nextField.key] === p
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-white text-zinc-700 border-zinc-200'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  placeholder="VD: 18.5 tấn / 18.5 ໂຕນ"
                  value={form[nextField.key] ?? ''}
                  onChange={(e) => updateField(nextField.key, e.target.value)}
                  className="w-full px-3 py-2 rounded-xl pin-input text-sm font-medium"
                />
              </div>
            )}
          </div>
        )}

        {/* Segmented Step Tabs */}
        <div className="px-5 sm:px-6 pt-3 shrink-0">
          <div className="grid grid-cols-4 bg-zinc-100/90 p-1 rounded-xl gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.idx}
                type="button"
                onClick={() => {
                  setActiveTab(tab.idx);
                  if (tab.idx <= 2) {
                    const d = firstUnlockedDay(tab.idx, phaseCounts[tab.idx], batch) || 1;
                    setFocusedTemp({ phase: tab.idx, day: d });
                  }
                }}
                className={`py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-medium text-center transition cursor-pointer leading-tight ${
                  activeTab === tab.idx
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                {trPair(lang, tab.vi, tab.lo)}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Form Content with Sticky Thumb Footer */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {activeTab === 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">
                    {tr(lang, 'startDate')} <span className="text-rose-500">*</span>
                  </label>
                  <PinDatePicker
                    value={form.start_date}
                    onChange={(iso) => updateField('start_date', iso || todayIso())}
                    lang={lang}
                    allowClear={false}
                    disabled={isLocked('start_date')}
                  />
                  {renderAuthorTag('start_date')}
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">
                    {tr(lang, 'batchCode')}
                  </label>
                  <input
                    type="text"
                    disabled={isLocked('batch_code')}
                    placeholder="VD: MẺ-05"
                    value={form.batch_code}
                    onChange={(e) => updateField('batch_code', e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl text-sm ${
                      isLocked('batch_code')
                        ? 'bg-zinc-100/80 border border-zinc-200 text-zinc-500 cursor-not-allowed'
                        : 'pin-input'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">
                    {tr(lang, 'location')}
                  </label>
                  <input
                    type="text"
                    disabled={isLocked('location')}
                    placeholder="VD: Ô B3"
                    value={form.location}
                    onChange={(e) => updateField('location', e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl text-sm ${
                      isLocked('location')
                        ? 'bg-zinc-100/80 border border-zinc-200 text-zinc-500 cursor-not-allowed'
                        : 'pin-input'
                    }`}
                  />
                </div>
              </div>

              {!isLocked('location') && (
                <div className="flex flex-wrap gap-1.5">
                  {STANDARD_BAYS.slice(0, 8).map((bay) => (
                    <button
                      key={bay}
                      type="button"
                      onClick={() => updateField('location', bay)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                        form.location === bay
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-white text-zinc-600 border-zinc-200/90 hover:border-zinc-400'
                      }`}
                    >
                      {bay}
                    </button>
                  ))}
                </div>
              )}

              {renderPhaseGrid(0, [45, 50, 55, 60, 62, 65], 'ມື້ / Ngày')}
            </div>
          )}

          {activeTab === 1 && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/70">
                <label className="block text-xs font-semibold text-zinc-800 mb-2 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                  {tr(lang, 'turn1Date')} (dd/mm/yy)
                </label>
                <div className="flex gap-2 flex-wrap">
                  <div className="flex-1 min-w-[150px]">
                    <PinDatePicker
                      value={form.turn1_date}
                      onChange={(iso) => updateField('turn1_date', iso)}
                      lang={lang}
                      disabled={isLocked('turn1_date')}
                    />
                  </div>
                  {!isLocked('turn1_date') && (
                    <>
                      <button
                        type="button"
                        onClick={() => updateField('turn1_date', todayIso())}
                        className="pin-btn-primary px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                      >
                        {tr(lang, 'todayBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateField('turn1_date', offsetIsoDate(-1))}
                        className="px-3.5 py-2 rounded-xl bg-white border border-zinc-200 text-zinc-700 text-xs font-medium cursor-pointer"
                      >
                        {trPair(lang, 'Hôm qua', 'ມື້ວານ')}
                      </button>
                    </>
                  )}
                </div>
                {form.turn1_date && renderAuthorTag('turn1_date')}
              </div>

              {renderPhaseGrid(1, [50, 55, 58, 60, 62, 65], 'ມື້ / Ngày')}
            </div>
          )}

          {activeTab === 2 && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/70">
                <div className="flex items-center justify-between mb-2.5">
                  <label className="block text-xs font-semibold text-zinc-800">
                    {tr(lang, 'whiteMoldCheck')}
                  </label>
                  {isLocked('white_mold') && <Lock className="w-3.5 h-3.5 text-zinc-400" />}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'yes', label: tr(lang, 'moldYes') },
                    { id: 'no', label: tr(lang, 'moldNo') },
                    { id: null, label: tr(lang, 'moldUnchecked') },
                  ].map((opt) => (
                    <button
                      key={String(opt.id)}
                      type="button"
                      disabled={isLocked('white_mold')}
                      onClick={() => updateField('white_mold', opt.id)}
                      className={`p-2.5 rounded-xl border text-xs font-medium text-left transition ${
                        isLocked('white_mold') ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                      } ${
                        form.white_mold === opt.id
                          ? 'bg-zinc-900 text-white border-zinc-900 shadow-2xs'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {form.white_mold && renderAuthorTag('white_mold')}
              </div>

              <div className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/70">
                <label className="block text-xs font-semibold text-zinc-800 mb-2 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                  {tr(lang, 'turn2Date')} (dd/mm/yy)
                </label>
                <div className="flex gap-2 flex-wrap">
                  <div className="flex-1 min-w-[150px]">
                    <PinDatePicker
                      value={form.turn2_date}
                      onChange={(iso) => updateField('turn2_date', iso)}
                      lang={lang}
                      disabled={isLocked('turn2_date')}
                    />
                  </div>
                  {!isLocked('turn2_date') && (
                    <>
                      <button
                        type="button"
                        onClick={() => updateField('turn2_date', todayIso())}
                        className="pin-btn-primary px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                      >
                        {tr(lang, 'todayBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateField('turn2_date', offsetIsoDate(-1))}
                        className="px-3.5 py-2 rounded-xl bg-white border border-zinc-200 text-zinc-700 text-xs font-medium cursor-pointer"
                      >
                        {trPair(lang, 'Hôm qua', 'ມື້ວານ')}
                      </button>
                    </>
                  )}
                </div>
                {form.turn2_date && renderAuthorTag('turn2_date')}
              </div>

              {renderPhaseGrid(2, [48, 52, 55, 58, 60], 'Ngày / ມື້')}
            </div>
          )}

          {activeTab === 3 && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/70">
                <label className="block text-xs font-semibold text-zinc-800 mb-2 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                  {tr(lang, 'turn3Date')} (dd/mm/yy)
                </label>
                <div className="flex gap-2 flex-wrap">
                  <div className="flex-1 min-w-[150px]">
                    <PinDatePicker
                      value={form.turn3_date}
                      onChange={(iso) => updateField('turn3_date', iso)}
                      lang={lang}
                      disabled={isLocked('turn3_date')}
                    />
                  </div>
                  {!isLocked('turn3_date') && (
                    <>
                      <button
                        type="button"
                        onClick={() => updateField('turn3_date', todayIso())}
                        className="pin-btn-primary px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                      >
                        {tr(lang, 'todayBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateField('turn3_date', offsetIsoDate(-1))}
                        className="px-3.5 py-2 rounded-xl bg-white border border-zinc-200 text-zinc-700 text-xs font-medium cursor-pointer"
                      >
                        {trPair(lang, 'Hôm qua', 'ມື້ວານ')}
                      </button>
                    </>
                  )}
                </div>
                {form.turn3_date && renderAuthorTag('turn3_date')}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-zinc-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    {tr(lang, 'estimatedOutput')}
                  </label>
                  {isLocked('estimated_output') && <Lock className="w-3.5 h-3.5 text-zinc-400" />}
                </div>
                {!isLocked('estimated_output') && (
                  <div className="flex flex-wrap gap-1.5">
                    {['12 tấn', '15 tấn', '16 tấn', '18 tấn', '20 tấn'].map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => updateField('estimated_output', p)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                          form.estimated_output === p
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  type="text"
                  disabled={isLocked('estimated_output')}
                  placeholder="VD: 18.5 tấn / 18,500 kg"
                  value={form.estimated_output}
                  onChange={(e) => updateField('estimated_output', e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                    isLocked('estimated_output')
                      ? 'bg-zinc-100/80 border border-zinc-200 text-zinc-500 cursor-not-allowed'
                      : 'pin-input'
                  }`}
                />
                {form.estimated_output && renderAuthorTag('estimated_output')}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-700">
                  {tr(lang, 'notes')}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_NOTE_PRESETS.map((preset) => {
                    const txt = lang === 'lo' ? preset.lo : preset.vi;
                    return (
                      <button
                        key={preset.vi}
                        type="button"
                        onClick={() => updateField('notes', form.notes ? `${form.notes} · ${txt}` : txt)}
                        className="px-2.5 py-1 rounded-full bg-white hover:bg-zinc-100 border border-zinc-200 text-[11px] text-zinc-600 cursor-pointer"
                      >
                        + {txt}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  rows={2}
                  placeholder={trPair(
                    lang,
                    'Ghi chú chất lượng phân, độ ẩm, nguyên liệu...',
                    'ໝາຍເຫດກ່ຽວກັບຄຸນນະພາບຝຸ່ນ, ຄວາມຊຸ່ມ...'
                  )}
                  value={form.notes}
                  onChange={(e) => updateField('notes', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl pin-input text-sm"
                />
              </div>
            </div>
          )}

          {isEditing && !canEditLocked && (
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Lock className="w-3 h-3 shrink-0" />
              <span>
                {trPair(
                  lang,
                  'Các ngày đã nhập trước đó bị khóa — chỉ Quản lý hoặc Admin mới có thể sửa.',
                  'ຂໍ້ມູນທີ່ບັນທຶກແລ້ວຖືກລັອກ — ສະເພາະຜູ້ຈັດການ ຫຼື ແອັດມິນຈຶ່ງແກ້ໄຂໄດ້.'
                )}
              </span>
            </div>
          )}
          </div>

          <div className="px-5 sm:px-6 pt-3 pb-safe border-t border-zinc-100 bg-white flex items-center justify-between gap-3 shrink-0">
            {isEditing && canDelete ? (
              <button
                type="button"
                onClick={handleDeleteClick}
                className="inline-flex items-center gap-1.5 px-3 h-11 sm:h-10 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-medium transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {tr(lang, 'deleteBatch')}
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 h-11 sm:h-10 rounded-xl border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-sm font-medium cursor-pointer"
              >
                {tr(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="pin-btn-primary px-6 h-11 sm:h-10 rounded-xl text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {saving
                  ? trPair(lang, 'Đang lưu...', 'ກຳລັງບັນທຶກ...')
                  : tr(lang, 'save')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

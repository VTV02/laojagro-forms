import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Thermometer, Calendar, CheckCircle2, Trash2, Lock, Plus, User, Camera, AlertCircle, Check } from 'lucide-react';
import { tr, trPair } from '../i18n';
import PinDatePicker from './PinDatePicker';
import PhotoProofModal from './PhotoProofModal';
import {
  analyzeBatch,
  getPhaseTemps,
  isFilled,
  formatTonsInput,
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
import {
  compressAndWatermarkTempPhoto,
  collectBatchTempPhotos,
  phaseShortLabel,
} from '../utils/tempPhoto';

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
  user = null,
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

  const [pendingPhotos, setPendingPhotos] = useState({});
  const [photoBusyKey, setPhotoBusyKey] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [photoViewer, setPhotoViewer] = useState({ open: false, initialKey: null });
  const captureTargetRef = useRef(null);
  const moldPhotoFileRef = useRef({ file: null, stampedVal: null });
  const cameraInputRef = useRef(null);

  const requirePhoto = true;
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
    if (phaseIdx === 2 && (batch.status === 'completed' || isFilled(batch.turn3_date))) return true;
    return false;
  }

  useEffect(() => {
    if (!open) return;
    setPendingPhotos({});
    moldPhotoFileRef.current = { file: null, stampedVal: null };
    setPhotoBusyKey('');
    setPhotoError('');
    setPhotoViewer({ open: false, initialKey: null });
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
        turn3_date: '',
        status: batch.status || 'active',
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

  function triggerCameraForDay(phaseIdx, dayNum) {
    captureTargetRef.current = { kind: 'temp', phaseIdx, dayNum };
    setPhotoError('');
    cameraInputRef.current?.click();
  }

  function triggerCameraForMold() {
    captureTargetRef.current = { kind: 'white_mold' };
    setPhotoError('');
    cameraInputRef.current?.click();
  }

  async function handleCameraFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = captureTargetRef.current;
    if (!file || !target) return;

    if (target.kind === 'white_mold') {
      const key = 'white_mold';
      const stampLabel =
        form.white_mold === 'yes'
          ? 'Có mốc trắng'
          : form.white_mold === 'no'
          ? 'Không có mốc'
          : 'Kiểm tra mốc trắng';
      setPhotoBusyKey(key);
      setPhotoError('');
      try {
        const dataUrl = await compressAndWatermarkTempPhoto(file, {
          batchCode: form.batch_code,
          location: form.location,
          dayLabel: 'Mốc trắng',
          valueLabel: stampLabel,
          authorName: user?.full_name || user?.username || '',
        });
        moldPhotoFileRef.current = { file, stampedVal: form.white_mold };
        setPendingPhotos((prev) => ({ ...prev, white_mold: dataUrl }));
      } catch {
        setPhotoError(
          trPair(
            lang,
            'Không thể đọc ảnh vừa chụp, vui lòng thử lại!',
            'ບໍ່ສາມາດອ່ານຮູບທີ່ຖ່າຍໄດ້, ກະລຸນາລອງໃໝ່!'
          )
        );
      } finally {
        setPhotoBusyKey('');
      }
      return;
    }

    const key = `t${target.phaseIdx}_d${target.dayNum}`;
    const currentTemp = (form[`t${target.phaseIdx}_temps`] || [])[target.dayNum - 1] ?? '';
    setPhotoBusyKey(key);
    setPhotoError('');
    try {
      const dataUrl = await compressAndWatermarkTempPhoto(file, {
        batchCode: form.batch_code,
        location: form.location,
        dayLabel: phaseShortLabel(target.phaseIdx, target.dayNum, 'vi'),
        tempVal: currentTemp,
        authorName: user?.full_name || user?.username || '',
      });
      setPendingPhotos((prev) => ({ ...prev, [key]: dataUrl }));
    } catch {
      setPhotoError(
        trPair(
          lang,
          'Không thể đọc ảnh vừa chụp, vui lòng thử lại!',
          'ບໍ່ສາມາດອ່ານຮູບທີ່ຖ່າຍໄດ້, ກະລຸນາລອງໃໝ່!'
        )
      );
    } finally {
      setPhotoBusyKey('');
    }
  }

  function isTempNewlyChanged(phaseIdx, dayNum, nextVal) {
    if (!isFilled(nextVal)) return false;
    const prevArr = batch ? getPhaseTemps(batch, phaseIdx) : [];
    const prevVal = prevArr[dayNum - 1] ?? null;
    const nextNum = Number(String(nextVal).replace(',', '.'));
    if (!Number.isFinite(nextNum)) return false;
    return String(prevVal ?? '') !== String(nextNum);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setPhotoError('');

    const formattedWeight = formatTonsInput(form.estimated_output);
    if (!isEditing && !formattedWeight) {
      setActiveTab(0);
      setPhotoError(
        trPair(
          lang,
          'Bắt buộc nhập khối lượng phân tươi (tấn) khi tạo mẻ ủ mới!',
          'ຕ້ອງປ້ອນປະລິມານຝຸ່ນສົດ (ໂຕນ) ເມື່ອສ້າງກອງຝຸ່ນໃໝ່!'
        )
      );
      return;
    }

    const cleanArr = (arr) => {
      const mapped = (arr || []).map((v) =>
        isFilled(v) ? Number(String(v).replace(',', '.')) : null
      );
      while (mapped.length > 0 && mapped[mapped.length - 1] === null) mapped.pop();
      return mapped;
    };

    const nextArrays = [
      cleanArr(form.t0_temps),
      cleanArr(form.t1_temps),
      cleanArr(form.t2_temps),
    ];

    if (requirePhoto) {
      const missing = [];
      for (let p = 0; p < 3; p++) {
        const prevArr = batch ? getPhaseTemps(batch, p) : [];
        nextArrays[p].forEach((val, idx) => {
          if (val !== null && String(prevArr[idx] ?? '') !== String(val)) {
            const key = `t${p}_d${idx + 1}`;
            const existingMeta = getFieldAuthor(batch, key);
            if (!pendingPhotos[key] && !existingMeta?.photoId && !existingMeta?.localPhoto) {
              missing.push({ phaseIdx: p, dayNum: idx + 1, label: phaseShortLabel(p, idx + 1, lang) });
            }
          }
        });
      }
      if (missing.length > 0) {
        setActiveTab(missing[0].phaseIdx);
        setFocusedTemp({ phase: missing[0].phaseIdx, day: missing[0].dayNum });
        setPhotoError(
          trPair(
            lang,
            `Bắt buộc chụp ảnh bảng nhiệt độ cho: ${missing.map((m) => m.label).join(', ')}`,
            `ຕ້ອງຖ່າຍຮູບໜ້າຈໍອຸນຫະພູມສຳລັບ: ${missing.map((m) => m.label).join(', ')}`
          )
        );
        return;
      }

      // Mandatory proof photo for white mold (yes / no) when newly set or changed
      const prevMold = batch?.white_mold ?? null;
      const nextMold = form.white_mold ?? null;
      if ((nextMold === 'yes' || nextMold === 'no') && String(prevMold ?? '') !== String(nextMold)) {
        const existingMoldMeta = getFieldAuthor(batch, 'white_mold');
        if (!pendingPhotos.white_mold && !existingMoldMeta?.photoId && !existingMoldMeta?.localPhoto) {
          setActiveTab(2);
          setPhotoError(
            trPair(
              lang,
              'Bắt buộc chụp ảnh minh chứng mốc trắng trước khi lưu!',
              'ຕ້ອງຖ່າຍຮູບຢືນຢັນເຫັດຂາວກ່ອນບັນທຶກ!'
            )
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        turn3_date: null,
        status: form.status === 'completed' ? 'completed' : 'active',
        estimated_output: formattedWeight,
        t0_temps: nextArrays[0],
        t1_temps: nextArrays[1],
        t2_temps: nextArrays[2],
      };
      // Remove stale individual tX_dN fields so arrays are the single source of truth
      for (const k of Object.keys(payload)) {
        if (/^t[012]_d\d+$/.test(k)) delete payload[k];
      }
      const validPhotos = {};
      for (const [k, dataUrl] of Object.entries(pendingPhotos)) {
        if (k === 'white_mold') {
          if (form.white_mold === 'yes' || form.white_mold === 'no') {
            let finalMoldUrl = dataUrl;
            const refInfo = moldPhotoFileRef.current;
            if (refInfo?.file && refInfo.stampedVal !== form.white_mold) {
              try {
                finalMoldUrl = await compressAndWatermarkTempPhoto(refInfo.file, {
                  batchCode: form.batch_code,
                  location: form.location,
                  dayLabel: 'Mốc trắng',
                  valueLabel: form.white_mold === 'yes' ? 'Có mốc trắng' : 'Không có mốc',
                  authorName: user?.full_name || user?.username || '',
                });
              } catch {
                // fallback to existing preview
              }
            }
            validPhotos.white_mold = finalMoldUrl;
          }
          continue;
        }
        const m = k.match(/^t([012])_d(\d+)$/);
        if (m && nextArrays[Number(m[1])]?.[Number(m[2]) - 1] !== null && nextArrays[Number(m[1])]?.[Number(m[2]) - 1] !== undefined) {
          validPhotos[k] = dataUrl;
        }
      }
      if (Object.keys(validPhotos).length > 0) {
        payload.temp_photos = validPhotos;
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
    { idx: 3, vi: '4. Hoàn thành', lo: '4. ສຳເລັດ' },
  ];

  const quickTemps = buildTempPresets(analysis.latestTemp);
  const allBatchPhotos = collectBatchTempPhotos(
    { ...(batch || {}), ...form, field_meta: batch?.field_meta || {} },
    pendingPhotos
  );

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
            const meta = getFieldAuthor(batch, key);
            const hasSavedPhoto = Boolean(meta?.photoId || meta?.localPhoto);
            const pendingImg = pendingPhotos[key] || null;
            const hasAnyPhoto = hasSavedPhoto || Boolean(pendingImg);
            const needsNewPhoto = !locked && isTempNewlyChanged(phaseIdx, d, val);
            const isMissingReq = requirePhoto && needsNewPhoto && !hasAnyPhoto;

            return (
              <div
                key={key}
                onClick={() => !locked && setFocusedTemp({ phase: phaseIdx, day: d })}
                className={`p-2.5 rounded-xl border transition ${
                  locked
                    ? 'bg-zinc-100/70 border-zinc-200/70'
                    : isMissingReq
                    ? 'bg-amber-50/40 border-amber-400'
                    : isFocused
                    ? 'bg-white border-zinc-900 ring-2 ring-zinc-900/5'
                    : 'bg-white border-zinc-200/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-[11px] font-medium text-zinc-500 truncate">
                    {dayLabelPrefix} {d}
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    {hasAnyPhoto && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPhotoViewer({ open: true, initialKey: key });
                        }}
                        title={trPair(lang, 'Xem ảnh bảng nhiệt độ', 'ເບິ່ງຮູບໜ້າຈໍອຸນຫະພູມ')}
                        className="p-0.5 rounded-md text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {locked && <Lock className="w-3 h-3 text-zinc-400" />}
                  </div>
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
                {!locked && isFilled(val) && (
                  <button
                    type="button"
                    disabled={photoBusyKey === key}
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerCameraForDay(phaseIdx, d);
                    }}
                    className={`mt-1.5 w-full px-2 py-1 rounded-lg text-[10.5px] font-medium inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                      pendingImg
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : isMissingReq
                        ? 'bg-amber-500 text-white hover:bg-amber-600'
                        : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                    }`}
                  >
                    {pendingImg ? <Check className="w-3 h-3 shrink-0" /> : <Camera className="w-3 h-3 shrink-0" />}
                    <span className="truncate">
                      {photoBusyKey === key
                        ? '...'
                        : pendingImg
                        ? trPair(lang, 'Đã chụp · Chụp lại', 'ຖ່າຍແລ້ວ · ຖ່າຍໃໝ່')
                        : isMissingReq
                        ? trPair(lang, 'Chụp ảnh *', 'ຖ່າຍຮູບ *')
                        : trPair(lang, 'Chụp ảnh', 'ຖ່າຍຮູບ')}
                    </span>
                  </button>
                )}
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
        className="bg-white w-full sm:max-w-2xl max-h-[88dvh] sm:max-h-[92vh] sm:rounded-[24px] rounded-t-[24px] border border-zinc-200/90 shadow-2xl flex flex-col overflow-hidden animate-pin-in"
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
          <div className="flex items-center gap-1.5 shrink-0">
            {allBatchPhotos.length > 0 && (
              <button
                type="button"
                onClick={() => setPhotoViewer({ open: true, initialKey: null })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold cursor-pointer transition"
              >
                <Camera className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {trPair(lang, 'Ảnh', 'ຮູບ')} ({allBatchPhotos.length})
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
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
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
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
                  <button
                    type="button"
                    onClick={() => triggerCameraForDay(nextField.phaseIdx, nextField.dayNum)}
                    className={`h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                      pendingPhotos[`t${nextField.phaseIdx}_d${nextField.dayNum}`]
                        ? 'bg-emerald-600 text-white'
                        : requirePhoto
                        ? 'bg-amber-500 text-white hover:bg-amber-600'
                        : 'bg-white border border-zinc-200 text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {pendingPhotos[`t${nextField.phaseIdx}_d${nextField.dayNum}`] ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                    <span>
                      {pendingPhotos[`t${nextField.phaseIdx}_d${nextField.dayNum}`]
                        ? trPair(lang, 'Đã chụp', 'ຖ່າຍແລ້ວ')
                        : trPair(lang, 'Chụp bảng *', 'ຖ່າຍຮູບ *')}
                    </span>
                  </button>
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

              {/* Mandatory Fresh Manure Weight (tấn) right at batch start */}
              <div
                className={`p-4 rounded-2xl border space-y-2.5 ${
                  !isEditing && !isFilled(form.estimated_output)
                    ? 'bg-amber-50/45 border-amber-300/90'
                    : 'bg-zinc-50/80 border-zinc-200/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-zinc-800">
                    {tr(lang, 'estimatedOutput')}{' '}
                    {!isEditing && <span className="text-rose-500">*</span>}
                  </label>
                  {isLocked('estimated_output') ? (
                    <Lock className="w-3.5 h-3.5 text-zinc-400" />
                  ) : !isEditing && !isFilled(form.estimated_output) ? (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-semibold">
                      {trPair(lang, 'Bắt buộc', 'ບັງຄັບ')}
                    </span>
                  ) : null}
                </div>

                {!isLocked('estimated_output') && (
                  <div className="flex flex-wrap gap-1.5">
                    {['10 tấn', '12 tấn', '15 tấn', '18 tấn', '20 tấn', '25 tấn'].map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          updateField('estimated_output', p);
                          setPhotoError('');
                        }}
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
                  inputMode="decimal"
                  required={!isEditing}
                  disabled={isLocked('estimated_output')}
                  placeholder={trPair(lang, 'VD: 18.5 tấn (nhập số tự thêm tấn)', 'ຕົວຢ່າງ: 18.5 ໂຕນ')}
                  value={form.estimated_output}
                  onChange={(e) => {
                    updateField('estimated_output', e.target.value);
                    setPhotoError('');
                  }}
                  className={`w-full px-3.5 py-2 rounded-xl text-[16px] sm:text-sm font-medium ${
                    isLocked('estimated_output')
                      ? 'bg-zinc-100/80 border border-zinc-200 text-zinc-500 cursor-not-allowed'
                      : 'pin-input bg-white'
                  }`}
                />
                {form.estimated_output && renderAuthorTag('estimated_output')}
              </div>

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
              <div className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/70 space-y-3">
                <div className="flex items-center justify-between">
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
                      onClick={() => {
                        updateField('white_mold', opt.id);
                        setPhotoError('');
                      }}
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

                {/* Mandatory Proof Photo for White Mold */}
                {(() => {
                  const moldLocked = isLocked('white_mold');
                  const moldMeta = getFieldAuthor(batch, 'white_mold');
                  const hasSavedMoldPhoto = Boolean(moldMeta?.photoId || moldMeta?.localPhoto);
                  const pendingMoldImg = pendingPhotos.white_mold || null;
                  const hasAnyMoldPhoto = hasSavedMoldPhoto || Boolean(pendingMoldImg);
                  const moldChosen = form.white_mold === 'yes' || form.white_mold === 'no';
                  const moldChanged = String(batch?.white_mold ?? '') !== String(form.white_mold ?? '');
                  const missingMoldPhoto = !moldLocked && requirePhoto && moldChosen && moldChanged && !hasAnyMoldPhoto;

                  if (!moldChosen && !hasAnyMoldPhoto) return null;

                  return (
                    <div
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 flex-wrap ${
                        missingMoldPhoto
                          ? 'bg-amber-50/70 border-amber-300'
                          : hasAnyMoldPhoto
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-white border-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {pendingMoldImg ? (
                          <img
                            src={pendingMoldImg}
                            alt="White mold proof"
                            onClick={() => setPhotoViewer({ open: true, initialKey: 'white_mold' })}
                            className="w-12 h-9 rounded-lg object-cover border border-emerald-200 shrink-0 cursor-pointer bg-zinc-900"
                          />
                        ) : (
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              hasAnyMoldPhoto
                                ? 'bg-emerald-600 text-white'
                                : 'bg-amber-500 text-white'
                            }`}
                          >
                            <Camera className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 truncate">
                            {photoBusyKey === 'white_mold'
                              ? trPair(lang, 'Đang xử lý ảnh...', 'ກຳລັງປະມວນຜົນຮູບ...')
                              : hasAnyMoldPhoto
                              ? trPair(lang, 'Đã có ảnh minh chứng mốc trắng', 'ມີຮູບຢືນຢັນເຫັດຂາວແລ້ວ')
                              : trPair(lang, 'Ảnh minh chứng mốc trắng (Bắt buộc)', 'ຮູບຢືນຢັນເຫັດຂາວ (ບັງຄັບ)')}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate">
                            {hasAnyMoldPhoto
                              ? trPair(lang, 'Bấm Xem ảnh để đối chiếu', 'ກົດເບິ່ງຮູບເພື່ອກວດສອບ')
                              : trPair(lang, 'Chụp trực tiếp bề mặt đống ủ bằng camera sau', 'ຖ່າຍໂດຍກົງຢູ່ໜ້າກອງຝຸ່ນ')}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasAnyMoldPhoto && (
                          <button
                            type="button"
                            onClick={() => setPhotoViewer({ open: true, initialKey: 'white_mold' })}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                          >
                            {trPair(lang, 'Xem ảnh', 'ເບິ່ງຮູບ')}
                          </button>
                        )}
                        {!moldLocked && (
                          <button
                            type="button"
                            disabled={photoBusyKey === 'white_mold'}
                            onClick={triggerCameraForMold}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                              missingMoldPhoto
                                ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                : 'bg-white border border-zinc-200 hover:border-zinc-400 text-zinc-700'
                            }`}
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>
                              {hasAnyMoldPhoto
                                ? trPair(lang, 'Chụp lại', 'ຖ່າຍໃໝ່')
                                : trPair(lang, 'Chụp ảnh *', 'ຖ່າຍຮູບ *')}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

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
              <div
                className={`p-4 rounded-2xl border space-y-3 ${
                  form.status === 'completed'
                    ? 'bg-emerald-50/60 border-emerald-200'
                    : 'bg-zinc-50/80 border-zinc-200/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                    <CheckCircle2
                      className={`w-4 h-4 ${
                        form.status === 'completed' ? 'text-emerald-600' : 'text-zinc-400'
                      }`}
                    />
                    <span>
                      {form.status === 'completed'
                        ? trPair(lang, 'Mẻ ủ đã hoàn thành', 'ກອງຝຸ່ນສຳເລັດແລ້ວ')
                        : trPair(lang, 'Trạng thái mẻ ủ: Đang theo dõi', 'ສະຖານະ: ກຳລັງຕິດຕາມ')}
                    </span>
                  </div>
                  {form.status === 'completed' && !canEditLocked && (
                    <Lock className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                </div>

                <p className="text-[11px] text-zinc-500">
                  {trPair(
                    lang,
                    'Sau Đảo lần 2 và theo dõi nhiệt độ đạt yêu cầu, bấm Hoàn thành để chốt mẻ. Cột Đảo lần 3 trên biểu mẫu F1 được giữ nguyên mẫu gốc và tự động để trống.',
                    'ຫຼັງຄົນເທື່ອ 2 ແລະ ຕິດຕາມອຸນຫະພູມແລ້ວ, ກົດສຳເລັດເພື່ອປິດກອງຝຸ່ນ. ຖັນຄົນເທື່ອ 3 ໃນແບບຟອມ F1 ຈະປະຫວ່າງໄວ້.'
                  )}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  {form.status !== 'completed' ? (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, status: 'completed', turn3_date: '' }))}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {trPair(lang, 'Đánh dấu hoàn thành mẻ ủ', 'ໝາຍວ່າສຳເລັດກອງຝຸ່ນ')}
                    </button>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        {trPair(lang, 'Đã hoàn thành', 'ສຳເລັດແລ້ວ')}
                      </span>
                      {canEditLocked && (
                        <button
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, status: 'active', turn3_date: '' }))}
                          className="px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:border-zinc-400 text-zinc-700 text-xs font-medium cursor-pointer"
                        >
                          {trPair(lang, 'Mở lại (Đang ủ)', 'ເປີດຄືນ (ກຳລັງໝັກ)')}
                        </button>
                      )}
                    </>
                  )}
                </div>

                {form.status === 'completed' && renderAuthorTag('completed')}
              </div>

              <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/70 flex items-center justify-between gap-2 text-xs">
                <span className="text-zinc-600 font-medium">{tr(lang, 'estimatedOutput')}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-zinc-900">
                    {form.estimated_output || '—'}
                  </span>
                  {!isLocked('estimated_output') && (
                    <button
                      type="button"
                      onClick={() => setActiveTab(0)}
                      className="text-[11px] text-emerald-700 hover:underline font-medium cursor-pointer"
                    >
                      {trPair(lang, 'Sửa ở tab Ủ đầu', 'ແກ້ໄຂ')}
                    </button>
                  )}
                </div>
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

          {photoError && (
            <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{photoError}</span>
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

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleCameraFileChange}
          className="hidden"
        />

        <PhotoProofModal
          open={photoViewer.open}
          batch={{ ...(batch || {}), ...form }}
          photos={allBatchPhotos}
          initialKey={photoViewer.initialKey}
          lang={lang}
          onClose={() => setPhotoViewer({ open: false, initialKey: null })}
        />
      </div>
    </div>,
    document.body
  );
}

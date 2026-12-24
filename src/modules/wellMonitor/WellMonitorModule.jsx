import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Droplets,
  FileSpreadsheet,
  Gauge,
  Printer,
  LayoutGrid,
  Table2,
  Building2,
  Loader2,
  Plus,
} from 'lucide-react';
import { trPair } from '../../i18n';
import { apiFetch, getAuthSession } from '../../offlineStore';
import { hasPermission } from '../../utils/permissions';
import {
  WELL_NUMBERS,
  formatShortDayDate,
  formatWellNum,
  getCurrentYm,
  getTodayIso,
} from './wellUtils';
import PinDatePicker from '../../components/PinDatePicker';
import PinMonthPicker from '../../components/PinMonthPicker';
import WellSheetView from './WellSheetView';
import WellMobileView from './WellMobileView';
import WellQuickEntrySheet from './WellQuickEntrySheet';
import WellDailyEntryModal from './WellDailyEntryModal';
import WellWaterLevelModal from './WellWaterLevelModal';
import WellPhotoProofModal from './WellPhotoProofModal';

/**
 * Self-contained Pluggable Module for Well Monitoring (Phiếu theo dõi vận hành hệ giếng khoan).
 * Visual system strictly matches CompostF1Module (calm monochrome Pin UI + mobile floating dock).
 */
export default function WellMonitorModule({
  user,
  lang = 'both',
  isMobileViewport = false,
  syncVersion = 0,
  externalTrigger = null,
  onClearExternalTrigger,
  onOpenHub,
  showToast,
  onAuthExpired,
}) {
  const canCreate = hasPermission(user, 'create_entry');
  const canEditLocked = hasPermission(user, 'edit_locked');
  const canViewAnalytics = hasPermission(user, 'view_analytics');
  const canExport = hasPermission(user, 'export_excel');
  // Single unified ISO date state drives BOTH day and month cleanly
  const [selectedDateIso, setSelectedDateIso] = useState(() => getTodayIso());
  const selectedYm = selectedDateIso.slice(0, 7);
  const selectedDay = Number(selectedDateIso.slice(8, 10)) || 1;

  const setSelectedYm = useCallback((nextYm) => {
    setSelectedDateIso((prev) => {
      const [y, m] = String(nextYm).split('-').map(Number);
      if (!y || !m) return prev;
      const maxD = new Date(y, m, 0).getDate();
      const prevD = Number(prev.slice(8, 10)) || 1;
      const clampedD = nextYm === getCurrentYm() ? Math.min(new Date().getDate(), maxD) : Math.min(prevD, maxD);
      return `${y}-${String(m).padStart(2, '0')}-${String(clampedD).padStart(2, '0')}`;
    });
  }, []);

  const setSelectedDay = useCallback((dayOrFn) => {
    setSelectedDateIso((prev) => {
      const [y, m, d] = prev.split('-').map(Number);
      const maxD = new Date(y, m, 0).getDate();
      const nextD = typeof dayOrFn === 'function' ? dayOrFn(d) : Number(dayOrFn);
      const clamped = Math.min(Math.max(1, nextD), maxD);
      return `${y}-${String(m).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
    });
  }, []);

  const stepDateByDays = useCallback((delta) => {
    setSelectedDateIso((prev) => {
      const [y, m, d] = prev.split('-').map(Number);
      const dt = new Date(y, m - 1, d + delta);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    });
  }, []);

  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [viewMode, setViewMode] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 1024 ? 'cards' : 'sheet'
  );
  // Roles without `view_analytics` stay in the streamlined field card view without spreadsheets or analytics
  const effectiveViewMode = !canViewAnalytics || isMobileViewport ? 'cards' : viewMode;

  const [entryModal, setEntryModal] = useState({ open: false, mode: 'day', dayNum: 1 });
  const [quickSheet, setQuickSheet] = useState({
    open: false,
    mode: 'day',
    dayNum: 1,
    initialWell: 1,
  });
  const [levelModalOpen, setLevelModalOpen] = useState(false);
  const [photoModal, setPhotoModal] = useState({ open: false, photos: [], initialKey: null });

  const loadMonth = useCallback(
    async (ym = selectedYm) => {
      setLoading(true);
      try {
        const res = await apiFetch(`/api/forms/well-monitor/month?ym=${encodeURIComponent(ym)}`);
        const data = await res.json();
        setLedger(data);
      } catch (err) {
        if (err.status === 401) {
          onAuthExpired?.();
          return;
        }
        showToast?.(err.message || 'Không thể tải dữ liệu giếng khoan');
      } finally {
        setLoading(false);
      }
    },
    [selectedYm, onAuthExpired, showToast]
  );

  useEffect(() => {
    loadMonth(selectedYm);
  }, [selectedYm, syncVersion, loadMonth]);

  const activeDayRow = useMemo(() => {
    if (!ledger) return null;
    const clamped = Math.min(Math.max(1, selectedDay), ledger.daysInMonth || 31);
    return ledger.days?.find((d) => d.day === clamped) || ledger.days?.[0] || null;
  }, [ledger, selectedDay]);

  const firstPendingWellToday = useMemo(() => {
    if (!activeDayRow) return 1;
    return WELL_NUMBERS.find((w) => activeDayRow.meters?.[String(w)] == null) || 1;
  }, [activeDayRow]);

  const openQuickWell = useCallback((mode, dayNum = 1, well = 1) => {
    setQuickSheet({ open: true, mode, dayNum, initialWell: well });
  }, []);

  const openTodayEntry = useCallback(() => {
    const day = activeDayRow?.day || 1;
    if (effectiveViewMode === 'cards') {
      setQuickSheet({
        open: true,
        mode: 'day',
        dayNum: day,
        initialWell: firstPendingWellToday,
      });
    } else {
      setEntryModal({ open: true, mode: 'day', dayNum: day });
    }
  }, [activeDayRow, firstPendingWellToday, effectiveViewMode]);

  const openWaterLevelAction = useCallback(() => {
    if (effectiveViewMode === 'cards') {
      const nextWell = WELL_NUMBERS.find((w) => ledger?.waterLevels?.[String(w)] == null) || 1;
      setQuickSheet({ open: true, mode: 'water_level', dayNum: 1, initialWell: nextWell });
    } else {
      setLevelModalOpen(true);
    }
  }, [effectiveViewMode, ledger]);

  const handleExportExcel = useCallback(async () => {
    setExporting(true);
    try {
      const { token } = getAuthSession();
      const res = await fetch(
        `/api/forms/well-monitor/export/xlsx?ym=${encodeURIComponent(selectedYm)}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Không thể xuất file Excel');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PHIEU-TD-GIENG-KHOAN_${selectedYm}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast?.(trPair(lang, 'Đã tải file Excel', 'ດາວໂຫຼດຟາຍ Excel ແລ້ວ'));
    } catch (err) {
      showToast?.(err.message || 'Lỗi xuất file Excel');
    } finally {
      setExporting(false);
    }
  }, [selectedYm, lang, showToast]);

  // Handle commands from ⌘K Command Palette
  useEffect(() => {
    if (!externalTrigger) return;
    if (externalTrigger.type === 'create' && (canCreate || canEditLocked)) {
      openTodayEntry();
    } else if (externalTrigger.type === 'export' && canExport) {
      handleExportExcel();
    }
    onClearExternalTrigger?.();
  }, [externalTrigger, openTodayEntry, handleExportExcel, canCreate, canEditLocked, canExport, onClearExternalTrigger]);

  async function handleSaveDay(logDate, payload) {
    const res = await apiFetch(`/api/forms/well-monitor/days/${encodeURIComponent(logDate)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.ledger) setLedger(data.ledger);
    showToast?.(trPair(lang, 'Đã lưu', 'ບັນທຶກແລ້ວ'));
  }

  async function handleSaveOpening(ym, payload) {
    const res = await apiFetch(`/api/forms/well-monitor/month/${encodeURIComponent(ym)}/opening`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.ledger) setLedger(data.ledger);
    showToast?.(trPair(lang, 'Đã lưu mốc đầu kỳ', 'ບັນທຶກຕົ້ນເດືອນແລ້ວ'));
  }

  async function handleSaveWaterLevels(ym, payload) {
    const res = await apiFetch(
      `/api/forms/well-monitor/month/${encodeURIComponent(ym)}/water-levels`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json();
    if (data.ledger) setLedger(data.ledger);
    showToast?.(trPair(lang, 'Đã lưu mức nước', 'ບັນທຶກລະດັບນ້ຳແລ້ວ'));
  }

  async function handleDeleteDay(logDate) {
    const res = await apiFetch(`/api/forms/well-monitor/days/${encodeURIComponent(logDate)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.ledger) setLedger(data.ledger);
    showToast?.(trPair(lang, 'Đã xóa', 'ລຶບແລ້ວ'));
  }

  async function handleDeleteOpening(ym) {
    const res = await apiFetch(`/api/forms/well-monitor/month/${encodeURIComponent(ym)}/opening`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.ledger) setLedger(data.ledger);
    showToast?.(trPair(lang, 'Đã xóa mốc đầu kỳ', 'ລຶບຕົ້ນເດືອນແລ້ວ'));
  }

  function handleEditFromPhoto(photo) {
    if (!photo) return;
    setPhotoModal({ open: false, photos: [], initialKey: null });
    if (photo.kind === 'opening') {
      if (effectiveViewMode === 'cards') {
        openQuickWell('opening', 1, photo.well || 1);
      } else {
        setEntryModal({ open: true, mode: 'opening', dayNum: 1 });
      }
      return;
    }
    if (photo.kind === 'water_level') {
      if (effectiveViewMode === 'cards') {
        openQuickWell('water_level', 1, photo.well || 1);
      } else {
        setLevelModalOpen(true);
      }
      return;
    }
    const dayFromDate = Number(String(photo.logDate || '').slice(8, 10)) || selectedDay;
    if (effectiveViewMode === 'cards') {
      openQuickWell('day', dayFromDate, photo.well || 1);
    } else {
      setEntryModal({ open: true, mode: 'day', dayNum: dayFromDate });
    }
  }

  function handlePrint() {
    setViewMode('sheet');
    setTimeout(() => window.print(), 160);
  }

  const latestRecordedRow = [...(ledger?.days || [])]
    .reverse()
    .find((d) => d.filledCount > 0);
  const allRecordedToday = (activeDayRow?.filledCount || 0) >= 9;
  const openingCount = WELL_NUMBERS.filter((w) => ledger?.openingMeters?.[String(w)] != null).length;

  return (
    <div className="space-y-4">
      {/* Single Quiet Unified Control Row (matches CompostF1Module) */}
      <div className="no-print flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 shrink-0">
          {effectiveViewMode === 'cards' ? (
            /* Single Pin UI Date Picker on mobile/cards — picking any date seamlessly switches both day & month */
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepDateByDays(-1)}
                className="w-8 h-8 inline-flex items-center justify-center rounded-xl bg-white border border-zinc-200/90 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-950 shadow-2xs transition cursor-pointer shrink-0"
                title={trPair(lang, 'Ngày trước', 'ມື້ກ່ອນ')}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="w-[144px]">
                <PinDatePicker
                  value={selectedDateIso}
                  onChange={(iso) => iso && setSelectedDateIso(iso)}
                  lang={lang}
                  compact
                  allowClear={false}
                />
              </div>
              <button
                type="button"
                onClick={() => stepDateByDays(1)}
                className="w-8 h-8 inline-flex items-center justify-center rounded-xl bg-white border border-zinc-200/90 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-950 shadow-2xs transition cursor-pointer shrink-0"
                title={trPair(lang, 'Ngày sau', 'ມື້ຖັດໄປ')}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {selectedDateIso !== getTodayIso() && (
                <button
                  type="button"
                  onClick={() => setSelectedDateIso(getTodayIso())}
                  className="px-2.5 h-8 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-medium transition cursor-pointer whitespace-nowrap"
                >
                  {trPair(lang, 'Hôm nay', 'ມື້ນີ້')}
                </button>
              )}
            </div>
          ) : (
            /* Single Pin UI Month Picker on desktop full-month sheet view */
            <PinMonthPicker value={selectedYm} onChange={setSelectedYm} lang={lang} />
          )}
        </div>

        {/* Right Controls (Desktop — mobile uses bottom dock to avoid double buttons) */}
        <div className="hidden lg:flex items-center gap-2 ml-auto shrink-0">
          {canViewAnalytics && (
            <div className="inline-flex items-center bg-zinc-200/60 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{trPair(lang, 'Thẻ', 'ບັດ')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('sheet')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  viewMode === 'sheet'
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>{trPair(lang, 'Biểu mẫu', 'ຕາຕະລາງ')}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              effectiveViewMode === 'cards'
                ? openQuickWell('opening', 1, 1)
                : setEntryModal({ open: true, mode: 'opening', dayNum: 1 })
            }
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium shadow-2xs transition cursor-pointer ${
              openingCount < 9
                ? 'bg-amber-50/90 border-amber-200/90 hover:border-amber-300 text-amber-900'
                : 'bg-white border-zinc-200/90 hover:border-zinc-300 text-zinc-800'
            }`}
          >
            <Gauge className="w-3.5 h-3.5 text-zinc-500" />
            <span>{trPair(lang, 'Đầu kỳ', 'ຕົ້ນເດືອນ')}</span>
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
              {openingCount}/9
            </span>
          </button>

          <button
            type="button"
            onClick={openWaterLevelAction}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-zinc-200/90 hover:border-zinc-300 text-zinc-800 text-xs font-medium shadow-2xs transition cursor-pointer"
          >
            <Droplets className="w-3.5 h-3.5 text-zinc-500" />
            <span>{trPair(lang, 'Mức nước 01', 'ລະດັບນ້ຳ 01')}</span>
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
              {ledger?.summary?.waterLevelCount ?? 0}/9
            </span>
          </button>

          {canExport && (
            <>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-zinc-200/90 hover:border-zinc-300 text-zinc-700 text-xs font-medium shadow-2xs transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-zinc-500" />
                <span>{trPair(lang, 'In', 'ພິມ')}</span>
              </button>

              <button
                type="button"
                disabled={exporting || loading}
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-zinc-200/90 hover:border-zinc-300 text-zinc-800 text-xs font-medium shadow-2xs transition cursor-pointer disabled:opacity-50"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-500" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                )}
                <span>{trPair(lang, 'Xuất Excel', 'ສົ່ງອອກ Excel')}</span>
              </button>
            </>
          )}

          {(canCreate || canEditLocked) && (
            <button
              type="button"
              onClick={openTodayEntry}
              className="pin-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{trPair(lang, 'Ghi chỉ số 9h', 'ຈົດ 9 ໂມງ')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Single Quiet Hairline Summary Strip — Roles with `view_analytics` ONLY */}
      {canViewAnalytics && ledger && (
        <div className="no-print bg-white border border-zinc-200/80 rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div className="flex items-baseline gap-2">
            <span className="text-zinc-500">{trPair(lang, 'Lũy kế tháng', 'ສະສົມເດືອນ')}</span>
            <span className="font-mono font-semibold text-zinc-950 tabular-nums">
              {formatWellNum(ledger.summary.totalMonthlyConsumption)} m³
            </span>
            <span className="text-zinc-400 font-mono text-[11px] tabular-nums">
              ({formatWellNum(ledger.summary.avgDailyConsumption)} m³/{trPair(lang, 'ngày', 'ມື້')})
            </span>
          </div>

          <span className="hidden sm:inline h-3.5 w-px bg-zinc-200" />

          <div className="flex items-baseline gap-2">
            <span className="text-zinc-500">
              {latestRecordedRow
                ? `${trPair(lang, 'Ngày', 'ວັນທີ')} ${formatShortDayDate(latestRecordedRow.log_date).slice(0, 5)}`
                : trPair(lang, 'Gần nhất', 'ຫຼ້າສຸດ')}
            </span>
            <span className="font-mono font-semibold text-zinc-950 tabular-nums">
              {latestRecordedRow?.totalConsumption != null
                ? `${formatWellNum(latestRecordedRow.totalConsumption)} m³`
                : '—'}
            </span>
            {latestRecordedRow && (
              <span className="text-zinc-400 font-mono text-[11px] tabular-nums">
                {latestRecordedRow.filledCount}/9
              </span>
            )}
          </div>

          {ledger.summary.topWell && (
            <>
              <span className="hidden sm:inline h-3.5 w-px bg-zinc-200" />
              <div className="flex items-baseline gap-2">
                <span className="text-zinc-500">{trPair(lang, 'Cao nhất', 'ຫຼາຍສຸດ')}</span>
                <span className="font-mono font-semibold text-zinc-950">
                  {ledger.summary.topWell.code}
                </span>
                <span className="text-zinc-400 font-mono text-[11px] tabular-nums">
                  {formatWellNum(ledger.summary.topWell.total)} m³
                </span>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={openWaterLevelAction}
            className="ml-auto inline-flex items-center gap-1.5 text-zinc-600 hover:text-zinc-950 font-medium transition cursor-pointer"
          >
            <span>{trPair(lang, 'Mức nước 01', 'ລະດັບນ້ຳ 01')}</span>
            <span className="font-mono text-zinc-900 tabular-nums">
              {ledger.summary.waterLevelCount}/9
            </span>
          </button>
        </div>
      )}

      {/* Main Content */}
      {loading && !ledger ? (
        <div className="pin-card rounded-2xl p-12 flex items-center justify-center gap-2 text-xs text-zinc-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{trPair(lang, 'Đang tải dữ liệu...', 'ກຳລັງໂຫຼດ...')}</span>
        </div>
      ) : effectiveViewMode === 'sheet' ? (
        <WellSheetView
          ledger={ledger}
          lang={lang}
          onEditDay={(dayNum) => setEntryModal({ open: true, mode: 'day', dayNum })}
          onEditOpening={() => setEntryModal({ open: true, mode: 'opening', dayNum: 1 })}
          onEditWaterLevels={() => setLevelModalOpen(true)}
          onQuickEntryWell={openQuickWell}
          onOpenPhotoGallery={(photos, initialKey) =>
            setPhotoModal({ open: true, photos, initialKey })
          }
        />
      ) : (
        <WellMobileView
          ledger={ledger}
          selectedDay={activeDayRow?.day || 1}
          onChangeDay={setSelectedDay}
          user={user}
          lang={lang}
          onQuickEntryWell={openQuickWell}
          onEditDayBulk={(dayNum) => setEntryModal({ open: true, mode: 'day', dayNum })}
          onOpenPhotoGallery={(photos, initialKey) =>
            setPhotoModal({ open: true, photos, initialKey })
          }
        />
      )}

      {/* Mobile Floating Dock (EXACT match with CompostF1Module) */}
      <nav
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        className="no-print lg:hidden fixed inset-x-3 z-30 bg-white/92 backdrop-blur-xl border border-zinc-200/90 rounded-2xl px-2.5 py-2 flex items-center justify-between gap-2 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.14)]"
      >
        <button
          type="button"
          onClick={onOpenHub}
          className="flex flex-col items-center justify-center px-2.5 py-1 rounded-xl text-[10px] font-medium text-zinc-500 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span className="mt-0.5">{lang === 'lo' ? 'ພະແນກ' : 'Phòng ban'}</span>
        </button>

        <button
          type="button"
          onClick={openTodayEntry}
          className="pin-btn-primary flex-1 min-w-0 h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {allRecordedToday
              ? trPair(lang, `Đã ghi 9/9 · Xem`, `ຄົບ 9/9`)
              : trPair(
                  lang,
                  `Ghi 9h · GK${String(firstPendingWellToday).padStart(2, '0')}`,
                  `ຈົດ 9 ໂມງ · GK${String(firstPendingWellToday).padStart(2, '0')}`
                )}
          </span>
        </button>

        {!canExport ? (
          <button
            type="button"
            onClick={openWaterLevelAction}
            className="flex flex-col items-center justify-center px-2.5 py-1 text-zinc-700 text-[10px] font-medium cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Droplets className="w-4 h-4 text-zinc-700 shrink-0" />
            <span className="mt-0.5">{lang === 'lo' ? 'ລະດັບນ້ຳ' : 'Mức nước'}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={exporting || loading}
            onClick={handleExportExcel}
            className="flex flex-col items-center justify-center px-2.5 py-1 text-zinc-700 text-[10px] font-medium cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="mt-0.5">Excel</span>
          </button>
        )}
      </nav>

      {/* 1-Thumb Quick Entry Bottom Sheet */}
      <WellQuickEntrySheet
        open={quickSheet.open}
        mode={quickSheet.mode}
        dayNum={quickSheet.dayNum}
        initialWell={quickSheet.initialWell}
        ledger={ledger}
        user={user}
        lang={lang}
        onClose={() => setQuickSheet((prev) => ({ ...prev, open: false }))}
        onSaveDay={handleSaveDay}
        onSaveOpening={handleSaveOpening}
        onSaveWaterLevels={handleSaveWaterLevels}
        onInspectPhoto={(photo) =>
          setPhotoModal({ open: true, photos: [photo], initialKey: photo.key })
        }
      />

      {/* Bulk 9-Well Modals (Desktop Manager/Admin) */}
      <WellDailyEntryModal
        open={entryModal.open}
        mode={entryModal.mode}
        dayNum={entryModal.dayNum}
        ledger={ledger}
        user={user}
        lang={lang}
        onClose={() => setEntryModal((prev) => ({ ...prev, open: false }))}
        onSaveDay={handleSaveDay}
        onSaveOpening={handleSaveOpening}
        onDeleteDay={handleDeleteDay}
        onDeleteOpening={handleDeleteOpening}
        onInspectPhoto={(photo) =>
          setPhotoModal({ open: true, photos: [photo], initialKey: photo.key })
        }
      />

      <WellWaterLevelModal
        open={levelModalOpen}
        ledger={ledger}
        user={user}
        lang={lang}
        onClose={() => setLevelModalOpen(false)}
        onSave={handleSaveWaterLevels}
        onInspectPhoto={(photo) =>
          setPhotoModal({ open: true, photos: [photo], initialKey: photo.key })
        }
      />

      <WellPhotoProofModal
        open={photoModal.open}
        photos={photoModal.photos}
        initialKey={photoModal.initialKey}
        lang={lang}
        canEdit={canEditLocked}
        onEdit={handleEditFromPhoto}
        onClose={() => setPhotoModal({ open: false, photos: [], initialKey: null })}
      />
    </div>
  );
}

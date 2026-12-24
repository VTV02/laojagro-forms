import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  FileSpreadsheet,
  LayoutGrid,
  Table2,
  Search,
  Building2,
} from 'lucide-react';
import { tr, trPair } from '../../i18n';
import { hasPermission } from '../../utils/permissions';
import {
  loadBatchesWithOfflineSupport,
  upsertBatchWithOfflineSupport,
  deleteBatchWithOfflineSupport,
  getOfflineQueue,
} from '../../offlineStore';
import { analyzeBatch } from '../../utils/compostWorkflow';
import MobileCardsView from '../../components/MobileCardsView';
import FormSheetView from '../../components/FormSheetView';
import BatchEditorModal from '../../components/BatchEditorModal';
import ExportModal from '../../components/ExportModal';
import PinSelect from '../../components/PinSelect';

/**
 * Self-contained Pluggable Module for Form G-LJ-TC-08-F1 (Nhật ký ủ phân — Ban Kỹ Thuật).
 * Future forms for other departments follow this exact same component contract.
 */
export default function CompostF1Module({
  user,
  lang,
  isMobileViewport,
  syncVersion,
  externalTrigger,
  onClearExternalTrigger,
  onOpenHub,
  onPendingCountChange,
  onBatchesLoaded,
  showToast,
  onAuthExpired,
}) {
  const currentYear = new Date().getFullYear();
  const [batches, setBatches] = useState([]);
  const [years, setYears] = useState([currentYear]);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [statusFilter, setStatusFilter] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'active' : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [padTo20, setPadTo20] = useState(true);

  const [viewMode, setViewMode] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 1024 ? 'cards' : 'sheet'
  );

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState(null);
  const [editorTab, setEditorTab] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);

  const [formNo, setFormNo] = useState('');
  const [moldFormat, setMoldFormat] = useState('both');

  const effectiveViewMode = isMobileViewport ? 'cards' : viewMode;
  const canCreate = hasPermission(user, 'create_entry');
  const canDelete = hasPermission(user, 'delete_record');
  const canEditLocked = hasPermission(user, 'edit_locked');
  const canExport = hasPermission(user, 'export_excel');

  async function refreshBatches() {
    try {
      const res = await loadBatchesWithOfflineSupport();
      setBatches(res.batches);
      setYears(res.years);
      onPendingCountChange?.(getOfflineQueue().length);
      onBatchesLoaded?.(res.batches);
    } catch (err) {
      if (err.status === 401) {
        onAuthExpired?.();
      }
    }
  }

  useEffect(() => {
    refreshBatches();
  }, [syncVersion, user?.id]);

  // Handle commands dispatched from ⌘K Command Palette
  useEffect(() => {
    if (!externalTrigger) return;
    if (externalTrigger.type === 'create' && canCreate) {
      setEditingBatch(null);
      setEditorTab(0);
      setEditorOpen(true);
    } else if (externalTrigger.type === 'export' && canExport) {
      setExportOpen(true);
    } else if (externalTrigger.type === 'edit' && externalTrigger.batch) {
      setEditingBatch(externalTrigger.batch);
      setEditorTab(null);
      setEditorOpen(true);
    }
    onClearExternalTrigger?.();
  }, [externalTrigger]);

  async function handleSaveBatch(formData) {
    try {
      const { batch, queuedOffline } = await upsertBatchWithOfflineSupport(formData);
      setBatches((prev) => {
        const next = prev.some((b) => b.id === batch.id)
          ? prev.map((b) => (b.id === batch.id ? batch : b))
          : [...prev, batch];
        next.sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
        onBatchesLoaded?.(next);
        return next;
      });
      if (!years.includes(batch.year)) {
        setYears((prev) => Array.from(new Set([batch.year, ...prev])).sort((a, b) => b - a));
      }
      onPendingCountChange?.(getOfflineQueue().length);
      showToast(
        queuedOffline
          ? trPair(lang, 'Đã lưu ngoại tuyến', 'ບັນທຶກແບບອອບໄລນ໌ແລ້ວ')
          : trPair(lang, 'Đã lưu', 'ບັນທຶກແລ້ວ')
      );
    } catch (err) {
      showToast(err.message);
      throw err;
    }
  }

  async function handleDeleteBatch(id) {
    try {
      await deleteBatchWithOfflineSupport(id);
      setBatches((prev) => {
        const next = prev.filter((b) => b.id !== id);
        onBatchesLoaded?.(next);
        return next;
      });
      onPendingCountChange?.(getOfflineQueue().length);
      showToast(trPair(lang, 'Đã xóa', 'ລຶບແລ້ວ'));
    } catch (err) {
      showToast(err.message);
    }
  }

  function openCreateModal() {
    setEditingBatch(null);
    setEditorTab(0);
    setEditorOpen(true);
  }

  function openEditModal(batch, tab = null) {
    setEditingBatch(batch);
    setEditorTab(tab);
    setEditorOpen(true);
  }

  function handlePrintSheet() {
    setExportOpen(false);
    setViewMode('sheet');
    setTimeout(() => window.print(), 150);
  }

  const yearBatches = useMemo(
    () =>
      batches.filter(
        (b) => selectedYear === 'all' || Number(b.year) === Number(selectedYear)
      ),
    [batches, selectedYear]
  );

  const stats = useMemo(() => {
    let completed = 0;
    let active = 0;
    for (const b of yearBatches) {
      const info = analyzeBatch(b);
      if (b.status === 'completed' || !info.nextField) completed++;
      else active++;
    }
    return { total: yearBatches.length, active, completed };
  }, [yearBatches]);

  const filteredBatches = useMemo(() => {
    return yearBatches.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (searchQuery.trim() !== '') {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${b.batch_code || ''} ${b.location || ''} ${b.notes || ''} ${b.start_date || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [yearBatches, statusFilter, searchQuery]);

  return (
    <>
      {/* Single Unified Control Row */}
      <div className="no-print flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center bg-zinc-200/60 p-1 rounded-xl text-xs">
            {[
              { id: 'active', label: lang === 'lo' ? 'ກຳລັງໝັກ' : 'Đang ủ', count: stats.active },
              { id: 'all', label: lang === 'lo' ? 'ທັງໝົດ' : 'Tất cả', count: stats.total },
              { id: 'completed', label: lang === 'lo' ? 'ສຳເລັດ' : 'Hoàn tất', count: stats.completed },
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-medium transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                    active ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`text-[11px] font-mono ${active ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <PinSelect
            value={selectedYear}
            onChange={(val) => setSelectedYear(val === 'all' ? 'all' : Number(val))}
            align="right"
            minMenuWidth={136}
            className="shrink-0"
            buttonClassName="px-3 py-2 text-xs font-medium min-w-[82px]"
            options={[
              ...years.map((y) => ({ value: y, label: String(y) })),
              { value: 'all', label: lang === 'lo' ? 'ທັງໝົດ' : 'Tất cả' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap ml-auto">
          <div className="relative w-40 sm:w-48 hidden sm:block">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={trPair(lang, 'Lọc mẻ, ô ủ...', 'ຄົ້ນຫາ...')}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-zinc-200/90 text-xs outline-none focus:border-zinc-900"
            />
          </div>

          {effectiveViewMode === 'sheet' && (
            <button
              type="button"
              onClick={() => setPadTo20((v) => !v)}
              className={`hidden lg:inline-flex items-center px-3 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                padTo20
                  ? 'bg-white border-zinc-300 text-zinc-800'
                  : 'bg-zinc-100 border-transparent text-zinc-500'
              }`}
            >
              {padTo20 ? '20 dòng' : `${filteredBatches.length} dòng`}
            </button>
          )}

          {/* Desktop-only View Switcher */}
          <div className="hidden lg:inline-flex items-center bg-zinc-200/60 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                viewMode === 'cards' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{tr(lang, 'viewCards')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                viewMode === 'sheet' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>{tr(lang, 'viewSheet')}</span>
            </button>
          </div>

          <div className="hidden lg:flex items-center gap-2 pl-1">
            {canExport && (
              <button
                type="button"
                onClick={() => setExportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-zinc-200/90 hover:border-zinc-300 text-zinc-800 text-xs font-medium shadow-2xs transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                {tr(lang, 'exportExcel')}
              </button>
            )}

            {canCreate && (
              <button
                type="button"
                onClick={openCreateModal}
                className="pin-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(lang, 'newBatch')}
              </button>
            )}
          </div>
        </div>
      </div>

      {effectiveViewMode === 'cards' ? (
        <MobileCardsView
          batches={filteredBatches}
          lang={lang}
          user={user}
          onEditBatch={openEditModal}
          onQuickSaveBatch={handleSaveBatch}
        />
      ) : (
        <FormSheetView
          batches={filteredBatches}
          year={selectedYear}
          formNo={formNo}
          moldFormat={moldFormat}
          padTo20={padTo20}
          onEditBatch={openEditModal}
        />
      )}

      {/* Module-Scoped Mobile Floating Dock (ONLY rendered when inside Compost F1!) */}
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

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="pin-btn-primary flex-1 min-w-0 h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="truncate">{lang === 'lo' ? 'ເພີ່ມກອງຝຸ່ນ' : 'Tạo mẻ ủ mới'}</span>
          </button>
        )}

        {canExport && (
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="flex flex-col items-center justify-center px-2.5 py-1 text-zinc-700 text-[10px] font-medium cursor-pointer shrink-0 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="mt-0.5">Excel</span>
          </button>
        )}
      </nav>

      <BatchEditorModal
        open={editorOpen}
        batch={editingBatch}
        allBatches={batches}
        initialTab={editorTab}
        lang={lang}
        user={user}
        canDelete={canDelete}
        canEditLocked={canEditLocked}
        onClose={() => setEditorOpen(false)}
        onSave={handleSaveBatch}
        onDelete={handleDeleteBatch}
      />

      <ExportModal
        open={exportOpen}
        lang={lang}
        year={selectedYear}
        years={years}
        formNo={formNo}
        onChangeFormNo={setFormNo}
        moldFormat={moldFormat}
        onChangeMoldFormat={setMoldFormat}
        onClose={() => setExportOpen(false)}
        onPrintPreview={handlePrintSheet}
      />
    </>
  );
}

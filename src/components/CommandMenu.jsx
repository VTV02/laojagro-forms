import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Building2,
  FileText,
  Globe,
  CornerDownLeft,
  ArrowUpRight,
  Layers,
  Smartphone,
} from 'lucide-react';
import { trPair } from '../i18n';
import { formatShortDate } from '../utils/compostWorkflow';
import { hasFormModule } from '../modules/registry';

export default function CommandMenu({
  open,
  lang,
  departments,
  forms,
  batches = [],
  canUseActiveForm = false,
  activeForm = null,
  onClose,
  onOpenHub,
  onSelectForm,
  onCreateInActiveForm,
  onExportActiveForm,
  onEditBatch,
  onSwitchLang,
  onOpenPwa,
}) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const items = useMemo(() => {
    const list = [
      {
        id: 'act-hub',
        group: trPair(lang, 'Điều hướng', 'ການນຳທາງ'),
        icon: Building2,
        title: trPair(lang, 'Danh mục Phòng ban & Biểu mẫu', 'ລາຍການພະແນກ & ແບບຟອມ'),
        subtitle: trPair(lang, 'Chuyển đổi phòng ban hoặc mở biểu mẫu khác', 'ປ່ຽນພະແນກ ຫຼື ເລືອກແບບຟອມ'),
        onSelect: () => {
          onOpenHub();
          onClose();
        },
      },
      ...(onOpenPwa
        ? [
            {
              id: 'act-pwa',
              group: trPair(lang, 'Điều hướng', 'ການນຳທາງ'),
              icon: Smartphone,
              title: trPair(lang, 'Cài ứng dụng lên điện thoại (Offline)', 'ຕິດຕັ້ງແອັບໃສ່ໂທລະສັບ'),
              subtitle: 'iOS Safari · Android Chrome PWA',
              onSelect: () => {
                onClose();
                onOpenPwa();
              },
            },
          ]
        : []),
      ...forms.filter((f) => hasFormModule(f.module_key)).map((f) => {
        const dept = departments.find((d) => d.id === f.department_id);
        return {
          id: `form-${f.id}`,
          group: trPair(lang, 'Biểu mẫu điện tử', 'ແບບຟອມອີເລັກໂທຣນິກ'),
          icon: FileText,
          badge: f.form_code,
          title: trPair(lang, f.title_vi, f.title_lo),
          subtitle: dept ? `${dept.code} · ${trPair(lang, dept.name_vi, dept.name_lo)}` : '',
          onSelect: () => {
            onSelectForm(f);
            onClose();
          },
        };
      }),
    ];

    // Only show module-specific actions when user has access to that active form!
    if (canUseActiveForm && activeForm?.module_key === 'compost_f1') {
      list.push(
        {
          id: 'act-new',
          group: trPair(lang, 'Thao tác nhanh', 'ຄຳສັ່ງດ່ວນ'),
          icon: Plus,
          title: trPair(lang, `Tạo mẻ ủ phân mới (${activeForm.form_code})`, `ເພີ່ມກອງຝຸ່ນໃໝ່ (${activeForm.form_code})`),
          subtitle: activeForm.title_vi,
          onSelect: () => {
            onCreateInActiveForm?.();
            onClose();
          },
        },
        {
          id: 'act-export',
          group: trPair(lang, 'Thao tác nhanh', 'ຄຳສັ່ງດ່ວນ'),
          icon: FileSpreadsheet,
          title: trPair(lang, 'Xuất file Excel chuẩn mẫu (.xlsx)', 'ສົ່ງອອກຟາຍ Excel (.xlsx)'),
          subtitle: `${activeForm.form_code} · A4 Landscape`,
          onSelect: () => {
            onExportActiveForm?.();
            onClose();
          },
        }
      );
    }

    if (canUseActiveForm && activeForm?.module_key === 'well_monitor') {
      list.push(
        {
          id: 'act-well-new',
          group: trPair(lang, 'Thao tác nhanh', 'ຄຳສັ່ງດ່ວນ'),
          icon: Plus,
          title: trPair(lang, 'Ghi chỉ số giếng khoan 9h sáng', 'ຈົດເລກໂມງນ້ຳ 9 ໂມງເຊົ້າ'),
          subtitle: activeForm.title_vi,
          onSelect: () => {
            onCreateInActiveForm?.();
            onClose();
          },
        },
        {
          id: 'act-well-export',
          group: trPair(lang, 'Thao tác nhanh', 'ຄຳສັ່ງດ່ວນ'),
          icon: FileSpreadsheet,
          title: trPair(lang, 'Xuất phiếu giếng khoan Excel (.xlsx)', 'ສົ່ງອອກຟາຍ Excel (.xlsx)'),
          subtitle: `${activeForm.form_code} · A4 Landscape`,
          onSelect: () => {
            onExportActiveForm?.();
            onClose();
          },
        }
      );
    }

    list.push({
      id: 'act-lang',
      group: trPair(lang, 'Thao tác nhanh', 'ຄຳສັ່ງດ່ວນ'),
      icon: Globe,
      title: trPair(lang, 'Chuyển đổi ngôn ngữ (Song ngữ / Việt / Lào)', 'ປ່ຽນພາສາ (VI / LO)'),
      subtitle: `Hiện tại: ${lang.toUpperCase()}`,
      onSelect: () => {
        const order = ['both', 'vi', 'lo'];
        const next = order[(order.indexOf(lang) + 1) % order.length];
        onSwitchLang(next);
        onClose();
      },
    });

    if (canUseActiveForm && batches.length > 0) {
      for (let idx = 0; idx < Math.min(25, batches.length); idx++) {
        const b = batches[idx];
        list.push({
          id: `batch-${b.id}`,
          group: trPair(lang, 'Mẻ ủ phân (G-LJ-TC-08-F1)', 'ກອງຝຸ່ນ (G-LJ-TC-08-F1)'),
          icon: Layers,
          badge: `#${idx + 1}`,
          title: `${b.batch_code || `Mẻ #${idx + 1}`} ${b.location ? `— ${b.location}` : ''}`,
          subtitle: `${trPair(lang, 'Ngày ủ', 'ວັນທີໝັກ')}: ${formatShortDate(b.start_date)}`,
          onSelect: () => {
            onEditBatch?.(b);
            onClose();
          },
        });
      }
    }

    if (!query.trim()) return list;
    const q = query.trim().toLowerCase();
    return list.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        (it.subtitle && it.subtitle.toLowerCase().includes(q)) ||
        (it.badge && it.badge.toLowerCase().includes(q))
    );
  }, [lang, departments, forms, batches, canUseActiveForm, activeForm, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[selectedIdx]) {
        e.preventDefault();
        items[selectedIdx].onSelect();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, selectedIdx, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      onClick={onClose}
      style={{ paddingTop: 'max(10vh, calc(env(safe-area-inset-top) + 1rem))' }}
      className="fixed inset-0 z-[60] bg-zinc-950/40 backdrop-blur-xs flex items-start justify-center px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white rounded-2xl border border-zinc-200/90 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.18)] overflow-hidden animate-pin-in"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-zinc-100">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={trPair(
              lang,
              'Tìm biểu mẫu, phòng ban hoặc lệnh nhanh...',
              'ຄົ້ນຫາແບບຟອມ, ພະແນກ ຫຼື ຄຳສັ່ງດ່ວນ...'
            )}
            className="flex-1 bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 outline-none"
          />
          <kbd className="px-2 py-0.5 text-[10px] font-mono font-medium text-zinc-400 bg-zinc-100 rounded-md border border-zinc-200">
            ESC
          </kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              {trPair(lang, 'Không tìm thấy kết quả phù hợp', 'ບໍ່ພົບຜົນການຄົ້ນຫາ')}
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              const prevGroup = idx > 0 ? items[idx - 1].group : null;

              return (
                <React.Fragment key={item.id}>
                  {item.group !== prevGroup && (
                    <div className="px-2.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={item.onSelect}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${
                      active ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0 transition ${
                          active
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-zinc-50 text-zinc-500 border-zinc-200/80'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium truncate">{item.title}</span>
                          {item.badge && (
                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-200/70 text-zinc-700 font-mono text-[10px] font-semibold shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        {item.subtitle && (
                          <div className="text-xs text-zinc-400 truncate">{item.subtitle}</div>
                        )}
                      </div>
                    </div>

                    {active ? (
                      <CornerDownLeft className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    ) : (
                      <ArrowUpRight className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    )}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-zinc-50/80 border-t border-zinc-100 flex items-center justify-between text-[11px] text-zinc-400">
          <span>↑↓ {trPair(lang, 'Di chuyển', 'ເລື່ອນ')} · Enter {trPair(lang, 'Mở', 'ເປີດ')}</span>
          <span className="font-mono">Lao-Jagro</span>
        </div>
      </div>
    </div>,
    document.body
  );
}

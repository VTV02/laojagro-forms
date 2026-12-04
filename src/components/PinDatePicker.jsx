import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X, Lock } from 'lucide-react';
import { trPair } from '../i18n';
import { todayIso, offsetIsoDate } from '../utils/compostWorkflow';

const MONTHS_VI = [
  'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
  'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
];

const MONTHS_LO = [
  'ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ',
  'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ',
];

const WEEKDAYS_VI = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WEEKDAYS_LO = ['ຈ', 'ອ', 'ພ', 'ພຫ', 'ສ', 'ສ', 'ອາ'];

function parseIso(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
}

function toIso(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatDisplay(iso) {
  const p = parseIso(iso);
  if (!p) return '';
  return `${String(p.d).padStart(2, '0')}/${String(p.m + 1).padStart(2, '0')}/${p.y}`;
}

function buildCalendarGrid(year, month) {
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();

  const cells = [];
  for (let i = startOffset - 1; i >= 0; i--) {
    const prevDate = new Date(year, month - 1, prevMonthDays - i);
    cells.push({
      iso: toIso(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
      day: prevDate.getDate(),
      inMonth: false,
    });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      iso: toIso(year, month, d),
      day: d,
      inMonth: true,
    });
  }
  let nextDay = 1;
  while (cells.length < 42) {
    const nextDate = new Date(year, month + 1, nextDay++);
    cells.push({
      iso: toIso(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
      day: nextDate.getDate(),
      inMonth: false,
    });
  }
  return cells;
}

export default function PinDatePicker({
  value,
  onChange,
  lang = 'vi',
  placeholder,
  allowClear = true,
  compact = false,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const parsed = parseIso(value) || parseIso(todayIso());
  const [viewYear, setViewYear] = useState(parsed.y);
  const [viewMonth, setViewMonth] = useState(parsed.m);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  function computePosition() {
    if (!triggerRef.current || window.innerWidth < 640) {
      setCoords(null);
      return;
    }
    const rect = triggerRef.current.getBoundingClientRect();
    const popW = 296;
    const popH = 340;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popH ? rect.bottom + 8 : Math.max(12, rect.top - popH - 8);
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - popW - 12);
    setCoords({ top, left });
  }

  useEffect(() => {
    if (!open) return;
    const p = parseIso(value) || parseIso(todayIso());
    setViewYear(p.y);
    setViewMonth(p.m);
    computePosition();

    function onKey(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onClickOutside(e) {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        popoverRef.current &&
        !popoverRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', computePosition);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', computePosition);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [open, value]);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function selectDate(iso) {
    onChange(iso);
    setOpen(false);
  }

  const today = todayIso();
  const yesterday = offsetIsoDate(-1);
  const cells = buildCalendarGrid(viewYear, viewMonth);
  const monthLabel =
    lang === 'lo'
      ? `${MONTHS_LO[viewMonth]} ${viewYear}`
      : `${MONTHS_VI[viewMonth]}, ${viewYear}`;
  const weekdays = lang === 'lo' ? WEEKDAYS_LO : WEEKDAYS_VI;

  const popoverNode = open
    ? createPortal(
        <>
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[80] bg-zinc-950/20 backdrop-blur-[1px] sm:bg-transparent sm:backdrop-blur-none"
          />
          <div
            ref={popoverRef}
            style={coords ? { top: `${coords.top}px`, left: `${coords.left}px` } : undefined}
            className={`fixed z-[90] w-[296px] bg-white rounded-2xl border border-zinc-200/90 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.2)] p-3.5 animate-pin-in select-none ${
              coords ? '' : 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2'
            }`}
          >
            {/* Month Header */}
            <div className="flex items-center justify-between mb-3 px-0.5">
              <div className="text-sm font-semibold text-zinc-950 tracking-tight">
                {monthLabel}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={prevMonth}
                  className="w-7 h-7 rounded-lg border border-zinc-200/80 hover:bg-zinc-100 flex items-center justify-center text-zinc-600 transition cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={nextMonth}
                  className="w-7 h-7 rounded-lg border border-zinc-200/80 hover:bg-zinc-100 flex items-center justify-center text-zinc-600 transition cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 mb-1">
              {weekdays.map((wd, idx) => (
                <div
                  key={idx}
                  className="h-7 flex items-center justify-center text-[11px] font-medium text-zinc-400"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((cell) => {
                const isSelected = value === cell.iso;
                const isToday = cell.iso === today;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => selectDate(cell.iso)}
                    className={`h-8 w-full rounded-xl text-xs font-mono flex flex-col items-center justify-center relative transition cursor-pointer ${
                      isSelected
                        ? 'bg-zinc-900 text-white font-semibold shadow-2xs'
                        : cell.inMonth
                        ? isToday
                          ? 'bg-zinc-100 text-zinc-950 font-semibold hover:bg-zinc-200/80'
                          : 'text-zinc-800 hover:bg-zinc-100'
                        : 'text-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    <span>{cell.day}</span>
                    {isToday && !isSelected && (
                      <span className="w-1 h-1 rounded-full bg-zinc-900 absolute bottom-1" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Footer Quick Actions */}
            <div className="mt-3 pt-2.5 border-t border-zinc-100 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => selectDate(today)}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-medium transition cursor-pointer"
                >
                  {trPair(lang, 'Hôm nay', 'ມື້ນີ້')}
                </button>
                <button
                  type="button"
                  onClick={() => selectDate(yesterday)}
                  className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700 text-[11px] font-medium transition cursor-pointer"
                >
                  {trPair(lang, 'Hôm qua', 'ມື້ວານ')}
                </button>
              </div>

              {allowClear && (
                <button
                  type="button"
                  onClick={() => selectDate('')}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                >
                  {trPair(lang, 'Xóa', 'ລຶບ')}
                </button>
              )}
            </div>
          </div>
        </>,
        document.body
      )
    : null;

  return (
    <div ref={triggerRef} className="relative">
      <div
        onClick={() => !disabled && setOpen((o) => !o)}
        className={`w-full rounded-xl flex items-center justify-between gap-2 select-none border ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
        } ${
          disabled
            ? 'bg-zinc-100/80 border-zinc-200 text-zinc-500 cursor-not-allowed'
            : `pin-input cursor-pointer ${open ? 'border-zinc-900 ring-2 ring-zinc-900/5' : ''}`
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <CalendarIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span
            className={`font-mono truncate ${
              value
                ? disabled
                  ? 'text-zinc-500 font-medium'
                  : 'text-zinc-900 font-medium'
                : 'text-zinc-400 font-sans'
            }`}
          >
            {value ? formatDisplay(value) : placeholder || trPair(lang, 'Chọn ngày...', 'ເລືອກວັນທີ...')}
          </span>
        </span>

        {disabled ? (
          <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        ) : (
          allowClear &&
          value && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )
        )}
      </div>
      {!disabled && popoverNode}
    </div>
  );
}

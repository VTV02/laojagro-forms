import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { trPair } from '../i18n';

const MONTHS_SHORT_VI = [
  'Th 1', 'Th 2', 'Th 3', 'Th 4',
  'Th 5', 'Th 6', 'Th 7', 'Th 8',
  'Th 9', 'Th 10', 'Th 11', 'Th 12',
];

const MONTHS_SHORT_LO = [
  'ມ.ກ.', 'ກ.ພ.', 'ມ.ນ.', 'ມ.ສ.',
  'ພ.ພ.', 'ມ.ຖ.', 'ກ.ລ.', 'ສ.ຫ.',
  'ກ.ຍ.', 'ຕ.ລ.', 'ພ.ຈ.', 'ທ.ວ.',
];

function parseYm(ym) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1 };
  }
  return { y: Number(m[1]), m: Number(m[2]) };
}

function toYm(y, m) {
  return `${y}-${String(m).padStart(2, '0')}`;
}

function shiftYm(ym, delta) {
  const { y, m } = parseYm(ym);
  const d = new Date(y, m - 1 + delta, 1);
  return toYm(d.getFullYear(), d.getMonth() + 1);
}

function getCurrentYm() {
  const now = new Date();
  return toYm(now.getFullYear(), now.getMonth() + 1);
}

/**
 * Pin UI Month Picker (exact visual sibling of PinDatePicker).
 * Replaces ugly native browser `<input type="month">` popups.
 */
export default function PinMonthPicker({ value, onChange, lang = 'both' }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const parsed = parseYm(value);
  const [viewYear, setViewYear] = useState(parsed.y);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  function computePosition() {
    if (!triggerRef.current || window.innerWidth < 640) {
      setCoords(null);
      return;
    }
    const rect = triggerRef.current.getBoundingClientRect();
    const popW = 272;
    const popH = 264;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popH ? rect.bottom + 8 : Math.max(12, rect.top - popH - 8);
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - popW - 12);
    setCoords({ top, left });
  }

  useEffect(() => {
    if (!open) return;
    setViewYear(parseYm(value).y);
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

  function selectYm(nextYm) {
    onChange(nextYm);
    setOpen(false);
  }

  const currentYm = getCurrentYm();
  const prevCurrentYm = shiftYm(currentYm, -1);
  const monthNames = lang === 'lo' ? MONTHS_SHORT_LO : MONTHS_SHORT_VI;
  const displayLabel =
    lang === 'lo'
      ? `ເດືອນ ${String(parsed.m).padStart(2, '0')}/${parsed.y}`
      : `Tháng ${String(parsed.m).padStart(2, '0')}/${parsed.y}`;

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
            className={`fixed z-[90] w-[272px] bg-white rounded-2xl border border-zinc-200/90 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.2)] p-3.5 animate-pin-in select-none ${
              coords ? '' : 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2'
            }`}
          >
            {/* Year Header */}
            <div className="flex items-center justify-between mb-3 px-0.5">
              <div className="text-sm font-semibold font-mono text-zinc-950 tracking-tight tabular-nums">
                {viewYear}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y - 1)}
                  className="w-7 h-7 rounded-lg border border-zinc-200/80 hover:bg-zinc-100 flex items-center justify-center text-zinc-600 transition cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y + 1)}
                  className="w-7 h-7 rounded-lg border border-zinc-200/80 hover:bg-zinc-100 flex items-center justify-center text-zinc-600 transition cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 4x3 Month Grid */}
            <div className="grid grid-cols-3 gap-1.5">
              {monthNames.map((label, idx) => {
                const ym = toYm(viewYear, idx + 1);
                const isSelected = value === ym;
                const isCurrent = ym === currentYm;
                return (
                  <button
                    key={ym}
                    type="button"
                    onClick={() => selectYm(ym)}
                    className={`h-9 rounded-xl text-xs font-medium relative flex items-center justify-center transition cursor-pointer ${
                      isSelected
                        ? 'bg-zinc-900 text-white font-semibold shadow-2xs'
                        : isCurrent
                        ? 'bg-zinc-100 text-zinc-950 font-semibold hover:bg-zinc-200/80'
                        : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <span>{label}</span>
                    {isCurrent && !isSelected && (
                      <span className="w-1 h-1 rounded-full bg-zinc-900 absolute bottom-1" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Footer Quick Actions */}
            <div className="mt-3 pt-2.5 border-t border-zinc-100 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => selectYm(currentYm)}
                className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-medium transition cursor-pointer"
              >
                {trPair(lang, 'Tháng này', 'ເດືອນນີ້')}
              </button>
              <button
                type="button"
                onClick={() => selectYm(prevCurrentYm)}
                className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700 text-[11px] font-medium transition cursor-pointer"
              >
                {trPair(lang, 'Tháng trước', 'ເດືອນກ່ອນ')}
              </button>
            </div>
          </div>
        </>,
        document.body
      )
    : null;

  return (
    <div ref={triggerRef} className="inline-flex items-center bg-white border border-zinc-200/90 rounded-xl p-0.5 shadow-2xs select-none">
      <button
        type="button"
        onClick={() => onChange(shiftYm(value, -1))}
        className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 transition cursor-pointer"
        title={trPair(lang, 'Tháng trước', 'ເດືອນກ່ອນ')}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
          open ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-900 hover:bg-zinc-50'
        }`}
      >
        <CalendarIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        <span className="font-mono tabular-nums">{displayLabel}</span>
      </button>

      <button
        type="button"
        onClick={() => onChange(shiftYm(value, 1))}
        className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 transition cursor-pointer"
        title={trPair(lang, 'Tháng sau', 'ເດືອນຖັດໄປ')}
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      {popoverNode}
    </div>
  );
}

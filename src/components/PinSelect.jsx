import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';

/**
 * PinSelect — Custom Pin UI dropdown replacing native browser/mobile <select> popups.
 * Uses React Portal to document.body so it never clips inside modals or scrolling bars.
 */
export default function PinSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Chọn...',
  disabled = false,
  className = '',
  buttonClassName = '',
  align = 'left', // 'left' | 'right'
  minMenuWidth = 148,
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const selected = options.find((opt) => String(opt.value) === String(value));

  function updatePosition() {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = Math.max(rect.width, minMenuWidth);
    const estHeight = Math.min(280, options.length * 42 + 16);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const openUp = spaceBelow < estHeight && rect.top > estHeight;

    let left = align === 'right' ? rect.right - menuWidth : rect.left;
    left = Math.max(10, Math.min(left, window.innerWidth - menuWidth - 10));
    const top = openUp
      ? Math.max(10, rect.top - estHeight - 6)
      : Math.min(window.innerHeight - estHeight - 10, rect.bottom + 6);

    setCoords({ top, left, width: menuWidth });
  }

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e) {
      if (
        triggerRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    }
    function handleKey(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    function handleReposition() {
      updatePosition();
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  function handleSelect(opt) {
    onChange(opt.value);
    setOpen(false);
  }

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border text-left transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
          open
            ? 'border-zinc-900 ring-3 ring-zinc-900/5'
            : 'border-zinc-200/90 hover:border-zinc-300'
        } ${buttonClassName}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          {selected?.dotClass && (
            <span className={`w-2 h-2 rounded-full shrink-0 ${selected.dotClass}`} />
          )}
          <span className={`truncate ${selected ? 'text-zinc-900' : 'text-zinc-400'}`}>
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-zinc-700' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            className="fixed z-[90] bg-white rounded-2xl border border-zinc-200/90 shadow-xl py-1.5 max-h-[280px] overflow-y-auto animate-pin-in"
          >
            {options.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => handleSelect(opt)}
                  className={`w-full px-3 py-2.5 sm:py-2 text-left text-xs sm:text-[13px] flex items-center justify-between gap-2 transition cursor-pointer ${
                    isSelected
                      ? 'bg-zinc-100/90 text-zinc-950 font-semibold'
                      : 'text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    {opt.dotClass && (
                      <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`} />
                    )}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-zinc-900 shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}

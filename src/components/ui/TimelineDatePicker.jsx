import React, { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

function toYMD(dateObj) {
  if (!dateObj) return '';
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DatePickerTrigger = forwardRef(({ id, value, onClick, onMouseDownCapture, className, ariaLabel, isOpen }, ref) => (
  <button
    id={id}
    type="button"
    ref={ref}
    onClick={onClick}
    onMouseDownCapture={onMouseDownCapture}
    aria-label={ariaLabel}
    aria-expanded={isOpen}
    className={`timeline-dp-trigger inline-flex items-center justify-between gap-2 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 shadow-sm hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500 focus-visible:border-yellow-500 transition-colors cursor-pointer whitespace-nowrap ${className || ''}`}
  >
    <span className="tabular-nums">{value}</span>
    <Calendar className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
  </button>
));

DatePickerTrigger.displayName = 'DatePickerTrigger';

export function TimelineDatePicker({
  id,
  label = 'Timeline Date',
  selected,
  onChange,
  availableDates = [],
  popperPlacement = 'bottom-start',
  stacked = false,
  className = '',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const wasOpenOnMouseDownRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        document.getElementById(id)?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, id]);

  const sortedAscending = useMemo(() => {
    if (!availableDates || availableDates.length === 0) return [];
    const seen = new Map();
    availableDates.forEach((d) => {
      seen.set(toYMD(d), d);
    });
    return Array.from(seen.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, dateObj]) => dateObj);
  }, [availableDates]);

  const currentYMD = toYMD(selected);
  const { prevDate, nextDate } = useMemo(() => {
    if (sortedAscending.length === 0) return { prevDate: null, nextDate: null };
    let prev = null;
    let next = null;
    for (const d of sortedAscending) {
      const ymd = toYMD(d);
      if (ymd < currentYMD) prev = d;
      else if (ymd > currentYMD && !next) next = d;
    }
    return { prevDate: prev, nextDate: next };
  }, [sortedAscending, currentYMD]);

  return (
    <div
      className={`flex ${stacked ? 'flex-col items-start gap-1.5' : 'flex-wrap items-center gap-2 sm:gap-3'} ${className}`}
    >
      <label
        htmlFor={id}
        className="text-xs font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap"
      >
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        {sortedAscending.length > 0 && (
          <button
            type="button"
            onClick={() => prevDate && onChange(prevDate)}
            disabled={!prevDate}
            aria-label="Previous recorded date"
            title="Previous recorded date"
            className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
        <div className="shrink-0 w-36 leading-none">
          <DatePicker
            open={isOpen}
            outsideClickIgnoreClass="timeline-dp-trigger"
            onClickOutside={(e) => {
              const triggerEl = document.getElementById(id);
              if (triggerEl && e?.target && triggerEl.contains(e.target)) return;
              setIsOpen(false);
            }}
            onInputClick={() => {
              if (wasOpenOnMouseDownRef.current) {
                wasOpenOnMouseDownRef.current = false;
                setIsOpen(false);
                return;
              }
              setIsOpen((prev) => !prev);
            }}
            selected={selected}
            onChange={(d) => {
              if (d) onChange(d);
              setIsOpen(false);
            }}
            includeDates={availableDates.length > 0 ? availableDates : undefined}
            dateFormat="yyyy-MM-dd"
            popperPlacement={popperPlacement}
            customInput={
              <DatePickerTrigger
                id={id}
                isOpen={isOpen}
                onMouseDownCapture={() => {
                  wasOpenOnMouseDownRef.current = isOpen;
                }}
                ariaLabel={`${label}: ${currentYMD}. Open calendar selector`}
                className="w-36"
              />
            }
          />
        </div>
        {sortedAscending.length > 0 && (
          <button
            type="button"
            onClick={() => nextDate && onChange(nextDate)}
            disabled={!nextDate}
            aria-label="Next recorded date"
            title="Next recorded date"
            className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

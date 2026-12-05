import React from 'react';

export function StatCard({
  label,
  value,
  subtext,
  icon,
  iconClassName = 'bg-slate-100 text-slate-700',
  topBarClassName,
  valueClassName = 'text-slate-900',
  centered = false,
  className = '',
}) {
  if (centered) {
    return (
      <div
        className={`bg-white p-5 md:p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-between relative overflow-hidden ${className}`}
      >
        {topBarClassName && <div className={`absolute top-0 inset-x-0 h-1 ${topBarClassName}`} />}
        <span className="text-xs sm:text-sm font-bold text-slate-600 uppercase tracking-widest mb-2 text-center">
          {label}
        </span>
        <span
          className={`text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight tabular-nums whitespace-nowrap ${valueClassName}`}
        >
          {value}
        </span>
        {subtext && <span className="text-xs text-slate-600 mt-1 tabular-nums">{subtext}</span>}
      </div>
    );
  }

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex items-center gap-3.5 ${className}`}
    >
      {icon && <div className={`p-2.5 rounded-lg shrink-0 ${iconClassName}`}>{icon}</div>}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-slate-600 uppercase tracking-wider truncate">
          {label}
        </p>
        <p className={`text-xl font-bold tracking-tight tabular-nums truncate ${valueClassName}`}>
          {value}
        </p>
        {subtext && <p className="text-xs text-slate-600 mt-0.5 tabular-nums truncate">{subtext}</p>}
      </div>
    </div>
  );
}

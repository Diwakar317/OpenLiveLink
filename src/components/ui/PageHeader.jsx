import React from 'react';

export function PageHeader({ title, subtitle, actions, className = '' }) {
  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${className}`}
    >
      <div className="min-w-0">
        <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight truncate">
          {title}
        </h1>
        {subtitle && <p className="text-xs sm:text-sm text-slate-600 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

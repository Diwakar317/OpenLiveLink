import React from 'react';
import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';

export function StatusFeedback({
  type = 'empty',
  title,
  message,
  actionLabel,
  onAction,
  compact = false,
  className = '',
}) {
  const padding = compact ? 'p-6' : 'p-10';

  if (type === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`bg-white rounded-xl border border-slate-200 shadow-sm ${padding} flex flex-col items-center justify-center gap-2.5 text-center ${className}`}
      >
        <Loader2 className="w-6 h-6 text-yellow-500 animate-spin" aria-hidden="true" />
        <p className="text-sm font-medium text-slate-600">{message || 'Loading...'}</p>
      </div>
    );
  }

  if (type === 'error') {
    return (
      <div
        role="alert"
        className={`bg-red-50/70 rounded-xl border border-red-200 ${padding} flex flex-col items-center justify-center gap-3 text-center ${className}`}
      >
        <div className="p-2 rounded-full bg-red-100 text-red-600">
          <AlertCircle className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1 max-w-md">
          {title && <p className="text-sm font-bold text-slate-900">{title}</p>}
          <p className="text-sm text-red-700">{message || 'Something went wrong while loading data.'}</p>
        </div>
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold shadow-sm cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            {actionLabel || 'Retry'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm ${padding} flex flex-col items-center justify-center gap-3 text-center ${className}`}
    >
      <div className="p-2.5 rounded-full bg-slate-100 text-slate-500">
        <Inbox className="w-5 h-5" aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-md">
        {title && <p className="text-sm font-bold text-slate-800">{title}</p>}
        <p className="text-sm text-slate-600">{message || 'No data recorded.'}</p>
      </div>
      {onAction && actionLabel && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-900 border border-yellow-500/40 text-xs font-bold shadow-sm cursor-pointer transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

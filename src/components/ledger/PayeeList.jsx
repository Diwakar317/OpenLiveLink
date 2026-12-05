import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { StatusFeedback } from '../ui/StatusFeedback';
import { formatCurrency, formatLedgerDate } from '../../utils/ledgerFormatters';

function getGroupStableKey(group) {
  if (group.originalKeys && group.originalKeys.length > 0) {
    return group.originalKeys.join('|');
  }
  return group.name;
}

export function PayeeList({
  loading,
  paginatedData,
  filterType,
  sortConfig,
  onSort,
  onSelectGroup,
}) {
  const getSortIcon = (key) => {
    if (sortConfig.key !== key) {
      return (
        <ArrowUpDown
          className="w-3.5 h-3.5 text-slate-400 opacity-50 group-hover:opacity-90 transition-opacity shrink-0"
          aria-hidden="true"
        />
      );
    }
    if (sortConfig.direction === 'desc') {
      return <ArrowDown className="w-3.5 h-3.5 text-yellow-700 shrink-0" aria-hidden="true" />;
    }
    return <ArrowUp className="w-3.5 h-3.5 text-yellow-700 shrink-0" aria-hidden="true" />;
  };

  const getAriaSort = (key) => {
    if (sortConfig.key !== key) return 'none';
    return sortConfig.direction === 'asc' ? 'ascending' : 'descending';
  };

  return (
    <div className="flex-1 overflow-x-auto min-h-[55vh]">
      {/* Desktop Table View */}
      <table className="w-full text-left text-sm hidden md:table table-fixed">
        <thead className="bg-slate-50 text-slate-600 font-bold text-xs uppercase tracking-wider sticky top-0 shadow-sm z-10">
          <tr>
            <th aria-sort={getAriaSort('alpha')} className="w-2/5 px-4 py-3 border-b border-slate-200 group">
              <button
                type="button"
                onClick={() => onSort('alpha')}
                className="inline-flex items-center gap-1.5 uppercase font-bold text-slate-600 hover:text-slate-900 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-yellow-500"
              >
                Payee {getSortIcon('alpha')}
              </button>
            </th>
            <th aria-sort={getAriaSort('recent')} className="w-1/5 px-4 py-3 border-b border-slate-200 group">
              <button
                type="button"
                onClick={() => onSort('recent')}
                className="inline-flex items-center gap-1.5 uppercase font-bold text-slate-600 hover:text-slate-900 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-yellow-500"
              >
                Last Transacted {getSortIcon('recent')}
              </button>
            </th>
            <th
              aria-sort={getAriaSort('debit')}
              className="w-1/5 px-4 py-3 border-b border-slate-200 text-right group"
            >
              <button
                type="button"
                onClick={() => onSort('debit')}
                className="inline-flex items-center justify-end gap-1.5 uppercase font-bold text-slate-600 hover:text-slate-900 cursor-pointer ml-auto rounded focus-visible:outline-2 focus-visible:outline-yellow-500"
              >
                Total Debit {getSortIcon('debit')}
              </button>
            </th>
            <th
              aria-sort={getAriaSort('credit')}
              className="w-1/5 px-4 py-3 border-b border-slate-200 text-right group"
            >
              <button
                type="button"
                onClick={() => onSort('credit')}
                className="inline-flex items-center justify-end gap-1.5 uppercase font-bold text-slate-600 hover:text-slate-900 cursor-pointer ml-auto rounded focus-visible:outline-2 focus-visible:outline-yellow-500"
              >
                Total Credit {getSortIcon('credit')}
              </button>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <tr key={i} className="animate-pulse">
                <td className="px-4 py-3.5">
                  <div className="h-4 bg-slate-200 rounded w-1/2" />
                </td>
                <td className="px-4 py-3.5">
                  <div className="h-4 bg-slate-200 rounded w-1/3" />
                </td>
                <td className="px-4 py-3.5">
                  <div className="h-4 bg-slate-200 rounded w-1/4 ml-auto" />
                </td>
                <td className="px-4 py-3.5">
                  <div className="h-4 bg-slate-200 rounded w-1/4 ml-auto" />
                </td>
              </tr>
            ))
          ) : paginatedData.length === 0 ? (
            <tr>
              <td colSpan={4} className="p-10">
                <StatusFeedback
                  type="empty"
                  compact
                  title="No payees found"
                  message="Try adjusting your search query, transaction type, or date filter."
                  className="border-0 shadow-none"
                />
              </td>
            </tr>
          ) : (
            paginatedData.map((group) => {
              const groupKey = getGroupStableKey(group);
              return (
                <tr
                  key={groupKey}
                  onClick={() => onSelectGroup(group)}
                  className="cursor-pointer hover:bg-yellow-50/50 transition-colors group"
                >
                  <td className="px-4 py-3 overflow-hidden">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectGroup(group);
                      }}
                      className="w-full text-left font-bold text-slate-900 group-hover:text-yellow-800 transition-colors truncate rounded focus-visible:outline-2 focus-visible:outline-yellow-500 cursor-pointer"
                      title={group.name}
                    >
                      {group.name}
                    </button>
                    {group.identifiers && group.identifiers.length > 0 && (
                      <p
                        className="text-xs text-slate-600 font-mono mt-0.5 truncate"
                        title={group.identifiers[0]}
                      >
                        {group.identifiers[0]}{' '}
                        {group.identifiers.length > 1
                          ? `+${group.identifiers.length - 1} more`
                          : ''}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700 font-medium whitespace-nowrap">
                    {formatLedgerDate(group.lastTransactionDate)}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-red-600 whitespace-nowrap tabular-nums">
                    {group.totalPaid > 0 && filterType !== 'credit'
                      ? formatCurrency(group.totalPaid)
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-emerald-700 whitespace-nowrap tabular-nums">
                    {group.totalReceived > 0 && filterType !== 'debit'
                      ? formatCurrency(group.totalReceived)
                      : '—'}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      {/* Mobile Card View */}
      <div className="block md:hidden divide-y divide-slate-200">
        {loading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="p-4 animate-pulse">
              <div className="h-4 bg-slate-200 rounded w-1/2 mb-2" />
              <div className="h-12 bg-slate-200 rounded w-full" />
            </div>
          ))
        ) : paginatedData.length === 0 ? (
          <StatusFeedback
            type="empty"
            compact
            title="No payees found"
            message="Try adjusting your search query, transaction type, or date filter."
            className="border-0 shadow-none"
          />
        ) : (
          paginatedData.map((group) => {
            const groupKey = getGroupStableKey(group);
            return (
              <button
                key={groupKey}
                type="button"
                onClick={() => onSelectGroup(group)}
                className="w-full text-left p-4 hover:bg-yellow-50/40 active:bg-yellow-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-yellow-500 transition-colors"
              >
                <div className="flex justify-between items-start gap-2 mb-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-900 leading-tight truncate">{group.name}</p>
                    {group.identifiers && group.identifiers.length > 0 && (
                      <p className="text-xs text-slate-600 font-mono mt-1 truncate">
                        {group.identifiers[0]}{' '}
                        {group.identifiers.length > 1 ? `+${group.identifiers.length - 1}` : ''}
                      </p>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 font-medium whitespace-nowrap bg-slate-100 px-2 py-1 rounded shrink-0">
                    {formatLedgerDate(group.lastTransactionDate)}
                  </p>
                </div>
                <div className="flex justify-between items-center bg-slate-50 rounded-lg p-2.5 border border-slate-200/80">
                  <div className="flex-1 text-center border-r border-slate-200">
                    <p className="text-[11px] text-slate-600 font-bold tracking-wider mb-0.5">DEBIT</p>
                    <p
                      className={`font-bold text-sm tabular-nums ${
                        group.totalPaid > 0 && filterType !== 'credit'
                          ? 'text-red-600'
                          : 'text-slate-400'
                      }`}
                    >
                      {group.totalPaid > 0 && filterType !== 'credit'
                        ? formatCurrency(group.totalPaid)
                        : '—'}
                    </p>
                  </div>
                  <div className="flex-1 text-center">
                    <p className="text-[11px] text-slate-600 font-bold tracking-wider mb-0.5">CREDIT</p>
                    <p
                      className={`font-bold text-sm tabular-nums ${
                        group.totalReceived > 0 && filterType !== 'debit'
                          ? 'text-emerald-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {group.totalReceived > 0 && filterType !== 'debit'
                        ? formatCurrency(group.totalReceived)
                        : '—'}
                    </p>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

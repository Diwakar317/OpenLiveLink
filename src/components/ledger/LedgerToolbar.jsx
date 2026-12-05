import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';

function toLocalYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function LedgerToolbar({
  search,
  onSearchChange,
  startDate,
  endDate,
  appliedStartDate,
  appliedEndDate,
  onStartDateChange,
  onEndDateChange,
  onApplyDateFilter,
  onClearDateFilter,
  onApplyPreset,
  filterType,
  onFilterTypeChange,
  sortConfig,
  onMobileSortChange,
  page,
  totalPages,
  onPageChange,
}) {
  const dateFilterDirty = startDate !== appliedStartDate || endDate !== appliedEndDate;

  const presets = useMemo(() => {
    const now = new Date();
    const today = toLocalYMD(now);
    const monthStart = toLocalYMD(new Date(now.getFullYear(), now.getMonth(), 1));
    const last30Start = toLocalYMD(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const fyStart = `${fyStartYear}-04-01`;

    return [
      { id: 'all', label: 'All Dates', start: '', end: '' },
      { id: 'month', label: 'This Month', start: monthStart, end: today },
      { id: '30d', label: 'Last 30d', start: last30Start, end: today },
      { id: 'fy', label: 'FY', start: fyStart, end: today },
    ];
  }, []);

  return (
    <div className="p-3 md:p-4 border-b border-slate-200 bg-slate-50 flex flex-col gap-3">
      {/* Top Row: Search */}
      <div className="flex w-full">
        <div className="relative flex-grow">
          <label htmlFor="ledger-search" className="sr-only">
            Search payees
          </label>
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="ledger-search"
            name="ledgerSearch"
            type="text"
            placeholder="Search payees or UPI / account ID..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full h-10 pl-9 pr-9 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-yellow-500 focus:ring-2 focus:ring-yellow-400/30 bg-white"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Date Presets */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick date ranges">
        {presets.map((preset) => {
          const isActive = appliedStartDate === preset.start && appliedEndDate === preset.end;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset.start, preset.end)}
              aria-pressed={isActive}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer border ${
                isActive
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Bottom Row: Custom Date Range, Filters & Top Pagination */}
      <div className="flex flex-col lg:flex-row gap-3 w-full items-start lg:items-center">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 shadow-sm w-full lg:w-auto">
          <label htmlFor="ledger-from-date" className="text-xs text-slate-600 font-bold px-1 uppercase">
            From
          </label>
          <input
            id="ledger-from-date"
            name="fromDate"
            type="date"
            value={startDate}
            onChange={(e) => onStartDateChange(e.target.value)}
            className="text-sm text-slate-800 outline-none bg-transparent cursor-pointer flex-grow sm:flex-grow-0 w-full sm:w-auto"
          />
          <span className="hidden sm:block text-xs text-slate-300" aria-hidden="true">
            |
          </span>
          <div className="w-full sm:hidden border-t border-slate-100 my-1" />
          <label htmlFor="ledger-to-date" className="text-xs text-slate-600 font-bold px-1 uppercase">
            To
          </label>
          <input
            id="ledger-to-date"
            name="toDate"
            type="date"
            value={endDate}
            onChange={(e) => onEndDateChange(e.target.value)}
            className="text-sm text-slate-800 outline-none bg-transparent cursor-pointer flex-grow sm:flex-grow-0 w-full sm:w-auto"
          />

          <div className="flex items-center gap-2 w-full sm:w-auto mt-1 sm:mt-0">
            <button
              type="button"
              onClick={onApplyDateFilter}
              disabled={!dateFilterDirty}
              className={`flex-1 sm:flex-none h-8 px-3 rounded-md text-xs font-bold transition-colors shadow-sm ${
                !dateFilterDirty
                  ? 'bg-slate-100 text-slate-500 cursor-not-allowed'
                  : 'bg-yellow-400 hover:bg-yellow-300 text-slate-900 border border-yellow-500/40 cursor-pointer'
              }`}
            >
              Apply
            </button>

            {(appliedStartDate || appliedEndDate) && (
              <button
                type="button"
                onClick={onClearDateFilter}
                aria-label="Clear date filter"
                title="Clear Date Filter"
                className="shrink-0 h-8 w-8 inline-flex items-center justify-center rounded-md bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="flex gap-2.5 w-full lg:w-auto">
          <label htmlFor="ledger-filter-type" className="sr-only">
            Filter by transaction type
          </label>
          <select
            id="ledger-filter-type"
            name="filterType"
            value={filterType}
            onChange={(e) => onFilterTypeChange(e.target.value)}
            className="h-9 flex-1 lg:flex-none px-3 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 cursor-pointer bg-white shadow-sm"
          >
            <option value="all">All Types</option>
            <option value="debit">Debit Only</option>
            <option value="credit">Credit Only</option>
          </select>

          <label htmlFor="ledger-mobile-sort" className="sr-only">
            Sort payees
          </label>
          <select
            id="ledger-mobile-sort"
            name="mobileSort"
            value={`${sortConfig.key}-${sortConfig.direction}`}
            onChange={(e) => {
              const [k, d] = e.target.value.split('-');
              onMobileSortChange({ key: k, direction: d });
            }}
            className="h-9 flex-1 px-3 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 cursor-pointer bg-white shadow-sm md:hidden"
          >
            <option value="volume-desc">Sort by Volume</option>
            <option value="debit-desc">Highest Debit</option>
            <option value="credit-desc">Highest Credit</option>
            <option value="recent-desc">Most Recent</option>
            <option value="alpha-asc">Alphabetical (A-Z)</option>
          </select>
        </div>

        {/* Top Pagination (Desktop only) */}
        <div className="hidden xl:flex items-center bg-white border border-slate-300 rounded-lg shadow-sm ml-auto">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page === 1}
            aria-label="Previous page"
            title="Previous Page"
            className="h-9 w-9 inline-flex items-center justify-center border-r border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-700 rounded-l-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="px-3 text-xs font-bold text-slate-700 whitespace-nowrap tabular-nums">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            disabled={page === totalPages}
            aria-label="Next page"
            title="Next Page"
            className="h-9 w-9 inline-flex items-center justify-center border-l border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-700 rounded-r-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

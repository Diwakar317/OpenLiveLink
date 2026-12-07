import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { ChevronLeft, ChevronRight, Fuel, Clock } from 'lucide-react';
import { PageHeader } from './ui/PageHeader';
import { StatusFeedback } from './ui/StatusFeedback';
import { getCachedValue, setCachedValue } from '../utils/queryCache';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatYMD(year, monthIdx, day) {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatReadableDate(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function DataInsights() {
  const initialDate = useMemo(() => new Date(), []);
  const [view, setView] = useState('fuel'); // 'fuel' | 'hours'
  const [year, setYear] = useState(initialDate.getFullYear());
  const [month, setMonth] = useState(initialDate.getMonth()); // 0-11
  const [availableMonths, setAvailableMonths] = useState(() => [
    {
      year: initialDate.getFullYear(),
      month: initialDate.getMonth(),
      key: `${initialDate.getFullYear()}-${initialDate.getMonth()}`,
      label: `${MONTH_NAMES[initialDate.getMonth()]} ${initialDate.getFullYear()}`,
    },
  ]);
  const [recordsByDate, setRecordsByDate] = useState({});
  const [selectedDate, setSelectedDate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const detailCardRef = useRef(null);
  const requestSeqRef = useRef(0);

  // Fetch oldest date (1 row) to populate available months in the dropdown
  useEffect(() => {
    let cancelled = false;
    const cachedMonths = getCachedValue('insights_available_months');
    if (cachedMonths) {
      setAvailableMonths(cachedMonths);
      return undefined;
    }

    const fetchMonthRange = async () => {
      const { data, error: rangeErr } = await supabase
        .from('machine_daily_insights')
        .select('date')
        .order('date', { ascending: true })
        .limit(1);

      if (cancelled) return;
      if (rangeErr) {
        console.error('Error fetching insight date range:', rangeErr.message);
        return;
      }

      const cur = new Date();
      const curY = cur.getFullYear();
      const curM = cur.getMonth();
      let minY = curY;
      let minM = curM;

      if (data?.[0]?.date) {
        const [oy, om] = data[0].date.split('-').map(Number);
        minY = oy;
        minM = om - 1;
      }

      const list = [];
      let y = curY;
      let m = curM;
      while (y > minY || (y === minY && m >= minM)) {
        list.push({
          year: y,
          month: m,
          key: `${y}-${m}`,
          label: `${MONTH_NAMES[m]} ${y}`,
        });
        if (m === 0) {
          y--;
          m = 11;
        } else {
          m--;
        }
      }
      if (list.length > 0) {
        setCachedValue('insights_available_months', list);
        setAvailableMonths(list);
      }
    };

    fetchMonthRange();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchMonthInsights = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    setSelectedDate(null);
    const startStr = formatYMD(year, month, 1);
    const lastDay = new Date(year, month + 1, 0).getDate();
    const endStr = formatYMD(year, month, lastDay);

    const { data, error: fetchError } = await supabase
      .from('machine_daily_insights')
      .select('*')
      .gte('date', startStr)
      .lte('date', endStr)
      .order('date', { ascending: true });

    if (reqId !== requestSeqRef.current) return;

    if (fetchError) {
      console.error('Error fetching insights:', fetchError.message);
      setError(`Could not load insights for ${MONTH_NAMES[month]} ${year}.`);
      setRecordsByDate({});
    } else {
      const map = {};
      (data || []).forEach((row) => {
        map[row.date] = row;
      });
      setRecordsByDate(map);

      const dates = Object.keys(map).sort();
      setSelectedDate(dates.length > 0 ? dates[dates.length - 1] : null);
    }
    setLoading(false);
  }, [year, month]);

  useEffect(() => {
    fetchMonthInsights();
  }, [fetchMonthInsights]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ empty: true, key: `pad-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = formatYMD(year, month, d);
      cells.push({
        empty: false,
        day: d,
        dateStr,
        record: recordsByDate[dateStr] || null,
      });
    }
    return cells;
  }, [year, month, recordsByDate]);

  const monthTotals = useMemo(() => {
    const rows = Object.values(recordsByDate);
    const totalFuel = rows.reduce((sum, r) => sum + (Number(r.fuel_used_liters) || 0), 0);
    const totalOp = rows.reduce((sum, r) => sum + (Number(r.operating_hours) || 0), 0);
    const totalWork = rows.reduce((sum, r) => sum + (Number(r.working_hours) || 0), 0);
    const totalIdle = rows.reduce((sum, r) => sum + (Number(r.idle_hours) || 0), 0);
    const avgRate = totalOp > 0 ? totalFuel / totalOp : 0;
    return { totalFuel, totalOp, totalWork, totalIdle, avgRate, activeDays: rows.length };
  }, [recordsByDate]);

  const currentKey = `${year}-${month}`;
  const currentIdx = availableMonths.findIndex((m) => m.key === currentKey);
  const canPrev = currentIdx >= 0 && currentIdx < availableMonths.length - 1;
  const canNext = currentIdx > 0;

  const prevMonth = () => {
    if (!canPrev) return;
    const target = availableMonths[currentIdx + 1];
    setYear(target.year);
    setMonth(target.month);
  };

  const nextMonth = () => {
    if (!canNext) return;
    const target = availableMonths[currentIdx - 1];
    setYear(target.year);
    setMonth(target.month);
  };

  const selectedRecord = !loading && !error && selectedDate ? recordsByDate[selectedDate] : null;
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  const handleSelectDay = (dateStr) => {
    setSelectedDate(dateStr);
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      requestAnimationFrame(() => {
        detailCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-2.5 sm:p-4 md:p-6 w-full">
      <div className="max-w-6xl mx-auto space-y-3 md:space-y-4">
        <PageHeader
          title="Data Insights"
          subtitle="Monthly fuel efficiency & engine operating calendar"
          actions={
            <div className="grid grid-cols-2 sm:flex gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setView('fuel')}
                aria-pressed={view === 'fuel'}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  view === 'fuel'
                    ? 'bg-yellow-400 text-slate-900 font-bold shadow-sm border border-yellow-500/40'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Fuel className="w-3.5 h-3.5" aria-hidden="true" />
                Fuel
              </button>
              <button
                type="button"
                onClick={() => setView('hours')}
                aria-pressed={view === 'hours'}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  view === 'hours'
                    ? 'bg-yellow-400 text-slate-900 font-bold shadow-sm border border-yellow-500/40'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                Engine Hours
              </button>
            </div>
          }
        />

        {/* Month Switcher & Summary Bar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={prevMonth}
              disabled={!canPrev}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <label htmlFor="insights-month-select" className="sr-only">
              Select Month
            </label>
            <select
              id="insights-month-select"
              name="insightsMonth"
              value={currentKey}
              onChange={(e) => {
                const [y, m] = e.target.value.split('-').map(Number);
                setYear(y);
                setMonth(m);
              }}
              className="h-9 bg-white border border-slate-300 rounded-lg px-3 text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-yellow-500 cursor-pointer"
              aria-label="Select month"
            >
              {availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={nextMonth}
              disabled={!canNext}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {!loading && !error && (
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              {view === 'fuel' ? (
                <>
                  <span className="px-2.5 py-1 rounded-md bg-purple-50 text-purple-800 font-bold border border-purple-200">
                    {monthTotals.totalFuel.toFixed(1)} L
                  </span>
                  <span className="text-slate-600 font-medium">
                    Avg: <strong className="text-slate-900">{monthTotals.avgRate.toFixed(2)} L/hr</strong>
                  </span>
                </>
              ) : (
                <>
                  <abbr
                    title="Operating Hours"
                    className="no-underline px-2 py-1 rounded-md bg-yellow-50 text-yellow-800 font-bold border border-yellow-200"
                  >
                    Op: {monthTotals.totalOp.toFixed(1)}h
                  </abbr>
                  <abbr
                    title="Working Hours"
                    className="no-underline px-2 py-1 rounded-md bg-emerald-50 text-emerald-800 font-bold border border-emerald-200"
                  >
                    Wk: {monthTotals.totalWork.toFixed(1)}h
                  </abbr>
                  <abbr
                    title="Engine Idle Hours"
                    className="no-underline px-2 py-1 rounded-md bg-slate-100 text-slate-700 font-bold border border-slate-200"
                  >
                    Id: {monthTotals.totalIdle.toFixed(1)}h
                  </abbr>
                </>
              )}
            </div>
          )}
        </div>

        {/* 7-Column Calendar Grid */}
        {error ? (
          <StatusFeedback
            type="error"
            title="Unable to load insights"
            message={error}
            actionLabel="Retry"
            onAction={fetchMonthInsights}
          />
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 text-center py-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>
                  <span className="sm:hidden">{d[0]}</span>
                  <span className="hidden sm:inline">{d}</span>
                </div>
              ))}
            </div>

            {loading ? (
              <StatusFeedback
                type="loading"
                message="Loading calendar insights..."
                className="border-0 shadow-none rounded-none"
              />
            ) : (
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
                {calendarCells.map((cell) => {
                  if (cell.empty) {
                    return <div key={cell.key} className="min-h-[68px] sm:min-h-[88px] bg-slate-50/70" />;
                  }

                  const r = cell.record;
                  const isSelected = selectedDate === cell.dateStr;
                  const isToday = cell.dateStr === todayStr;

                  const dayAriaLabel = r
                    ? `${formatReadableDate(cell.dateStr)}: ${Number(r.fuel_used_liters).toFixed(1)} liters fuel, ${Number(r.operating_hours).toFixed(1)} operating hours`
                    : `${formatReadableDate(cell.dateStr)}: No data recorded`;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      disabled={!r}
                      aria-label={dayAriaLabel}
                      aria-pressed={r ? isSelected : undefined}
                      onClick={() => r && handleSelectDay(cell.dateStr)}
                      className={`min-h-[68px] sm:min-h-[88px] p-1.5 sm:p-2 text-left flex flex-col justify-between transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-yellow-500 ${
                        r
                          ? 'cursor-pointer hover:bg-yellow-50/70'
                          : 'cursor-default bg-slate-50/40 text-slate-400'
                      } ${isSelected ? 'ring-2 ring-inset ring-yellow-500 bg-yellow-50/80' : ''}`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs font-bold tabular-nums ${
                            isToday
                              ? 'text-yellow-700'
                              : r
                              ? 'text-slate-800'
                              : 'text-slate-500'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {isToday && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-yellow-500"
                            aria-label="Today"
                          />
                        )}
                      </div>

                      {r ? (
                        view === 'fuel' ? (
                          <div className="mt-1 space-y-0.5 tabular-nums">
                            <div className="text-xs sm:text-sm font-bold text-purple-800 leading-tight">
                              <span className="sm:hidden">{Math.round(r.fuel_used_liters)}L</span>
                              <span className="hidden sm:inline">
                                {Number(r.fuel_used_liters).toFixed(1)} L
                              </span>
                            </div>
                            <div className="hidden sm:block text-xs text-slate-600">
                              {Number(r.avg_fuel_consumption).toFixed(2)} L/hr
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1 space-y-0.5 text-[11px] leading-tight tabular-nums font-bold">
                            <div className="flex justify-between text-yellow-800">
                              <span className="hidden sm:inline font-medium text-slate-600">Op</span>
                              <span>{Number(r.operating_hours).toFixed(1)}h</span>
                            </div>
                            <div className="flex justify-between text-emerald-700">
                              <span className="hidden sm:inline font-medium text-slate-600">Wk</span>
                              <span>{Number(r.working_hours).toFixed(1)}h</span>
                            </div>
                            <div className="hidden sm:flex justify-between text-slate-600">
                              <span className="font-medium text-slate-500">Id</span>
                              <span>{Number(r.idle_hours).toFixed(1)}h</span>
                            </div>
                          </div>
                        )
                      ) : (
                        <div className="text-xs text-slate-400" aria-hidden="true">
                          —
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Selected Day Detail Card */}
        {selectedRecord ? (
          <div
            ref={detailCardRef}
            className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="text-sm font-bold text-slate-900">
                {formatReadableDate(selectedRecord.date)}
              </span>
              <span className="text-xs sm:text-sm font-bold text-purple-800 tabular-nums">
                Fuel Used: {Number(selectedRecord.fuel_used_liters).toFixed(2)} Ltrs
                <span className="text-slate-600 font-medium ml-2">
                  ({Number(selectedRecord.avg_fuel_consumption).toFixed(2)} Ltrs/Hr)
                </span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="p-2.5 rounded-lg bg-yellow-50 border border-yellow-200">
                <div className="text-[11px] font-semibold text-slate-700">Operating Hrs</div>
                <div className="text-base sm:text-lg font-bold text-yellow-800">
                  {Number(selectedRecord.operating_hours).toFixed(2)}h
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-[11px] font-semibold text-slate-700">Working Hrs</div>
                <div className="text-base sm:text-lg font-bold text-emerald-800">
                  {Number(selectedRecord.working_hours).toFixed(2)}h
                </div>
                <div className="text-xs text-slate-600">
                  {Number(selectedRecord.working_perct).toFixed(1)}%
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-700">Engine Idle Hrs</div>
                <div className="text-base sm:text-lg font-bold text-slate-800">
                  {Number(selectedRecord.idle_hours).toFixed(2)}h
                </div>
                <div className="text-xs text-slate-600">
                  {Number(selectedRecord.idle_perct).toFixed(1)}%
                </div>
              </div>
            </div>
          </div>
        ) : !loading && !error && monthTotals.activeDays === 0 ? (
          <StatusFeedback
            type="empty"
            compact
            message={`No Data Insights recorded for ${MONTH_NAMES[month]} ${year}.`}
          />
        ) : null}
      </div>
    </div>
  );
}

export default DataInsights;

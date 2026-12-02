import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import { ChevronLeft, ChevronRight, Fuel, Clock } from 'lucide-react';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatYMD(year, monthIdx, day) {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function DataInsights() {
  const now = new Date();
  const [view, setView] = useState('fuel'); // 'fuel' | 'hours'
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-11
  const [recordsByDate, setRecordsByDate] = useState({});
  const [selectedDate, setSelectedDate] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchMonthInsights = async () => {
      setLoading(true);
      const startStr = formatYMD(year, month, 1);
      const lastDay = new Date(year, month + 1, 0).getDate();
      const endStr = formatYMD(year, month, lastDay);

      const { data, error } = await supabase
        .from('machine_daily_insights')
        .select('*')
        .gte('date', startStr)
        .lte('date', endStr)
        .order('date', { ascending: true });

      if (error) {
        console.error('Error fetching insights:', error.message);
        setRecordsByDate({});
      } else {
        const map = {};
        (data || []).forEach((row) => {
          map[row.date] = row;
        });
        setRecordsByDate(map);

        // Auto-select the latest day with data in this month
        const dates = Object.keys(map).sort();
        setSelectedDate(dates.length > 0 ? dates[dates.length - 1] : null);
      }
      setLoading(false);
    };

    fetchMonthInsights();
  }, [year, month]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(year, month, 1).getDay(); // 0=Sun..6=Sat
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

  const prevMonth = () => {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const selectedRecord = selectedDate ? recordsByDate[selectedDate] : null;
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-2.5 sm:p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-3 md:space-y-4">
        {/* Sub-Nav inside Data Insights: Fuel | Engine Hours */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="grid grid-cols-2 sm:flex gap-1.5 bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => setView('fuel')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                view === 'fuel'
                  ? 'bg-yellow-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Fuel className="w-3.5 h-3.5" />
              Fuel
            </button>
            <button
              onClick={() => setView('hours')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                view === 'hours'
                  ? 'bg-yellow-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Engine Hours
            </button>
          </div>

          {/* Month Switcher + Summary Totals */}
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
            <div className="flex items-center gap-1.5">
              <button
                onClick={prevMonth}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-bold text-slate-900 min-w-[120px] text-center">
                {MONTH_NAMES[month]} {year}
              </span>
              <button
                onClick={nextMonth}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
              {view === 'fuel' ? (
                <>
                  <span className="px-2 py-1 rounded-md bg-purple-50 text-purple-700 font-bold border border-purple-100">
                    {monthTotals.totalFuel.toFixed(1)} L
                  </span>
                  <span className="text-slate-500 font-medium">
                    Avg: <strong className="text-slate-800">{monthTotals.avgRate.toFixed(2)} L/hr</strong>
                  </span>
                </>
              ) : (
                <>
                  <span className="px-2 py-1 rounded-md bg-yellow-50 text-yellow-700 font-bold border border-yellow-200">
                    Op: {monthTotals.totalOp.toFixed(1)}h
                  </span>
                  <span className="px-2 py-1 rounded-md bg-green-50 text-green-700 font-bold border border-green-200">
                    Wk: {monthTotals.totalWork.toFixed(1)}h
                  </span>
                  <span className="px-2 py-1 rounded-md bg-slate-100 text-slate-600 font-bold border border-slate-200">
                    Id: {monthTotals.totalIdle.toFixed(1)}h
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 7-Column Calendar Grid */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-[11px] sm:text-xs font-bold text-slate-500 text-center py-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>
                <span className="sm:hidden">{d[0]}</span>
                <span className="hidden sm:inline">{d}</span>
              </div>
            ))}
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500 font-medium">
              Loading calendar insights...
            </div>
          ) : (
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {calendarCells.map((cell) => {
                if (cell.empty) {
                  return <div key={cell.key} className="min-h-[64px] sm:min-h-[88px] bg-slate-50/50" />;
                }

                const r = cell.record;
                const isSelected = selectedDate === cell.dateStr;
                const isToday = cell.dateStr === todayStr;

                return (
                  <button
                    key={cell.dateStr}
                    onClick={() => r && setSelectedDate(cell.dateStr)}
                    className={`min-h-[64px] sm:min-h-[88px] p-1 sm:p-2 text-left flex flex-col justify-between transition-colors ${
                      r ? 'cursor-pointer hover:bg-yellow-50/60' : 'cursor-default opacity-50'
                    } ${isSelected ? 'ring-2 ring-inset ring-yellow-500 bg-yellow-50/70' : ''}`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-[11px] sm:text-xs font-bold ${
                          isToday ? 'text-yellow-600' : 'text-slate-700'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {isToday && (
                        <span className="w-1.5 h-1.5 rounded-full bg-yellow-500" />
                      )}
                    </div>

                    {r ? (
                      view === 'fuel' ? (
                        <div className="mt-1 space-y-0.5 tabular-nums">
                          <div className="text-[11px] sm:text-sm font-bold text-purple-700 leading-tight">
                            <span className="sm:hidden">{Math.round(r.fuel_used_liters)}L</span>
                            <span className="hidden sm:inline">{Number(r.fuel_used_liters).toFixed(1)} L</span>
                          </div>
                          <div className="hidden sm:block text-[11px] text-slate-500">
                            {Number(r.avg_fuel_consumption).toFixed(2)} L/hr
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1 space-y-0.5 text-[9.5px] sm:text-[11px] leading-[1.2] tabular-nums font-semibold">
                          <div className="flex justify-between text-yellow-700">
                            <span className="hidden sm:inline font-normal text-slate-500">Op</span>
                            <span>{Number(r.operating_hours).toFixed(1)}h</span>
                          </div>
                          <div className="flex justify-between text-green-700">
                            <span className="hidden sm:inline font-normal text-slate-500">Wk</span>
                            <span>{Number(r.working_hours).toFixed(1)}h</span>
                          </div>
                          <div className="flex justify-between text-slate-500">
                            <span className="hidden sm:inline font-normal text-slate-400">Id</span>
                            <span>{Number(r.idle_hours).toFixed(1)}h</span>
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="text-[10px] text-slate-300">—</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Day Detail Card (Mobile & Desktop) */}
        {selectedRecord ? (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="text-sm font-bold text-slate-900">
                {selectedRecord.date}
              </span>
              <span className="text-xs sm:text-sm font-bold text-purple-700 tabular-nums">
                Fuel Used: {Number(selectedRecord.fuel_used_liters).toFixed(2)} Ltrs
                <span className="text-slate-500 font-normal ml-2">
                  ({Number(selectedRecord.avg_fuel_consumption).toFixed(2)} Ltrs/Hr)
                </span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="p-2.5 rounded-lg bg-yellow-50 border border-yellow-100">
                <div className="text-[11px] font-semibold text-slate-500">Operating Hrs</div>
                <div className="text-base sm:text-lg font-bold text-yellow-700">
                  {Number(selectedRecord.operating_hours).toFixed(2)}h
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-green-50 border border-green-100">
                <div className="text-[11px] font-semibold text-slate-500">Working Hrs</div>
                <div className="text-base sm:text-lg font-bold text-green-700">
                  {Number(selectedRecord.working_hours).toFixed(2)}h
                </div>
                <div className="text-[10px] text-slate-500">
                  {Number(selectedRecord.working_perct).toFixed(1)}%
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-500">Engine Idle Hrs</div>
                <div className="text-base sm:text-lg font-bold text-slate-700">
                  {Number(selectedRecord.idle_hours).toFixed(2)}h
                </div>
                <div className="text-[10px] text-slate-500">
                  {Number(selectedRecord.idle_perct).toFixed(1)}%
                </div>
              </div>
            </div>
          </div>
        ) : !loading && monthTotals.activeDays === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            No Data Insights recorded for {MONTH_NAMES[month]} {year}.
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default DataInsights;

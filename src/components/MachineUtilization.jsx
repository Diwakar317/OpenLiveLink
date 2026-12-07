import { memo, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '../supabaseClient';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Brush,
} from 'recharts';
import { Clock, Fuel, TrendingDown } from 'lucide-react';
import { PageHeader } from './ui/PageHeader';
import { StatCard } from './ui/StatCard';
import { StatusFeedback } from './ui/StatusFeedback';
import { TimelineDatePicker } from './ui/TimelineDatePicker';
import { fetchAllPaginated, getCachedValue, setCachedValue } from '../utils/queryCache';

function formatMinutes(totalMins) {
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hrs}h ${mins}m`;
}

function buildEngineSegments(timelineObj) {
  if (!timelineObj || Object.keys(timelineObj).length === 0) return [];
  const segments = [];
  let currentStart = 0;
  let currentState = null;

  for (let m = 0; m < 1440; m++) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    const val = timelineObj[`${hh}:${mm}`] ?? 'h';

    if (currentState === null) {
      currentStart = m;
      currentState = val;
    } else if (val !== currentState) {
      segments.push({ start: currentStart, end: m, state: currentState });
      currentStart = m;
      currentState = val;
    }
  }
  if (currentState !== null) {
    segments.push({ start: currentStart, end: 1440, state: currentState });
  }
  return segments;
}

function formatMinuteOfDay(min) {
  const clamped = Math.max(0, Math.min(1439, min));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

const EngineTimelineChart = memo(function EngineTimelineChart({ segments }) {
  const [hoverMinute, setHoverMinute] = useState(null);
  const barRef = useRef(null);
  const lastInputTypeRef = useRef('mouse');

  const setMinuteCursor = useCallback(
    (min) => {
      const clamped = Math.max(0, Math.min(1439, min));
      const seg = segments.find((s) => clamped >= s.start && clamped < s.end);
      const state =
        seg?.state === '1' ? 'Engine ON' : seg?.state === '0' ? 'Engine OFF' : 'No Data';
      setHoverMinute({
        min: clamped,
        time: formatMinuteOfDay(clamped),
        state,
        ratio: clamped / 1440,
      });
    },
    [segments]
  );

  const inspectClientX = useCallback(
    (clientX) => {
      const el = barRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
      setMinuteCursor(Math.floor(ratio * 1440));
    },
    [setMinuteCursor]
  );

  // Dismiss touch-pinned cursor when tapping anywhere outside the Engine Chart bar
  useEffect(() => {
    if (!hoverMinute || lastInputTypeRef.current !== 'touch') return undefined;
    const handleDocPointerDown = (e) => {
      if (barRef.current && !barRef.current.contains(e.target)) {
        setHoverMinute(null);
      }
    };
    document.addEventListener('pointerdown', handleDocPointerDown);
    return () => document.removeEventListener('pointerdown', handleDocPointerDown);
  }, [hoverMinute]);

  const handleScrubberKeyDown = (e) => {
    const step = e.shiftKey ? 60 : 15;
    const currentMin = hoverMinute ? hoverMinute.min : 0;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setMinuteCursor(hoverMinute ? currentMin + step : 0);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setMinuteCursor(hoverMinute ? currentMin - step : 0);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setMinuteCursor(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setMinuteCursor(1439);
    } else if (e.key === 'Escape') {
      setHoverMinute(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 md:p-5 space-y-3">
      {/* Fixed-height header row prevents vertical layout jumps on mobile taps */}
      <div className="flex items-center justify-between gap-2 min-h-[28px]">
        <h2 className="text-sm md:text-base font-bold text-slate-900">Engine Chart</h2>
        {hoverMinute ? (
          <span
            aria-live="polite"
            className="font-mono text-xs font-semibold text-slate-900 bg-slate-100 px-2.5 py-1 rounded border border-slate-200 tabular-nums whitespace-nowrap"
          >
            {hoverMinute.time} &middot; {hoverMinute.state}
          </span>
        ) : (
          <span className="text-xs text-slate-500 whitespace-nowrap">
            Tap or drag to inspect
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-yellow-400 inline-block border border-yellow-500/40" />
          Engine On
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#b8b59f] inline-block" />
          Engine Off
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-slate-50 border border-slate-300 inline-block" />
          No Data
        </span>
      </div>

      {segments.length === 0 ? (
        <div className="py-6 text-center text-sm text-slate-600">
          No engine utilization data available from JCB API for this date.
        </div>
      ) : (
        <div className="space-y-1.5 select-none">
          <div
            ref={barRef}
            role="slider"
            tabIndex={0}
            aria-label="24-hour engine runtime scrubber. Use left or right arrow keys to inspect time."
            aria-valuemin={0}
            aria-valuemax={1439}
            aria-valuenow={hoverMinute ? hoverMinute.min : 0}
            aria-valuetext={
              hoverMinute
                ? `${hoverMinute.time}, ${hoverMinute.state}`
                : 'Use arrow keys to inspect timeline'
            }
            onKeyDown={handleScrubberKeyDown}
            onBlur={() => setHoverMinute(null)}
            className="relative w-full h-24 sm:h-16 md:h-14 bg-slate-50 border border-slate-200 rounded-md overflow-hidden cursor-crosshair touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-500"
            onPointerDown={(e) => {
              lastInputTypeRef.current = e.pointerType || 'mouse';
              inspectClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.pointerType === 'touch' && e.buttons === 0) return;
              lastInputTypeRef.current = e.pointerType || 'mouse';
              inspectClientX(e.clientX);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'touch') {
                setHoverMinute(null);
              }
            }}
          >
            {segments.map((seg, i) => {
              if (seg.state === 'h') return null;
              const leftPct = (seg.start / 1440) * 100;
              const widthPct = ((seg.end - seg.start) / 1440) * 100;
              return (
                <div
                  key={i}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-0 bottom-0 ${
                    seg.state === '1' ? 'bg-yellow-400' : 'bg-[#b8b59f]'
                  }`}
                />
              );
            })}
            {hoverMinute && (
              <div
                style={{ left: `${hoverMinute.ratio * 100}%` }}
                className="absolute top-0 bottom-0 w-0.5 bg-slate-900 pointer-events-none"
              />
            )}
          </div>

          {/* Proportional 4-hour ticks spanning 00:00 to 24:00 */}
          <div className="flex justify-between text-[11px] md:text-xs text-slate-600 font-mono px-0.5">
            {[0, 4, 8, 12, 16, 20, 24].map((h) => (
              <span key={h}>{String(h).padStart(2, '0')}:00</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

function MachineUtilization() {
  const [date, setDate] = useState(new Date());
  const [availableDates, setAvailableDates] = useState([]);
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const requestSeqRef = useRef(0);

  const latestAvailableDate = useMemo(() => {
    if (availableDates.length === 0) return null;
    return availableDates.reduce((latest, d) => (d > latest ? d : latest), availableDates[0]);
  }, [availableDates]);

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedValue('utilization_dates');
    if (cached) {
      setAvailableDates(cached);
      return undefined;
    }

    const fetchAvailableDates = async () => {
      try {
        const data = await fetchAllPaginated((from, to) =>
          supabase
            .from('machine_utilization')
            .select('date')
            .order('date', { ascending: false })
            .range(from, to)
        );
        if (cancelled) return;
        const parsed = data.map((row) => {
          const [y, m, d] = row.date.split('-').map(Number);
          return new Date(y, m - 1, d);
        });
        setCachedValue('utilization_dates', parsed);
        setAvailableDates(parsed);
      } catch (err) {
        if (!cancelled) {
          console.error('Error fetching utilization dates:', err);
        }
      }
    };
    fetchAvailableDates();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchUtilizationForDate = useCallback(async (selectedDate) => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    const y = selectedDate.getFullYear();
    const m = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const d = String(selectedDate.getDate()).padStart(2, '0');
    const dateString = `${y}-${m}-${d}`;

    const { data, error: fetchError } = await supabase
      .from('machine_utilization')
      .select('*')
      .eq('date', dateString)
      .maybeSingle();

    if (reqId !== requestSeqRef.current) return;

    if (fetchError) {
      console.error('Error fetching utilization:', fetchError.message);
      setError('Could not load machine utilization data for this date.');
      setRecord(null);
    } else {
      setRecord(data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchUtilizationForDate(date);
  }, [date, fetchUtilizationForDate]);

  const segments = useMemo(() => buildEngineSegments(record?.engine_timeline), [record]);

  const fuelData = useMemo(() => {
    const logs = Array.isArray(record?.fuel_logs) ? record.fuel_logs : [];
    return logs.map((item) => {
      const timePart = (item.transactionTime || '').split(' ')[1] || '';
      const shortTime = timePart.slice(0, 5);
      return {
        time: shortTime,
        fullTime: item.transactionTime,
        fuel: Number(item.fuelPercentage),
      };
    });
  }, [record]);

  const latestFuel = fuelData.length > 0 ? fuelData[fuelData.length - 1].fuel : null;
  const firstFuel = fuelData.length > 0 ? fuelData[0].fuel : null;
  const fuelDelta = firstFuel !== null && latestFuel !== null ? latestFuel - firstFuel : null;

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-3 md:p-6 w-full">
      <div className="max-w-6xl mx-auto space-y-4 md:space-y-6">
        <PageHeader
          title="Machine Utilization"
          subtitle="Engine runtime & fuel level timeline"
          actions={
            <TimelineDatePicker
              id="utilization-timeline-date"
              label="Timeline Date"
              selected={date}
              onChange={(d) => setDate(d)}
              availableDates={availableDates}
              popperPlacement="bottom-end"
            />
          }
        />

        {loading ? (
          <StatusFeedback type="loading" message="Loading utilization data..." />
        ) : error ? (
          <StatusFeedback
            type="error"
            title="Unable to load utilization"
            message={error}
            actionLabel="Retry"
            onAction={() => fetchUtilizationForDate(date)}
          />
        ) : !record ? (
          <StatusFeedback
            type="empty"
            message="No utilization data recorded for this date yet."
            actionLabel={latestAvailableDate ? 'Jump to Latest Recorded Date' : undefined}
            onAction={latestAvailableDate ? () => setDate(latestAvailableDate) : undefined}
          />
        ) : (
          <>
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
              <StatCard
                label="Engine On Time"
                value={segments.length > 0 ? formatMinutes(record.engine_on_minutes || 0) : '—'}
                icon={<Clock className="w-5 h-5" aria-hidden="true" />}
                iconClassName="bg-yellow-100 text-yellow-700"
              />
              <StatCard
                label="Latest Fuel Level"
                value={latestFuel !== null ? `${latestFuel}%` : '—'}
                icon={<Fuel className="w-5 h-5" aria-hidden="true" />}
                iconClassName="bg-purple-100 text-purple-700"
              />
              <StatCard
                label="Fuel Change"
                value={
                  fuelDelta !== null
                    ? fuelDelta > 0
                      ? `+${fuelDelta}%`
                      : `${fuelDelta}%`
                    : '—'
                }
                subtext={fuelDelta !== null ? `(${firstFuel}% → ${latestFuel}%)` : undefined}
                icon={<TrendingDown className="w-5 h-5" aria-hidden="true" />}
                iconClassName="bg-slate-100 text-slate-700"
              />
            </div>

            {/* Engine Chart (24-Hour Horizontal Bar) */}
            <EngineTimelineChart key={record?.date || 'empty'} segments={segments} />

            {/* Fuel Level % Chart */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 md:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm md:text-base font-bold text-slate-900">Fuel Level (%)</h2>
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  {fuelData.length} readings
                </span>
              </div>

              {fuelData.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-600">
                  No fuel readings recorded for this date.
                </div>
              ) : (
                <div className="w-full h-64 md:h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={fuelData}
                      margin={{ top: 10, right: 12, left: -4, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="fuelGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#7e22ce" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="#7e22ce" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#475569' }} minTickGap={24} />
                      <YAxis
                        width={42}
                        domain={[0, 100]}
                        ticks={[0, 20, 40, 60, 80, 100]}
                        tick={{ fontSize: 11, fill: '#475569' }}
                        unit="%"
                      />
                      <Tooltip
                        formatter={(val) => [`${val}%`, 'Fuel Level']}
                        labelFormatter={(label) => `Time: ${label} IST`}
                        contentStyle={{
                          borderRadius: '8px',
                          borderColor: '#e2e8f0',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="fuel"
                        stroke="#7e22ce"
                        strokeWidth={2}
                        fill="url(#fuelGradient)"
                        dot={{ r: 3, fill: '#7e22ce', strokeWidth: 1, stroke: '#fff' }}
                        activeDot={{ r: 5 }}
                      />
                      {fuelData.length > 10 && (
                        <Brush
                          dataKey="time"
                          ariaLabel="Zoom fuel level timeline"
                          height={28}
                          stroke="#94a3b8"
                          travellerWidth={14}
                        />
                      )}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default MachineUtilization;

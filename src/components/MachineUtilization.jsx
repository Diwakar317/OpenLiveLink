import { useState, useEffect, useMemo, forwardRef } from 'react';
import { supabase } from '../supabaseClient';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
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

const DatePickerButton = forwardRef(({ value, onClick, className }, ref) => (
  <button type="button" ref={ref} onClick={onClick} className={`${className} text-left cursor-pointer`}>
    {value}
  </button>
));

function MachineUtilization() {
  const [date, setDate] = useState(new Date());
  const [availableDates, setAvailableDates] = useState([]);
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [hoverMinute, setHoverMinute] = useState(null);

  useEffect(() => {
    const fetchAvailableDates = async () => {
      const { data } = await supabase
        .from('machine_utilization')
        .select('date')
        .order('date', { ascending: false });

      if (data) {
        const parsed = data.map((row) => {
          const [y, m, d] = row.date.split('-').map(Number);
          return new Date(y, m - 1, d);
        });
        setAvailableDates(parsed);
      }
    };
    fetchAvailableDates();
  }, []);

  useEffect(() => {
    const fetchUtilizationForDate = async (selectedDate) => {
      setLoading(true);
      const y = selectedDate.getFullYear();
      const m = String(selectedDate.getMonth() + 1).padStart(2, '0');
      const d = String(selectedDate.getDate()).padStart(2, '0');
      const dateString = `${y}-${m}-${d}`;

      const { data, error } = await supabase
        .from('machine_utilization')
        .select('*')
        .eq('date', dateString)
        .maybeSingle();

      if (error) {
        console.error('Error fetching utilization:', error.message);
        setRecord(null);
      } else {
        setRecord(data);
      }
      setLoading(false);
    };

    fetchUtilizationForDate(date);
    setHoverMinute(null);
  }, [date]);

  const segments = useMemo(
    () => buildEngineSegments(record?.engine_timeline),
    [record]
  );

  const fuelData = useMemo(() => {
    const logs = Array.isArray(record?.fuel_logs) ? record.fuel_logs : [];
    return logs.map((item) => {
      const timePart = (item.transactionTime || '').split(' ')[1] || '';
      const shortTime = timePart.slice(0, 5); // HH:MM
      return {
        time: shortTime,
        fullTime: item.transactionTime,
        fuel: Number(item.fuelPercentage),
      };
    });
  }, [record]);

  const latestFuel = fuelData.length > 0 ? fuelData[fuelData.length - 1].fuel : null;
  const firstFuel = fuelData.length > 0 ? fuelData[0].fuel : null;
  const fuelDelta =
    firstFuel !== null && latestFuel !== null ? latestFuel - firstFuel : null;

  const inspectMinute = (clientX, rect) => {
    const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
    const min = Math.floor(ratio * 1440);
    const hh = String(Math.floor(min / 60)).padStart(2, '0');
    const mm = String(min % 60).padStart(2, '0');
    const seg = segments.find((s) => min >= s.start && min < s.end);
    const state = seg?.state === '1' ? 'Engine ON' : seg?.state === '0' ? 'Engine OFF' : 'No Data';
    setHoverMinute({ time: `${hh}:${mm}`, state, ratio });
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-3 md:p-6">
      <div className="max-w-6xl mx-auto space-y-4 md:space-y-6">
        {/* Header & DatePicker (mirrors FleetDashboard) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base md:text-lg font-bold text-slate-900">
              Machine Utilization
            </h2>
            <p className="text-xs text-slate-500">
              Engine runtime & fuel level timeline
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
              Timeline Date
            </label>
            <DatePicker
              selected={date}
              onChange={(d) => d && setDate(d)}
              includeDates={availableDates.length > 0 ? availableDates : undefined}
              dateFormat="yyyy-MM-dd"
              customInput={<DatePickerButton className="border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-yellow-500 shadow-sm w-36" />}
            />
          </div>
        </div>

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 font-medium">
            Loading utilization data...
          </div>
        ) : !record ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 font-medium">
            No utilization data recorded for this date yet.
          </div>
        ) : (
          <>
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-yellow-100 text-yellow-700">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Engine On Time
                  </div>
                  <div className="text-xl font-bold text-slate-900 tabular-nums">
                    {segments.length > 0 ? formatMinutes(record.engine_on_minutes || 0) : '—'}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-purple-100 text-purple-700">
                  <Fuel className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Latest Fuel Level
                  </div>
                  <div className="text-xl font-bold text-slate-900 tabular-nums">
                    {latestFuel !== null ? `${latestFuel}%` : '—'}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700">
                  <TrendingDown className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Fuel Change
                  </div>
                  <div className="text-xl font-bold text-slate-900 tabular-nums">
                    {fuelDelta !== null ? (
                      <>
                        {fuelDelta > 0 ? `+${fuelDelta}%` : `${fuelDelta}%`}
                        <span className="text-xs font-normal text-slate-500 ml-1.5">
                          ({firstFuel}% → {latestFuel}%)
                        </span>
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Engine Chart (24-Hour Horizontal Bar) */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 md:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm md:text-base font-bold text-slate-800">
                  Engine Chart
                </h3>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-yellow-400 inline-block border border-yellow-500/40" />
                    Engine On
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-[#b8b59f] inline-block" />
                    Engine Off
                  </span>
                  {hoverMinute && (
                    <span className="font-mono font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                      {hoverMinute.time} · {hoverMinute.state}
                    </span>
                  )}
                </div>
              </div>

              {segments.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-500">
                  No engine utilization data available from JCB API for this date.
                </div>
              ) : (
                <div className="space-y-1.5">
                <div
                  className="relative w-full h-24 sm:h-16 md:h-14 bg-slate-50 border border-slate-200 rounded-md overflow-hidden cursor-crosshair touch-none"
                  onMouseMove={(e) => inspectMinute(e.clientX, e.currentTarget.getBoundingClientRect())}
                  onTouchStart={(e) => {
                    if (e.touches[0]) inspectMinute(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
                  }}
                  onTouchMove={(e) => {
                    if (e.touches[0]) inspectMinute(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
                  }}
                  onMouseLeave={() => setHoverMinute(null)}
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

                {/* Hour Labels (every 3h on mobile, every 2h on desktop) */}
                <div className="flex justify-between text-[10px] md:text-xs text-slate-500 font-mono px-0.5">
                  {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
                    <span key={h}>{String(h === 24 ? 23 : h).padStart(2, '0')}:00</span>
                  ))}
                </div>
                </div>
              )}
            </div>

            {/* Fuel Level % Chart */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 md:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm md:text-base font-bold text-slate-800">
                  Fuel Level (%)
                </h3>
                <span className="text-xs text-slate-500">
                  {fuelData.length} readings
                </span>
              </div>

              {fuelData.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  No fuel readings recorded for this date.
                </div>
              ) : (
                <div className="w-full h-64 md:h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={fuelData}
                      margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="fuelGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#7e22ce" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="#7e22ce" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="time"
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        minTickGap={24}
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 20, 40, 60, 80, 100]}
                        tick={{ fontSize: 11, fill: '#64748b' }}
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
                          height={22}
                          stroke="#94a3b8"
                          travellerWidth={8}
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

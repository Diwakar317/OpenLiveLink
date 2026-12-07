import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { PageHeader } from './ui/PageHeader';
import { StatCard } from './ui/StatCard';
import { StatusFeedback } from './ui/StatusFeedback';
import { deleteCachedValue, getCachedValue, setCachedValue } from '../utils/queryCache';

function buildBillingCycleRange(oldestCycle) {
  const istString = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istString);

  let year = istDate.getFullYear();
  let month = istDate.getMonth();
  if (istDate.getDate() < 24) {
    month -= 1;
    if (month < 0) {
      month = 11;
      year -= 1;
    }
  }

  const pad = (n) => String(n).padStart(2, '0');
  const formatCycle = (y, m) => {
    const endY = m === 11 ? y + 1 : y;
    const endM = m === 11 ? 0 : m + 1;
    return `${y}-${pad(m + 1)}-24_to_${endY}-${pad(endM + 1)}-23`;
  };

  const cycles = [];
  for (let i = 0; i < 120; i++) {
    const cycleStr = formatCycle(year, month);
    cycles.push(cycleStr);
    if (oldestCycle && cycleStr === oldestCycle) break;
    if (!oldestCycle && i === 0) break;
    month -= 1;
    if (month < 0) {
      month = 11;
      year -= 1;
    }
  }
  return cycles;
}

function WifiDashboard() {
  const [billingCycles, setBillingCycles] = useState([]);
  const [selectedCycle, setSelectedCycle] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [totals, setTotals] = useState({ download: 0, upload: 0, usage: 0 });
  const [chartData, setChartData] = useState([]);
  const [activeDay, setActiveDay] = useState(null);
  const chartScrollRef = useRef(null);
  const requestSeqRef = useRef(0);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Generate billing cycles dynamically from oldest available record up to current cycle
  useEffect(() => {
    let cancelled = false;
    const cachedCycles = getCachedValue('wifi_billing_cycles');
    if (cachedCycles && cachedCycles.length > 0) {
      setBillingCycles(cachedCycles);
      setSelectedCycle(cachedCycles[0]);
      return undefined;
    }

    const loadAvailableCycles = async () => {
      setLoading(true);
      setError(null);

      const { data: oldestRows, error: oldestErr } = await supabase
        .from('airtel_usage')
        .select('billing_cycle')
        .order('timestamp', { ascending: true })
        .limit(1);

      if (cancelled) return;

      if (oldestErr) {
        console.error('Error fetching billing cycle range:', oldestErr);
        const fallback = buildBillingCycleRange(null);
        setBillingCycles(fallback);
        setSelectedCycle(fallback[0]);
        return;
      }

      const oldestCycle = oldestRows?.[0]?.billing_cycle || null;
      const available = buildBillingCycleRange(oldestCycle);
      setCachedValue('wifi_billing_cycles', available);
      setBillingCycles(available);
      setSelectedCycle(available[0]);
    };

    loadAvailableCycles();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchCycleData = useCallback(async (cycle, forceRefresh = false) => {
    if (!cycle) return;
    const reqId = ++requestSeqRef.current;
    const cacheKey = `wifi_cycle:${cycle}`;
    setError(null);

    if (forceRefresh) deleteCachedValue(cacheKey);
    let data = !forceRefresh ? getCachedValue(cacheKey) : null;
    if (!data) {
      setLoading(true);
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_wifi_usage_analytics', {
        cycle,
      });
      if (reqId !== requestSeqRef.current) return;
      if (rpcError || !rpcData) {
        console.error('Error fetching data for cycle:', rpcError);
        setError('Could not load Wi-Fi usage analytics for this billing cycle.');
        setLoading(false);
        return;
      }
      data = rpcData;
      setCachedValue(cacheKey, rpcData);
    }

    if (reqId !== requestSeqRef.current) return;

    setTotals({
      download: data.totalDownload || 0,
      upload: data.totalUpload || 0,
      usage: data.totalUsage || 0,
    });

    const formattedChartData = (data.dailyUsage || []).map((d) => ({
      date: d.date,
      Download: parseFloat((d.download / 1024 ** 3).toFixed(2)),
      Upload: parseFloat((d.upload / 1024 ** 3).toFixed(2)),
      Usage: parseFloat((d.usage / 1024 ** 3).toFixed(2)),
    }));

    setChartData(formattedChartData);
    setActiveDay(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!selectedCycle) return;
    fetchCycleData(selectedCycle);
  }, [selectedCycle, fetchCycleData]);

  // On mobile, scroll chart to the far right so the latest ~7 days are visible by default
  useEffect(() => {
    if (!loading && chartData.length > 0 && chartScrollRef.current) {
      chartScrollRef.current.scrollLeft = chartScrollRef.current.scrollWidth;
    }
  }, [chartData, loading]);

  const yMax = useMemo(() => {
    const peak = chartData.reduce((m, d) => Math.max(m, d.Download || 0, d.Upload || 0), 0);
    if (peak <= 0) return 15;
    return Math.ceil(peak / 15) * 15;
  }, [chartData]);

  const formatGB = (bytes) => (bytes / 1024 ** 3).toFixed(2);
  const formatTB = (bytes) => (bytes / 1024 ** 4).toFixed(2);

  const formatSmart = (bytes) => {
    if (bytes > 1024 ** 4) return formatTB(bytes) + ' TB';
    return formatGB(bytes) + ' GB';
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-3 md:p-6 w-full">
      <div className="max-w-6xl mx-auto space-y-4 md:space-y-6">
        <PageHeader
          title="Wi-Fi Usage Dashboard"
          subtitle="Monitor Airtel network traffic & aggregations"
          actions={
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5 w-full sm:w-auto">
              <label
                htmlFor="wifi-billing-cycle"
                className="text-xs font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap"
              >
                Billing Cycle
              </label>
              <select
                id="wifi-billing-cycle"
                name="billingCycle"
                value={selectedCycle}
                onChange={(e) => setSelectedCycle(e.target.value)}
                className="h-9 bg-white border border-slate-300 px-3 rounded-lg text-sm font-semibold text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-all min-w-[205px] cursor-pointer"
              >
                {billingCycles.map((cycle) => (
                  <option key={cycle} value={cycle}>
                    {cycle}
                  </option>
                ))}
              </select>
            </div>
          }
        />

        {loading ? (
          <StatusFeedback type="loading" message="Calculating aggregations..." />
        ) : error ? (
          <StatusFeedback
            type="error"
            title="Unable to load Wi-Fi analytics"
            message={error}
            actionLabel="Retry"
            onAction={() => fetchCycleData(selectedCycle, true)}
          />
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-5">
              <StatCard
                centered
                label="Total Download"
                value={formatSmart(totals.download)}
                topBarClassName="bg-blue-500"
              />
              <StatCard
                centered
                label="Total Upload"
                value={formatSmart(totals.upload)}
                topBarClassName="bg-green-500"
              />
              <StatCard
                centered
                label="Total Usage"
                value={formatSmart(totals.usage)}
                topBarClassName="bg-yellow-500"
              />
            </div>

            {/* Chart Area */}
            <div className="bg-white p-4 md:p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 md:mb-5 shrink-0">
                <h2 className="text-sm font-bold text-slate-700 uppercase tracking-widest md:text-center md:w-full">
                  Daily Usage (GB)
                </h2>
                {isMobile && activeDay ? (
                  <div
                    aria-live="polite"
                    className="inline-flex items-center gap-2 text-xs font-semibold bg-slate-100 border border-slate-200 rounded-md px-2.5 py-1 text-slate-800 tabular-nums"
                  >
                    <span>{activeDay.date}</span>
                    <span className="text-blue-600">&darr; {activeDay.Download} GB</span>
                    <span className="text-emerald-700">&uarr; {activeDay.Upload} GB</span>
                  </div>
                ) : chartData.length > 7 ? (
                  <span className="text-xs text-slate-600 font-medium md:hidden whitespace-nowrap">
                    Swipe &larr; &rarr;
                  </span>
                ) : null}
              </div>

              {chartData.length === 0 ? (
                <StatusFeedback
                  type="empty"
                  compact
                  message="No daily Wi-Fi usage data recorded for this billing cycle."
                  className="border-0 shadow-none"
                />
              ) : (
                <>
                  <div className="w-full flex items-start">
                    {/* Pinned Y-Axis for mobile horizontal scroll with identical 280px height & XAxis height={60} */}
                    {isMobile && (
                      <div className="w-[42px] h-[280px] shrink-0">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
                          <BarChart
                            data={chartData}
                            margin={{ top: 10, right: 0, left: 0, bottom: 0 }}
                          >
                            <XAxis
                              dataKey="date"
                              height={60}
                              tick={false}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              domain={[0, yMax]}
                              width={40}
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: '#475569', fontSize: 11 }}
                            />
                            <Bar dataKey="Download" fill="transparent" isAnimationActive={false} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}

                    <div
                      ref={chartScrollRef}
                      className="flex-1 min-w-0 overflow-x-auto md:overflow-x-hidden"
                    >
                      <div
                        className="h-[280px] md:h-[310px] md:!w-full"
                        style={{
                          width:
                            chartData.length > 7
                              ? `${Math.max(100, (chartData.length / 7) * 100)}%`
                              : '100%',
                        }}
                      >
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
                          <BarChart
                            data={chartData}
                            margin={{ top: 10, right: 10, left: isMobile ? 16 : 0, bottom: 0 }}
                            onMouseMove={(state) => {
                              if (!isMobile) return;
                              const matched = chartData.find((d) => d.date === state?.activeLabel);
                              if (matched) setActiveDay(matched);
                            }}
                            onClick={(state) => {
                              if (!isMobile) return;
                              const matched = chartData.find((d) => d.date === state?.activeLabel);
                              if (matched) setActiveDay(matched);
                            }}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis
                              dataKey="date"
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: '#475569', fontSize: 11 }}
                              dy={10}
                              interval={0}
                              angle={-45}
                              textAnchor="end"
                              height={60}
                            />
                            <YAxis
                              domain={[0, yMax]}
                              hide={isMobile}
                              width={38}
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: '#475569', fontSize: 12 }}
                            />
                            <Tooltip
                              cursor={{ fill: '#f1f5f9' }}
                              content={isMobile ? () => null : undefined}
                              contentStyle={{
                                borderRadius: '8px',
                                borderColor: '#e2e8f0',
                                boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                              }}
                            />
                            <Bar
                              dataKey="Download"
                              fill="#3b82f6"
                              radius={[4, 4, 0, 0]}
                              maxBarSize={40}
                            />
                            <Bar
                              dataKey="Upload"
                              fill="#22c55e"
                              radius={[4, 4, 0, 0]}
                              maxBarSize={40}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* Static Legend */}
                  <div className="flex items-center justify-center gap-6 pt-3 text-sm font-medium text-slate-700 shrink-0">
                    <span className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />
                      Download
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-green-500 inline-block" />
                      Upload
                    </span>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default WifiDashboard;

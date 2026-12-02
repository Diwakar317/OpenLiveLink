import React, { useState, useEffect, useRef, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';

function WifiDashboard() {
  const [billingCycles, setBillingCycles] = useState([]);
  const [selectedCycle, setSelectedCycle] = useState('');
  const [cycleCache, setCycleCache] = useState({});
  const [loading, setLoading] = useState(true);
  
  // Aggregated state
  const [totals, setTotals] = useState({ download: 0, upload: 0, usage: 0 });
  const [chartData, setChartData] = useState([]);
  const chartScrollRef = useRef(null);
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

  // Generate candidate billing cycles and keep only those with available data
  useEffect(() => {
    const generateBillingCycles = (numCycles = 12) => {
      const cycles = [];
      const istString = new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
      const istDate = new Date(istString);
      
      let year = istDate.getFullYear();
      let month = istDate.getMonth();
      const day = istDate.getDate();

      if (day < 24) {
        month -= 1;
        if (month < 0) {
          month = 11;
          year -= 1;
        }
      }

      for (let i = 0; i < numCycles; i++) {
        let startY = year;
        let startM = month - i;
        while (startM < 0) {
          startM += 12;
          startY -= 1;
        }
        
        let endY = startY;
        let endM = startM + 1;
        if (endM > 11) {
          endM = 0;
          endY += 1;
        }

        const pad = (n) => String(n).padStart(2, "0");
        const startStr = `${startY}-${pad(startM + 1)}-24`;
        const endStr = `${endY}-${pad(endM + 1)}-23`;
        cycles.push(`${startStr}_to_${endStr}`);
      }
      return cycles;
    };

    const loadAvailableCycles = async () => {
      setLoading(true);
      const candidates = generateBillingCycles(24);

      // Fetch just the oldest record (1 row) to find the earliest billing cycle with data
      const { data: oldestRows, error } = await supabase
        .from('airtel_usage')
        .select('billing_cycle')
        .order('timestamp', { ascending: true })
        .limit(1);

      let available = [candidates[0]];
      const oldestCycle = !error && oldestRows?.[0]?.billing_cycle;
      if (oldestCycle) {
        const idx = candidates.indexOf(oldestCycle);
        available = idx >= 0 ? candidates.slice(0, idx + 1) : [candidates[0]];
      }

      setBillingCycles(available);
      setSelectedCycle(available[0]);
    };

    loadAvailableCycles();
  }, []);

  // Fetch data for the selected cycle
  useEffect(() => {
    if (!selectedCycle) return;

    async function fetchData() {
      let data = cycleCache[selectedCycle];
      if (!data) {
        setLoading(true);
        const { data: rpcData, error } = await supabase.rpc('get_wifi_usage_analytics', { cycle: selectedCycle });
        if (error || !rpcData) {
          console.error("Error fetching data for cycle:", error);
          setLoading(false);
          return;
        }
        data = rpcData;
        setCycleCache((prev) => ({ ...prev, [selectedCycle]: rpcData }));
      }

      setTotals({
        download: data.totalDownload || 0,
        upload: data.totalUpload || 0,
        usage: data.totalUsage || 0
      });

      // Format for Recharts (convert to GB)
      const formattedChartData = (data.dailyUsage || []).map(d => ({
        date: d.date,
        Download: parseFloat((d.download / (1024 ** 3)).toFixed(2)),
        Upload: parseFloat((d.upload / (1024 ** 3)).toFixed(2)),
        Usage: parseFloat((d.usage / (1024 ** 3)).toFixed(2)),
      }));

      setChartData(formattedChartData);
      setLoading(false);
    }

    fetchData();
  }, [selectedCycle]);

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

  const formatGB = (bytes) => (bytes / (1024 ** 3)).toFixed(2);
  const formatTB = (bytes) => (bytes / (1024 ** 4)).toFixed(2);
  
  const formatSmart = (bytes) => {
    if (bytes > 1024 ** 4) return formatTB(bytes) + " TB";
    return formatGB(bytes) + " GB";
  };

  return (
    <main className="flex-1 overflow-auto bg-slate-50 p-4 md:p-6 w-full h-full">
      <div className="max-w-6xl mx-auto space-y-6">
        
        {/* Header Controls */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div>
            <h2 className="text-xl font-bold text-slate-800">Wi-Fi Usage Dashboard</h2>
            <p className="text-sm text-slate-500">Monitor Airtel network traffic & aggregations</p>
          </div>
          
          <div className="flex flex-col gap-1">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Billing Cycle</label>
            <select 
              value={selectedCycle} 
              onChange={(e) => setSelectedCycle(e.target.value)}
              className="bg-slate-50 border border-slate-300 p-2 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-yellow-500 transition-all font-medium min-w-[200px]"
            >
              {billingCycles.map(cycle => (
                <option key={cycle} value={cycle}>{cycle}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="h-64 flex items-center justify-center text-slate-500 font-medium animate-pulse">
            Calculating aggregations...
          </div>
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
              <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center relative overflow-hidden group">
                <div className="absolute top-0 w-full h-1 bg-blue-500"></div>
                <span className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-2">Total Download</span>
                <span className="text-4xl font-black text-slate-800">{formatSmart(totals.download)}</span>
              </div>
              
              <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center relative overflow-hidden group">
                <div className="absolute top-0 w-full h-1 bg-green-500"></div>
                <span className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-2">Total Upload</span>
                <span className="text-4xl font-black text-slate-800">{formatSmart(totals.upload)}</span>
              </div>

              <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center relative overflow-hidden group">
                <div className="absolute top-0 w-full h-1 bg-yellow-500"></div>
                <span className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-2">Total Usage</span>
                <span className="text-4xl font-black text-slate-800">{formatSmart(totals.usage)}</span>
              </div>
            </div>

            {/* Chart Area */}
            <div className="bg-white p-4 md:p-6 rounded-xl border border-slate-200 shadow-sm h-[420px] flex flex-col">
              <div className="flex items-center justify-between mb-3 md:mb-5 shrink-0">
                <h3 className="text-sm font-bold text-slate-500 uppercase tracking-widest text-center md:w-full">Daily Usage (GB)</h3>
                <span className="text-[11px] text-slate-400 font-medium md:hidden">Swipe &larr; &rarr;</span>
              </div>

              <div className="flex-1 min-h-0 w-full flex">
                {/* Pinned Y-Axis for mobile horizontal scroll (only mounted on mobile to avoid 0x0 ResponsiveContainer warning) */}
                {isMobile && (
                  <div className="w-[42px] h-full shrink-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
                      <BarChart data={chartData} margin={{ top: 10, right: 0, left: 0, bottom: 60 }}>
                        <YAxis
                          domain={[0, yMax]}
                          width={40}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#64748b', fontSize: 11 }}
                        />
                        <Bar dataKey="Download" fill="transparent" isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div ref={chartScrollRef} className="flex-1 min-w-0 h-full overflow-x-auto md:overflow-x-hidden">
                  <div
                    className="h-full md:!w-full"
                    style={{ width: chartData.length > 7 ? `${Math.max(100, (chartData.length / 7) * 100)}%` : '100%' }}
                  >
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
                      <BarChart data={chartData} margin={{ top: 10, right: 10, left: isMobile ? 16 : 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 12}} dy={10} interval={0} angle={-45} textAnchor="end" height={60} />
                        <YAxis domain={[0, yMax]} hide={isMobile} width={36} axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 12}} />
                        <Tooltip 
                          cursor={{fill: '#f1f5f9'}}
                          contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                        />
                        <Bar dataKey="Download" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={40} />
                        <Bar dataKey="Upload" fill="#22c55e" radius={[4, 4, 0, 0]} maxBarSize={40} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Static Legend (keeps plot area aligned with pinned mobile Y-Axis) */}
              <div className="flex items-center justify-center gap-6 pt-3 text-sm font-medium text-slate-600 shrink-0">
                <span className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />
                  Download
                </span>
                <span className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-green-500 inline-block" />
                  Upload
                </span>
              </div>
            </div>
                      
          </>
        )}
      </div>
    </main>
  );
}

export default WifiDashboard;














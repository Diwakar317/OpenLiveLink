import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import 'leaflet-polylinedecorator';
import '../index.css';
import { TimelineDatePicker } from './ui/TimelineDatePicker';
import { StatusFeedback } from './ui/StatusFeedback';
import { fetchAllPaginated, getCachedValue, setCachedValue } from '../utils/queryCache';

function getDisplayStatus(loc) {
  const base = (loc.status || '').split('#')[0] || loc.status || '';
  const val = String(loc.raw_event_data?.parameterValue ?? '').trim();
  if (base === 'ENGINE_ON' && val === '0') return 'ENGINE_OFF';
  if (base === 'Low Fuel Level') return val === '0' ? 'Low Fuel Cleared' : 'Low Fuel Alert';
  return base;
}

// Custom lightweight Leaflet divIcons (Option C: Key Events + Breadcrumbs + JCB End Icon)
function createMarkerIcon({ isStart, isEnd, statusName, isSelected }) {
  const ring = isSelected
    ? 'box-shadow: 0 0 0 4px rgba(234, 179, 8, 0.6), 0 2px 6px rgba(0,0,0,0.35);'
    : 'box-shadow: 0 1px 4px rgba(0,0,0,0.3);';

  if (isEnd) {
    // JCB backhoe loader silhouette inside a white & dark-bordered badge with a yellow halo
    return L.divIcon({
      className: '',
      iconSize: [40, 40],
      iconAnchor: [20, 20],
      popupAnchor: [0, -20],
      html: `<div style="width:40px;height:40px;border-radius:50%;background:rgba(250,204,21,0.28);display:flex;align-items:center;justify-content:center;">
        <div style="width:32px;height:32px;border-radius:50%;background:#ffffff;border:2.2px solid #1e293b;display:flex;align-items:center;justify-content:center;${ring}">
          <svg viewBox="0 0 30 24" width="24" height="20">
            <path d="M 6 15 L 2 8 L 6 5 L 8 9" fill="none" stroke="#eab308" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 2 8 L 0 11 L 3 12 Z" fill="#1e293b"/>
            <path d="M 20 14 L 27 11 L 29 17 L 25 18 Z" fill="#1e293b"/>
            <path d="M 19 13 L 26 12" fill="none" stroke="#eab308" stroke-width="2.5" stroke-linecap="round"/>
            <path d="M 7 16 L 7 11 L 10 5 L 17 5 L 18 11 L 21 12 L 21 16 Z" fill="#facc15" stroke="#1e293b" stroke-width="1.2" stroke-linejoin="round"/>
            <polygon points="10.8,6.5 16,6.5 16.6,10.5 9.8,10.5" fill="#334155"/>
            <circle cx="10" cy="17.5" r="3.4" fill="#1e293b"/>
            <circle cx="10" cy="17.5" r="1.4" fill="#facc15"/>
            <circle cx="19" cy="18" r="2.6" fill="#1e293b"/>
            <circle cx="19" cy="18" r="1" fill="#facc15"/>
          </svg>
        </div>
      </div>`
    });
  }

  if (isStart) {
    return L.divIcon({
      className: '',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -13],
      html: `<div style="width:24px;height:24px;border-radius:50%;background:#16a34a;border:2.2px solid #ffffff;color:#ffffff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;${ring}">S</div>`
    });
  }

  const upper = statusName.toUpperCase();
  if (upper.includes('ENGINE_ON')) {
    return L.divIcon({
      className: '',
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      popupAnchor: [0, -8],
      html: `<div style="width:14px;height:14px;border-radius:50%;background:#16a34a;border:2px solid #ffffff;${ring}"></div>`
    });
  }

  if (upper.includes('ENGINE_OFF')) {
    return L.divIcon({
      className: '',
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      popupAnchor: [0, -8],
      html: `<div style="width:14px;height:14px;border-radius:50%;background:#f59e0b;border:2px solid #ffffff;${ring}"></div>`
    });
  }

  if (upper === 'LOW FUEL ALERT') {
    return L.divIcon({
      className: '',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -10],
      html: `<div style="width:18px;height:18px;border-radius:50%;background:#dc2626;border:2px solid #ffffff;color:#ffffff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;${ring}">!</div>`
    });
  }

  if (upper === 'LOW FUEL CLEARED') {
    return L.divIcon({
      className: '',
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      popupAnchor: [0, -8],
      html: `<div style="width:14px;height:14px;border-radius:50%;background:#14b8a6;border:2px solid #ffffff;${ring}"></div>`
    });
  }

  // Breadcrumb for routine 10-minute reports
  const size = isSelected ? 14 : 9;
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -6],
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:#ffffff;border:2px solid #2563eb;${ring}"></div>`
  });
}

function ArrowDecorator({ positions }) {
  const map = useMap();

  useEffect(() => {
    if (!map || positions.length < 2) return;

    const polyline = L.polyline(positions);
    const decorator = L.polylineDecorator(polyline, {
      patterns: [
        {
          offset: '45px',
          repeat: '160px',
          symbol: L.Symbol.arrowHead({
            pixelSize: 8,
            polygon: false,
            pathOptions: { stroke: true, weight: 2, color: '#2563eb', opacity: 0.75 },
          }),
        },
      ],
    }).addTo(map);

    const handleRedraw = () => {
      if (decorator && decorator._map) {
        decorator.redraw();
      }
    };
    map.on('resize', handleRedraw);
    map.on('zoomend', handleRedraw);

    return () => {
      map.off('resize', handleRedraw);
      map.off('zoomend', handleRedraw);
      map.removeLayer(decorator);
    };
  }, [map, positions]);

  return null;
}

function MapController({ locations, selectedLocation, markerRefs, mobilePane }) {
  const map = useMap();

  // Invalidate Leaflet container dimensions whenever layout/mobilePane changes or container resizes
  useEffect(() => {
    if (!map) return undefined;
    const container = map.getContainer();
    const syncSize = () => {
      map.invalidateSize({ animate: false });
    };

    const rafId = requestAnimationFrame(syncSize);
    const timer = setTimeout(syncSize, 150);

    let observer;
    if (typeof ResizeObserver !== 'undefined' && container) {
      observer = new ResizeObserver(syncSize);
      observer.observe(container);
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, [map, mobilePane]);

  // Center on the latest activity point whenever the loaded timeline changes
  useEffect(() => {
    if (!map || locations.length === 0) return;
    const latest = locations[locations.length - 1];
    map.setView([latest.latitude, latest.longitude], 14, { animate: false });
  }, [locations, map]);

  useEffect(() => {
    if (!selectedLocation || !map) return undefined;

    let cancelled = false;
    let opened = false;

    const openSelectedPopup = () => {
      if (cancelled || opened) return;
      const marker = markerRefs.current[selectedLocation.id];
      if (marker && marker._map) {
        opened = true;
        marker.openPopup();
      }
    };

    map.once('moveend', openSelectedPopup);
    map.setView([selectedLocation.latitude, selectedLocation.longitude], 16, {
      animate: true,
      duration: 0.25,
    });

    const fallbackTimer = setTimeout(openSelectedPopup, 320);

    return () => {
      cancelled = true;
      map.off('moveend', openSelectedPopup);
      clearTimeout(fallbackTimer);
    };
  }, [selectedLocation, map, markerRefs]);

  return null;
}

function FleetDashboard() {
  const [date, setDate] = useState(new Date());
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [tileError, setTileError] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [availableDates, setAvailableDates] = useState([]);
  const [mobilePane, setMobilePane] = useState('split'); // 'split' | 'map' | 'timeline'
  const markerRefs = useRef({});
  const tableContainerRef = useRef(null);
  const requestSeqRef = useRef(0);
  const positions = useMemo(
    () => locations.map((loc) => [loc.latitude, loc.longitude]),
    [locations]
  );

  const latestAvailableDate = useMemo(() => {
    if (availableDates.length === 0) return null;
    return availableDates.reduce((latest, d) => (d > latest ? d : latest), availableDates[0]);
  }, [availableDates]);

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedValue('fleet_active_dates');
    if (cached) {
      setAvailableDates(cached);
      return undefined;
    }

    const fetchAvailableDates = async () => {
      try {
        const data = await fetchAllPaginated((from, to) =>
          supabase
            .from('active_dates')
            .select('active_date')
            .order('active_date', { ascending: true })
            .range(from, to)
        );
        if (cancelled) return;
        const dateObjects = data.map((row) => {
          const [year, month, day] = row.active_date.split('-');
          return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
        });
        setCachedValue('fleet_active_dates', dateObjects);
        setAvailableDates(dateObjects);
      } catch (err) {
        if (!cancelled) {
          console.error('Error fetching active dates:', err);
        }
      }
    };
    fetchAvailableDates();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchDataForDate = useCallback(async (selectedDate) => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    const year = selectedDate.getFullYear();
    const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const day = String(selectedDate.getDate()).padStart(2, '0');
    const dateString = `${year}-${month}-${day}`;

    // Query the full IST day (00:00:00 IST to 23:59:59 IST)
    const startOfDay = `${dateString}T00:00:00+05:30`;
    const endOfDay = `${dateString}T23:59:59+05:30`;

    const { data, error: fetchError } = await supabase
      .from('machine_locations')
      .select('*')
      .gte('timestamp', startOfDay)
      .lte('timestamp', endOfDay)
      .order('timestamp', { ascending: true });

    if (reqId !== requestSeqRef.current) return;

    if (fetchError) {
      console.error('Error fetching data:', fetchError);
      setError('Could not load GPS activity for this date.');
      setLocations([]);
    } else {
      setLocations(data || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchDataForDate(date);
    setSelectedLocation(null);
  }, [date, fetchDataForDate]);

  // Auto-scroll the events table to the latest (last) entry whenever data loads
  useEffect(() => {
    if (!loading && locations.length > 0 && tableContainerRef.current) {
      tableContainerRef.current.scrollTop = tableContainerRef.current.scrollHeight;
    }
  }, [locations, loading]);

  const mapHeightClass =
    mobilePane === 'map'
      ? 'flex-1 min-h-0 md:flex-none md:h-auto'
      : mobilePane === 'timeline'
      ? 'hidden md:block md:h-auto'
      : 'h-[45%] md:h-auto';

  const timelineHeightClass =
    mobilePane === 'timeline'
      ? 'flex-1 min-h-0 md:flex-none md:h-auto'
      : mobilePane === 'map'
      ? 'hidden md:flex md:h-auto'
      : 'h-[55%] md:h-auto';

  return (
    <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative w-full">
      {/* Mobile Pane Mode Bar */}
      <div className="md:hidden bg-white border-b border-slate-200 px-3 py-1.5 flex items-center justify-between gap-2 shrink-0 z-20">
        <h1 className="text-sm font-bold text-slate-900">Event Map</h1>
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
          {[
            { id: 'split', label: 'Split' },
            { id: 'map', label: 'Map' },
            { id: 'timeline', label: 'Timeline' },
          ].map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setMobilePane(mode.id)}
              aria-pressed={mobilePane === mode.id}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                mobilePane === mode.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Left Side: Data Table & Controls */}
      <div
        className={`w-full ${timelineHeightClass} md:w-1/2 p-3 md:p-6 flex flex-col bg-slate-50 border-t md:border-t-0 md:border-r border-slate-200 shadow-xl overflow-hidden z-10 order-last md:order-first`}
      >
        <div className="mb-3 md:mb-5 flex flex-wrap items-end justify-between gap-3 relative z-50">
          <div className="hidden md:block">
            <h1 className="text-lg font-bold text-slate-900">Event Map</h1>
            <p className="text-xs text-slate-600">GPS route & engine telemetry events</p>
          </div>
          <TimelineDatePicker
            id="fleet-timeline-date"
            label="Select Timeline"
            selected={date}
            onChange={(d) => setDate(d)}
            availableDates={availableDates}
            popperPlacement="bottom-start"
            stacked
          />
        </div>

        <div
          ref={tableContainerRef}
          className="flex-1 overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 bg-white shadow-sm relative"
        >
          {loading ? (
            <StatusFeedback
              type="loading"
              compact
              message="Syncing timeline data..."
              className="h-full border-0 shadow-none"
            />
          ) : error ? (
            <StatusFeedback
              type="error"
              compact
              title="Timeline unavailable"
              message={error}
              actionLabel="Retry"
              onAction={() => fetchDataForDate(date)}
              className="h-full border-0 rounded-none"
            />
          ) : locations.length === 0 ? (
            <StatusFeedback
              type="empty"
              compact
              message="No activity recorded on this date."
              actionLabel={latestAvailableDate ? 'Jump to Latest Active Date' : undefined}
              onAction={latestAvailableDate ? () => setDate(latestAvailableDate) : undefined}
              className="h-full border-0 shadow-none"
            />
          ) : (
            <table className="w-full text-left text-xs md:text-sm table-fixed">
              <thead className="uppercase tracking-wider border-b border-slate-200 bg-slate-50 font-bold text-slate-600 sticky top-0 z-20">
                <tr>
                  <th scope="col" className="w-12 sm:w-14 px-2.5 sm:px-4 py-2.5 md:py-3.5">
                    Seq
                  </th>
                  <th scope="col" className="px-2.5 sm:px-4 py-2.5 md:py-3.5">
                    Events
                  </th>
                  <th
                    scope="col"
                    className="w-24 sm:w-28 md:w-32 px-2.5 sm:px-4 py-2.5 md:py-3.5 text-right"
                  >
                    Time
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {locations.map((loc, index) => {
                  const statusName = getDisplayStatus(loc);
                  const isSelected = selectedLocation && selectedLocation.id === loc.id;
                  const dotColor =
                    statusName === 'ENGINE_ON'
                      ? 'bg-green-500'
                      : statusName === 'ENGINE_OFF'
                      ? 'bg-amber-500'
                      : statusName === 'Low Fuel Alert'
                      ? 'bg-red-500'
                      : statusName === 'Low Fuel Cleared'
                      ? 'bg-teal-500'
                      : 'bg-blue-500';
                  const timeText = new Date(loc.timestamp).toLocaleTimeString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });

                  return (
                    <tr
                      key={loc.id}
                      onClick={() => setSelectedLocation(loc)}
                      aria-selected={isSelected}
                      className={`transition-colors duration-200 cursor-pointer border-l-4 ${
                        isSelected
                          ? 'bg-yellow-50/90 border-l-yellow-500 shadow-sm'
                          : 'hover:bg-slate-50 border-l-transparent'
                      }`}
                    >
                      <td className="px-2.5 sm:px-4 py-2.5 md:py-3.5 text-slate-600 tabular-nums">
                        {index + 1}
                      </td>
                      <td className="px-2.5 sm:px-4 py-2.5 md:py-3.5 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLocation(loc);
                          }}
                          aria-label={`Step ${index + 1}: ${statusName} at ${timeText}`}
                          className="w-full text-left inline-flex items-center gap-2 font-semibold text-slate-800 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-500 cursor-pointer"
                        >
                          <span
                            className={`w-2 h-2 md:w-2.5 md:h-2.5 rounded-full shrink-0 ${dotColor}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{statusName}</span>
                        </button>
                      </td>
                      <td className="px-2.5 sm:px-4 py-2.5 md:py-3.5 text-right text-slate-600 font-medium tabular-nums whitespace-nowrap">
                        {timeText}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Right Side: Interactive Map */}
      <div
        className={`w-full ${mapHeightClass} md:w-1/2 bg-slate-200 relative z-0 order-first md:order-last`}
      >
        <MapContainer
          center={[26.84, 81.02]}
          zoom={14}
          className="w-full h-full absolute inset-0"
        >
          <TileLayer
            url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
            attribution='&copy; <a href="https://www.google.com/maps">Google Maps</a>'
            eventHandlers={{
              tileerror: () => setTileError(true),
              load: () => setTileError(false),
            }}
          />
          <MapController
            locations={locations}
            selectedLocation={selectedLocation}
            markerRefs={markerRefs}
            mobilePane={mobilePane}
          />
          {locations.length > 0 && (
            <>
              <Polyline positions={positions} color="#334155" weight={2} opacity={0.45} />
              <ArrowDecorator positions={positions} />
              {locations.map((loc, index) => {
                const statusName = getDisplayStatus(loc);
                const isStart = index === 0;
                const isEnd = index === locations.length - 1;
                const isSelected = selectedLocation && selectedLocation.id === loc.id;
                const markerIcon = createMarkerIcon({ isStart, isEnd, statusName, isSelected });
                const zIndexOffset = isSelected
                  ? 1100
                  : isEnd
                  ? 1000
                  : isStart
                  ? 500
                  : statusName === 'Low Fuel Alert'
                  ? 400
                  : statusName.includes('ENGINE') || statusName === 'Low Fuel Cleared'
                  ? 200
                  : 0;
                const timeText = new Date(loc.timestamp).toLocaleTimeString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });

                return (
                  <Marker
                    key={loc.id}
                    position={[loc.latitude, loc.longitude]}
                    icon={markerIcon}
                    zIndexOffset={zIndexOffset}
                    title={`Step ${index + 1}: ${statusName} (${timeText})`}
                    alt={`Step ${index + 1}: ${statusName} (${timeText})`}
                    eventHandlers={{
                      click: () => setSelectedLocation(loc),
                    }}
                    ref={(ref) => {
                      if (ref) {
                        markerRefs.current[loc.id] = ref;
                      } else {
                        delete markerRefs.current[loc.id];
                      }
                    }}
                  >
                    <Popup autoPan={false} className="custom-popup">
                      <div className="font-sans bg-white p-2 text-slate-800 rounded-md shadow-sm">
                        <b className="text-yellow-700 text-base">Step {index + 1}</b>
                        <br />
                        <span className="text-slate-600 text-xs uppercase tracking-wider">
                          Time:
                        </span>{' '}
                        {timeText}
                        <br />
                        <span className="text-slate-600 text-xs uppercase tracking-wider">
                          Status:
                        </span>{' '}
                        <b className="text-slate-900">{statusName}</b>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}
            </>
          )}
        </MapContainer>

        {tileError && (
          <div
            role="status"
            className="bg-amber-50/95 text-amber-900 border border-amber-300 rounded-lg px-3 py-1.5 shadow-sm text-xs font-semibold absolute top-3 right-3 z-[400]"
          >
            Map tiles unavailable — markers &amp; route active
          </div>
        )}

        {/* Compact Map Marker Legend */}
        <div className="hidden sm:flex flex-wrap items-center gap-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm text-[11px] font-medium text-slate-700 absolute bottom-3 left-3 z-[400]">
          <span className="inline-flex items-center gap-1">
            <span className="w-3.5 h-3.5 rounded-full bg-green-600 text-white text-[9px] font-bold inline-flex items-center justify-center">
              S
            </span>
            Start
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block" />
            On
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
            Off
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
            Low Fuel
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 border border-slate-800 inline-block" />
            Latest
          </span>
        </div>
      </div>
    </div>
  );
}

export default FleetDashboard;



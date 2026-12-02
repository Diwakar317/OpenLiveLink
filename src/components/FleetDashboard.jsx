import { useState, useEffect, useRef, useMemo, forwardRef } from 'react';
import { supabase } from '../supabaseClient';
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import 'leaflet-polylinedecorator';
import '../index.css';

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
            pathOptions: { stroke: true, weight: 2, color: '#2563eb', opacity: 0.75 }
          })
        }
      ]
    }).addTo(map);

    return () => {
      map.removeLayer(decorator);
    };
  }, [map, positions]);

  return null;
}

function MapController({ selectedLocation, markerRefs }) {
  const map = useMap();
  
  useEffect(() => {
    if (selectedLocation && map) {
      // Use setView instead of flyTo. setView just slides the map over, 
      // which is much better for points that are very close together.
      map.setView([selectedLocation.latitude, selectedLocation.longitude], 16, {
        animate: true,
        duration: 0.5
      });
      
      // Use a simple timeout instead of listening for map events. 
      // Map events can misfire if you click two points very close together!
      const timer = setTimeout(() => {
         const marker = markerRefs.current[selectedLocation.id];
         if (marker) {
            marker.openPopup();
         }
      }, 550); // Wait just slightly longer than the 0.5s pan animation
      
      return () => clearTimeout(timer); // Clean up if user clicks another row quickly
    }
  }, [selectedLocation, map, markerRefs]);

  return null;
}

const DatePickerButton = forwardRef(({ value, onClick, className }, ref) => (
  <button type="button" ref={ref} onClick={onClick} className={`${className} text-left`}>
    {value}
  </button>
));

function FleetDashboard() {
  const [date, setDate] = useState(new Date());
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [availableDates, setAvailableDates] = useState([]);
  const markerRefs = useRef({});
  const tableContainerRef = useRef(null);
  const positions = useMemo(
    () => locations.map(loc => [loc.latitude, loc.longitude]),
    [locations]
  );

  useEffect(() => {
    const fetchAvailableDates = async () => {
      // Lightning-fast lookup from the aggregate table!
      const { data } = await supabase.from('active_dates').select('active_date');
      if (data) {
        const dateObjects = data.map(row => {
           const [year, month, day] = row.active_date.split('-');
           return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
        });
        setAvailableDates(dateObjects);
      }
    };
    fetchAvailableDates();
  }, []);

  useEffect(() => {
    fetchDataForDate(date);
    setSelectedLocation(null); // Reset selection when date changes
  }, [date]);

  // Auto-scroll the events table to the latest (last) entry whenever data loads
  useEffect(() => {
    if (!loading && locations.length > 0 && tableContainerRef.current) {
      tableContainerRef.current.scrollTop = tableContainerRef.current.scrollHeight;
    }
  }, [locations, loading]);

  const fetchDataForDate = async (selectedDate) => {
    setLoading(true);
    
    const year = selectedDate.getFullYear();
    const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const day = String(selectedDate.getDate()).padStart(2, '0');
    const dateString = `${year}-${month}-${day}`;

    // Query the full IST day (00:00:00 IST to 23:59:59 IST)
    const startOfDay = `${dateString}T00:00:00+05:30`;
    const endOfDay = `${dateString}T23:59:59+05:30`;

    const { data, error } = await supabase
      .from('machine_locations')
      .select('*')
      .gte('timestamp', startOfDay)
      .lte('timestamp', endOfDay)
      .order('timestamp', { ascending: true });

    if (error) {
      console.error("Error fetching data:", error);
    } else {
      setLocations(data || []);
    }
    setLoading(false);
  };

  return (
    <main className="flex-1 flex flex-col md:flex-row overflow-hidden relative">
        
        {/* Left Side: Glassmorphic Data Table & Controls */}
        <div className="w-full h-1/2 md:h-auto md:w-1/2 p-4 md:p-6 flex flex-col bg-slate-50 border-t md:border-t-0 md:border-r border-slate-200 shadow-xl overflow-hidden z-10 order-last md:order-first">
          
          <div className="mb-4 md:mb-6 flex flex-col gap-2 relative z-50">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Select Timeline</label>
            <DatePicker 
              selected={date} 
              onChange={(d) => setDate(d)}
              includeDates={availableDates.length > 0 ? availableDates : undefined}
              dateFormat="yyyy-MM-dd"
              popperPlacement="bottom-start"
              wrapperClassName="w-full sm:w-48"
              customInput={<DatePickerButton className="bg-white border border-slate-300 p-2 md:p-2.5 rounded-lg shadow-sm w-full text-slate-700 focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-all cursor-pointer text-sm md:text-base" />}
            />
          </div>

          <div ref={tableContainerRef} className="flex-1 overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm relative">
            {loading ? (
              <div className="absolute inset-0 flex items-center justify-center text-slate-500 font-medium text-sm md:text-base">Syncing Data...</div>
            ) : locations.length === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center text-slate-500 font-medium text-sm md:text-base">No activity recorded on this date.</div>
            ) : (
              <table className="min-w-full text-left text-xs md:text-sm whitespace-nowrap">
                <thead className="uppercase tracking-wider border-b border-slate-200 bg-slate-50 font-bold text-slate-500 sticky top-0 z-20">
                  <tr>
                    <th scope="col" className="px-4 md:px-6 py-3 md:py-4">Seq</th>
                    <th scope="col" className="px-4 md:px-6 py-3 md:py-4">Events</th>
                    <th scope="col" className="px-4 md:px-6 py-3 md:py-4">Status</th>
                    <th scope="col" className="px-4 md:px-6 py-3 md:py-4">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {locations.map((loc, index) => {
                    const statusName = getDisplayStatus(loc);
                    const isSelected = selectedLocation && selectedLocation.id === loc.id;
                    const dotColor = statusName === 'ENGINE_ON'
                      ? 'bg-green-500'
                      : statusName === 'ENGINE_OFF'
                      ? 'bg-amber-500'
                      : statusName === 'Low Fuel Alert'
                      ? 'bg-red-500'
                      : statusName === 'Low Fuel Cleared'
                      ? 'bg-teal-500'
                      : 'bg-blue-500';
                    return (
                      <tr 
                        key={loc.id} 
                        onClick={() => setSelectedLocation(loc)}
                        className={`border-b border-slate-100 transition-all duration-300 cursor-pointer ${
                          isSelected 
                            ? 'bg-yellow-50/80 border-l-4 border-l-yellow-500 shadow-sm' 
                            : 'hover:bg-slate-50 hover:-translate-y-px hover:shadow-md border-l-4 border-l-transparent'
                        }`}
                      >
                        <td className="px-4 md:px-6 py-3 md:py-4 text-slate-600">{index + 1}</td>
                        <td className="px-4 md:px-6 py-3 md:py-4 font-semibold text-slate-800 truncate max-w-[120px] md:max-w-none">{statusName}</td>
                        <td className="px-4 md:px-6 py-3 md:py-4">
                          <div className={`w-2 h-2 md:w-2.5 md:h-2.5 rounded-full ${dotColor}`}></div>
                        </td>
                        <td className="px-4 md:px-6 py-3 md:py-4 text-slate-500 tracking-wide font-medium">{new Date(loc.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right Side: Interactive Map */}
        <div className="w-full h-1/2 md:h-auto md:w-1/2 bg-slate-200 relative z-0 order-first md:order-last">
          <MapContainer 
            key={locations.length > 0 ? locations[locations.length - 1].id : 'empty'}  
            center={locations.length > 0 ? [locations[locations.length - 1].latitude, locations[locations.length - 1].longitude] : [26.84, 81.02]} 
            zoom={14} 
            className="w-full h-full absolute inset-0"
          >
            <TileLayer
              url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
              attribution='&copy; <a href="https://www.google.com/maps">Google Maps</a>'
            />
            <MapController selectedLocation={selectedLocation} markerRefs={markerRefs} />
            {locations.length > 0 && (
              <>
                <Polyline 
                  positions={positions} 
                  color="#334155"
                  weight={2}
                  opacity={0.45}
                />
                <ArrowDecorator positions={positions} />
                {locations.map((loc, index) => {
                  const statusName = getDisplayStatus(loc);
                  const isStart = index === 0;
                  const isEnd = index === locations.length - 1;
                  const isSelected = selectedLocation && selectedLocation.id === loc.id;
                  const markerIcon = createMarkerIcon({ isStart, isEnd, statusName, isSelected });
                  const zIndexOffset = isEnd ? 1000 : isSelected ? 900 : isStart ? 500 : statusName === 'Low Fuel Alert' ? 400 : (statusName.includes('ENGINE') || statusName === 'Low Fuel Cleared' ? 200 : 0);

                  return (
                    <Marker 
                      key={loc.id} 
                      position={[loc.latitude, loc.longitude]} 
                      icon={markerIcon}
                      zIndexOffset={zIndexOffset}
                      ref={(ref) => {
                        if (ref) {
                          markerRefs.current[loc.id] = ref;
                        }
                      }}
                    >
                      <Popup autoPan={false} className="custom-popup">
                        <div className="font-sans bg-white p-2 text-slate-800 rounded-md shadow-sm">
                          <b className="text-yellow-600 text-lg">Step {index + 1}</b><br/>
                          <span className="text-slate-500 text-xs uppercase tracking-wider">Time:</span> {new Date(loc.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' })}<br/>
                          <span className="text-slate-500 text-xs uppercase tracking-wider">Status:</span> <b className="text-slate-900">{statusName}</b>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
              </>
            )}
          </MapContainer>
        </div>

      </main>
  );
}

export default FleetDashboard;



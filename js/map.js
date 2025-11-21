import { CONFIG } from './config.js';

let mapInstance = null;
let markers = [];

export const MapManager = {
    init: (elementId) => {
        if (mapInstance) {
            mapInstance.invalidateSize();
            return;
        }
        mapInstance = L.map(elementId).setView([17.96, 102.61], 6);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap',
            maxZoom: 19
        }).addTo(mapInstance);
    },

    updateMarkers: (stations) => {
        if (!mapInstance) return;
        
        // 1. Clear existing
        markers.forEach(m => mapInstance.removeLayer(m));
        markers = [];

        // 2. Add new markers
        stations.forEach(s => {
            if (!s.Latitude || !s.Longitude) return;
            const lat = parseFloat(s.Latitude);
            const lng = parseFloat(s.Longitude);
            if (isNaN(lat) || isNaN(lng)) return;

            // --- NEW LOGIC: Find Latest Data ---
            let latestVal = 'N/A';
            let latestDate = '';
            let status = 'Normal';
            let statusColor = 'text-green-600';
            let circleColor = CONFIG.COLORS.PRIMARY;

            // Access global data to find the last recorded value
            if (window.STATE && window.STATE.timeSeries) {
                const colName = `WL_${s.StationID}`;
                const data = window.STATE.timeSeries;
                
                // Loop backwards to find the most recent non-null value
                for (let i = data.length - 1; i >= 0; i--) {
                    const val = data[i][colName];
                    if (val !== null && val !== undefined && !isNaN(val)) {
                        latestVal = val.toFixed(2);
                        latestDate = new Date(data[i].key).toLocaleString();
                        
                        // Check Status
                        const warn = parseFloat(s.Warn);
                        const danger = parseFloat(s.Danger);

                        if (!isNaN(danger) && val >= danger) {
                            status = 'DANGER';
                            statusColor = 'text-red-600 font-bold';
                            circleColor = '#ef4444'; // Red Marker
                        } else if (!isNaN(warn) && val >= warn) {
                            status = 'WARNING';
                            statusColor = 'text-orange-500 font-bold';
                            circleColor = '#f97316'; // Orange Marker
                        }
                        break; // Found it, stop looking
                    }
                }
            }

            // Create Marker
            const marker = L.circleMarker([lat, lng], {
                radius: 8,
                fillColor: circleColor,
                color: '#fff',
                weight: 2,
                fillOpacity: 0.9
            }).addTo(mapInstance);
            
            // --- NEW POPUP DESIGN ---
            const popupContent = `
                <div class="min-w-[150px] font-sans">
                    <h3 class="font-bold text-gray-800 text-sm border-b pb-1 mb-2">${s.StationName}</h3>
                    
                    <div class="space-y-1 text-xs">
                        <div class="flex justify-between">
                            <span class="text-gray-500">Latest WL:</span>
                            <span class="font-bold text-gray-900">${latestVal} m</span>
                        </div>
                        <div class="flex justify-between">
                            <span class="text-gray-500">Status:</span>
                            <span class="${statusColor}">${status}</span>
                        </div>
                        <div class="text-[10px] text-gray-400 text-right pb-2">${latestDate}</div>
                        
                        <div class="border-t pt-2 mt-1 grid grid-cols-2 gap-2">
                            <div>
                                <span class="block text-[10px] text-gray-400">Warning</span>
                                <span class="font-semibold text-orange-500">${s.Warn || '-'} m</span>
                            </div>
                            <div>
                                <span class="block text-[10px] text-gray-400">Danger</span>
                                <span class="font-semibold text-red-600">${s.Danger || '-'} m</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            
            marker.bindPopup(popupContent);
            markers.push(marker);
        });

        // 3. Auto Zoom
        if (markers.length > 0) {
            const group = new L.featureGroup(markers);
            mapInstance.fitBounds(group.getBounds(), { padding: [50, 50], maxZoom: 12 });
        }
    }
};
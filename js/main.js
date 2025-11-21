import { db } from './db.js';
import { UI } from './ui.js';
import { MapManager } from './map.js';
import { ChartManager } from './charts.js';
import { Editor } from './editor.js';
import { Report } from './report.js';
import { Help } from './help.js'; // NEW IMPORT

window.STATE = { metadata: [], timeSeries: [], worker: null, climatologyCache: new Map() };

function initWorker() {
    if (window.Worker) {
        window.STATE.worker = new Worker('js/worker.js');
        UI.log("Background Worker started.", "success");
    } else UI.log("Web Workers not supported!", "error");
}

async function init() {
    UI.log("App Initializing...");
    initWorker();
    try {
        await db.open();
        window.STATE.metadata = await db.getMetadata();
        if (window.STATE.metadata && window.STATE.metadata.length > 0) await setupApp();
        else { UI.get('welcome-message').classList.remove('hidden'); UI.log("No metadata found."); }
    } catch (e) {
        UI.log(`INIT ERROR: ${e.message}`, "error");
        UI.get('dashboard-content').classList.remove('hidden'); 
        UI.get('filters-card').classList.remove('hidden');
    }
}

async function setupApp() {
    UI.get('welcome-message').classList.add('hidden');
    UI.get('dashboard-content').classList.remove('hidden');
    UI.get('filters-card').classList.remove('hidden');
    try {
        window.STATE.timeSeries = await db.getAllTimeSeries();
        MapManager.init('map');
        MapManager.updateMarkers(window.STATE.metadata);
        Editor.init(window.STATE.metadata, window.STATE.timeSeries);
        Report.init();
        Help.init(); // NEW INIT
        populateFilters();
        updateDashboard();
        UI.initResizer('vert-resizer', 'map-pane', 'chart-pane', 'vertical', () => { MapManager.init('map'); Plotly.Plots.resize('overview-chart'); });
        UI.initResizer('horiz-resizer', 'overview-top-pane', 'overview-bottom-pane', 'horizontal', () => { MapManager.init('map'); Plotly.Plots.resize('overview-chart'); });
    } catch(e) { UI.log(`Setup Error: ${e.message}`, "error"); }
}

function calculateWMOThresholds(stationId) {
    const colName = `WL_${stationId}`;
    const values = window.STATE.timeSeries.map(row => row[colName]).filter(v => v != null && !isNaN(v)).sort((a, b) => a - b);
    if (values.length === 0) return { q90: null, q95: null };
    return { q90: values[Math.floor(values.length * 0.10)], q95: values[Math.floor(values.length * 0.05)] };
}

function calculateDryStats(stationId, thresholds) {
    const colName = `WL_${stationId}`;
    const validData = window.STATE.timeSeries.filter(d => d[colName] != null).sort((a,b) => a.dt - b.dt);
    if(validData.length === 0) return;
    const current = validData[validData.length - 1];
    const val = current[colName];
    UI.get('dry-stat-current').textContent = `${val.toFixed(2)} m`;
    UI.get('dry-stat-date').textContent = new Date(current.key).toLocaleDateString();
    const past = validData.find(d => d.dt >= current.dt - (30 * 86400000));
    if(past) {
        const diff = val - past[colName];
        const color = diff > 0 ? 'text-blue-600' : 'text-amber-600';
        UI.get('dry-stat-trend').innerHTML = `<span class="${color}">${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(2)} m</span>`;
    } else UI.get('dry-stat-trend').textContent = "--";
    if(thresholds.q90) {
        const gap = val - thresholds.q90;
        UI.get('dry-stat-warn-gap').innerHTML = `<span class="${gap < 0 ? 'text-red-600' : 'text-green-600'}">${gap < 0 ? '' : '+'}${gap.toFixed(2)} m</span>`;
        UI.get('dry-stat-warn-level').textContent = `Q90: ${thresholds.q90.toFixed(2)} m`;
    }
    if(thresholds.q95) {
        const gap = val - thresholds.q95;
        UI.get('dry-stat-danger-gap').innerHTML = `<span class="${gap < 0 ? 'text-red-800 font-bold' : 'text-green-600'}">${gap < 0 ? '' : '+'}${gap.toFixed(2)} m</span>`;
        UI.get('dry-stat-danger-level').textContent = `Q95: ${thresholds.q95.toFixed(2)} m`;
    }
}

function calculateClimatology(stationId) {
    if (window.STATE.climatologyCache.has(stationId)) return window.STATE.climatologyCache.get(stationId);
    const colName = `WL_${stationId}`;
    const dailyStats = new Array(366).fill(null).map(() => ({ sum: 0, count: 0, min: Infinity, max: -Infinity }));
    window.STATE.timeSeries.forEach(row => {
        const val = row[colName];
        if (val != null && !isNaN(val)) {
            const date = new Date(row.key);
            const start = new Date(date.getFullYear(), 0, 0);
            const dayOfYear = Math.floor((date - start) / 86400000);
            if (dayOfYear >= 1 && dayOfYear <= 366) {
                const stats = dailyStats[dayOfYear - 1];
                stats.sum += val; stats.count++;
                if (val < stats.min) stats.min = val;
                if (val > stats.max) stats.max = val;
            }
        }
    });
    const result = dailyStats.map((d, i) => ({ day: i + 1, avg: d.count ? d.sum/d.count : null, min: d.count ? d.min : null, max: d.count ? d.max : null }));
    window.STATE.climatologyCache.set(stationId, result);
    return result;
}

function calculateStats(stationId, stationData, warn, danger) {
    const colName = `WL_${stationId}`;
    const validData = stationData.filter(d => d[colName] != null).sort((a,b) => a.dt - b.dt);
    if (validData.length === 0) return;
    const current = validData[validData.length - 1];
    const currentVal = current[colName];
    UI.get('stat-current-level').textContent = `${currentVal.toFixed(2)} m`;
    UI.get('stat-date').textContent = new Date(current.key).toLocaleString();
    const yesterday = validData.find(d => d.dt >= current.dt - 86400000); 
    if (yesterday) {
        const change = currentVal - yesterday[colName];
        const color = change > 0 ? 'text-blue-600' : 'text-green-600';
        UI.get('stat-change').innerHTML = `<span class="${color}">${change > 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(2)} m</span>`;
    }
    if (warn) {
        const gap = warn - currentVal;
        UI.get('stat-warn-gap').innerHTML = `<span class="${gap < 0 ? 'text-red-600' : 'text-gray-700'}">${gap < 0 ? '+' : ''}${Math.abs(gap).toFixed(2)} m</span>`;
        UI.get('stat-warn-level').textContent = `Warn: ${warn} m`;
    }
    if (danger) {
        const gap = danger - currentVal;
        UI.get('stat-danger-gap').innerHTML = `<span class="${gap < 0 ? 'text-red-600' : 'text-gray-700'}">${gap < 0 ? '+' : ''}${Math.abs(gap).toFixed(2)} m</span>`;
        UI.get('stat-danger-level').textContent = `Danger: ${danger} m`;
    }
}

function getActiveStations() {
    const select = UI.get('station-filter');
    const selectedOptions = Array.from(select.selectedOptions);
    if (selectedOptions.length > 0) return window.STATE.metadata.filter(s => selectedOptions.map(o=>o.value).includes(s.StationID));
    const region = UI.get('region-filter').value;
    const river = UI.get('river-filter').value;
    return window.STATE.metadata.filter(s => (region === 'All' || s.Region === region) && (river === 'All' || s.river === river));
}

function populateFilters() {
    if(!window.STATE.metadata) return;
    const meta = window.STATE.metadata;
    const regions = ['All', ...new Set(meta.map(s => s.Region).filter(Boolean))];
    const rivers = ['All', ...new Set(meta.map(s => s.river).filter(Boolean))];
    UI.populateSelect('region-filter', regions);
    UI.populateSelect('river-filter', rivers);
    UI.populateSelect('update-individual-select', meta, 'StationID', 'StationName');
    
    // POPULATE REPORT RIVER LIST
    const reportRiverSelect = UI.get('report-river-select');
    if(reportRiverSelect) {
        const allRivers = [...new Set(meta.map(s => s.river).filter(Boolean))];
        reportRiverSelect.innerHTML = '<option value="All">All Rivers</option>';
        allRivers.forEach(r => {
            const el = document.createElement('option'); el.value = r; el.textContent = r;
            reportRiverSelect.appendChild(el);
        });
    }

    if (window.STATE.timeSeries.length > 0) {
        const years = [...new Set(window.STATE.timeSeries.map(d => new Date(d.key).getFullYear()))].sort((a,b) => b-a);
        UI.populateSelect('comparison-years', years);
        UI.populateSelect('dry-years-select', years);
    }
    updateStationFilter(); 
}

function updateStationFilter() {
    const activeStations = getActiveStations();
    UI.populateSelect('station-filter', activeStations, 'StationID', 'StationName');
    UI.populateSelect('individual-station-select', activeStations, 'StationID', 'StationName');
    UI.populateSelect('dry-station-select', activeStations, 'StationID', 'StationName');
    UI.populateSelect('editor-station-select', activeStations, 'StationID', 'StationName');
    MapManager.updateMarkers(activeStations);
    updateDashboard();
}

function handleManualStationSelect() {
    const activeStations = getActiveStations();
    MapManager.updateMarkers(activeStations);
    updateDashboard();
}

function renderOverviewTable(data, activeStations) {
    const thead = document.getElementById('data-table-head');
    const tbody = document.getElementById('data-table-body');
    if(!thead || !tbody) return;
    
    const headers = ['DateTime', ...activeStations.map(s => UI.sanitize(s.StationName))];
    thead.innerHTML = `<tr>${headers.map(h => `<th class="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase bg-gray-50 sticky top-0 border-b">${h}</th>`).join('')}</tr>`;

    const sortedData = [...data].sort((a, b) => b.dt - a.dt);
    const recentData = sortedData.slice(0, 50);
    let rowsHtml = '';
    
    recentData.forEach(row => {
        let tds = `<td class="px-4 py-2 whitespace-nowrap text-gray-900 font-medium border-b border-gray-100">${new Date(row.key).toLocaleString()}</td>`;
        activeStations.forEach(s => {
            const val = row[`WL_${s.StationID}`];
            tds += `<td class="px-4 py-2 whitespace-nowrap text-gray-500 border-b border-gray-100">${val != null ? val.toFixed(2) : '-'}</td>`;
        });
        rowsHtml += `<tr class="hover:bg-blue-50 transition-colors">${tds}</tr>`;
    });
    tbody.innerHTML = rowsHtml;
}

function updateDashboard() {
    const activeTabBtn = document.querySelector('.tab-button.active');
    if(!activeTabBtn) return;
    const activeTab = activeTabBtn.dataset.tab;
    const activeStations = getActiveStations();
    
    if (activeTab === 'overview') {
        ChartManager.renderOverview('overview-chart', window.STATE.timeSeries, activeStations);
        renderOverviewTable(window.STATE.timeSeries, activeStations);
    } else if (activeTab === 'by-river') {
        ChartManager.renderRiverCharts('river-charts-container', window.STATE.timeSeries, activeStations);
    } else if (activeTab === 'individual') {
        const stationId = UI.get('individual-station-select').value;
        const station = window.STATE.metadata.find(s => s.StationID === stationId);
        const mode = UI.get('chart-mode-select').value;
        const showWarn = UI.get('toggle-warn').checked;
        const showDanger = UI.get('toggle-danger').checked;
        const showMinMax = UI.get('toggle-stats-minmax').checked;
        const showAvg = UI.get('toggle-stats-avg').checked;
        const showCurrentYear = UI.get('toggle-current-year').checked;
        const selectedYears = Array.from(UI.get('comparison-years').selectedOptions).map(o => o.value);
        
        if(mode === 'seasonal') document.getElementById('year-selector-container').classList.remove('hidden');
        else document.getElementById('year-selector-container').classList.add('hidden');

        if (station) {
            calculateStats(stationId, window.STATE.timeSeries, station.Warn, station.Danger);
            const climData = calculateClimatology(stationId);
            ChartManager.renderIndividual('individual-chart', window.STATE.timeSeries, stationId, station.StationName, { showWarn, showDanger, warnLvl: station.Warn, dangerLvl: station.Danger, mode, selectedYears, showMinMax, showAvg, climatology: climData, showCurrentYear });
        }
    } else if (activeTab === 'dry-season') {
        const stationId = UI.get('dry-station-select').value;
        const station = window.STATE.metadata.find(s => s.StationID === stationId);
        const showWarn = UI.get('dry-toggle-warn').checked;
        const showDanger = UI.get('dry-toggle-danger').checked;
        const selectedYears = Array.from(UI.get('dry-years-select').selectedOptions).map(o => o.value);
        if (station) {
            const thresholds = calculateWMOThresholds(stationId);
            calculateDryStats(stationId, thresholds);
            const climData = calculateClimatology(stationId);
            ChartManager.renderIndividual('dry-chart', window.STATE.timeSeries, stationId, station.StationName, {
                showWarn, showDanger, warnLvl: thresholds.q90, dangerLvl: thresholds.q95,
                mode: 'seasonal', selectedYears: selectedYears, climatology: climData,
                showMinMax: true, showAvg: true, showCurrentYear: true,
                warnLabel: 'Low (Q90)', dangerLabel: 'Drought (Q95)', warnColor: '#eab308', dangerColor: '#854d0e'
            });
        }
    }
}

UI.get('region-filter').addEventListener('change', updateStationFilter);
UI.get('river-filter').addEventListener('change', updateStationFilter);
UI.get('station-filter').addEventListener('change', handleManualStationSelect);

document.querySelectorAll('.tab-button').forEach(btn => {
    btn.addEventListener('click', (e) => {
        UI.toggleView(e.target.dataset.tab);
        updateDashboard();
        setTimeout(() => { MapManager.init('map'); Plotly.Plots.resize('overview-chart'); }, 100);
    });
});

['individual-station-select', 'chart-mode-select', 'comparison-years', 'toggle-warn', 'toggle-danger', 'toggle-stats-minmax', 'toggle-stats-avg', 'toggle-current-year'].forEach(id => {
    const el = UI.get(id); if(el) el.addEventListener('change', updateDashboard);
});

['dry-station-select', 'dry-years-select', 'dry-toggle-warn', 'dry-toggle-danger'].forEach(id => {
    const el = UI.get(id); if(el) el.addEventListener('change', updateDashboard);
});

UI.get('editor-find-btn').addEventListener('click', Editor.findAnomalies);
UI.get('editor-fill-btn').addEventListener('click', Editor.fillGaps);
UI.get('editor-save-btn').addEventListener('click', Editor.save);
UI.get('editor-undo-btn').addEventListener('click', Editor.undo);
UI.get('editor-redo-btn').addEventListener('click', Editor.redo);
UI.get('editor-export-single-btn').addEventListener('click', Editor.exportView);

// --- ROBUST EXPORT FUNCTION (DUAL-ROW HEADER) ---
const exportFullDatabase = () => {
    if (!window.STATE.timeSeries.length) return alert("No data to export.");
    
    // Safety Check
    const saveBtn = document.getElementById('editor-save-btn');
    if (saveBtn && !saveBtn.disabled) {
        if(!confirm("You have unsaved changes in the Editor. They won't be included. Continue?")) return;
    }

    UI.showLoader("Scanning database for all stations...");

    // 1. Collect ALL unique station columns
    const allKeys = new Set();
    window.STATE.timeSeries.forEach(row => {
        Object.keys(row).forEach(key => {
            if (key !== 'key' && key !== 'dt') allKeys.add(key);
        });
    });
    
    // Sort keys (Date first, then WL_Vxxx sorted)
    const sortedKeys = ['Date', ...Array.from(allKeys).filter(k => k !== 'Date').sort()];
    
    // 2. Prepare Data (Map full dataset)
    const sortedData = [...window.STATE.timeSeries].sort((a, b) => a.dt - b.dt);
    const csvData = sortedData.map(row => {
        const cleanRow = { Date: formatDate(new Date(row.key)) };
        sortedKeys.forEach(key => {
            if (key !== 'Date') {
                cleanRow[key] = (row[key] !== undefined && row[key] !== null) ? row[key] : "";
            }
        });
        return cleanRow;
    });

    // 3. Create "Name Row" for readability (Row 2)
    const nameRow = { Date: "STATION NAME" };
    sortedKeys.forEach(key => {
        if (key !== 'Date') {
            const id = key.replace('WL_', '');
            const meta = window.STATE.metadata.find(s => s.StationID === id);
            nameRow[key] = meta ? meta.StationName : id; // Put name in Row 2
        }
    });

    // 4. Combine Rows
    const finalData = [nameRow, ...csvData];

    // 5. Generate CSV with specific column order (Row 1 = IDs)
    const csv = Papa.unparse(finalData, {
        columns: sortedKeys
    });
    
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const link = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0,10);
    link.href = URL.createObjectURL(blob);
    link.download = `BBHydro_Full_Database_${dateStr}.csv`;
    link.click();

    UI.hideLoader();
    UI.log(`Exported ${csvData.length} rows with dual-header structure.`, "success");
};

// --- UTILS ---
const formatDate = (d) => {
    return d.getFullYear() + "-" +
        String(d.getMonth() + 1).padStart(2, '0') + "-" +
        String(d.getDate()).padStart(2, '0') + " " +
        String(d.getHours()).padStart(2, '0') + ":" +
        String(d.getMinutes()).padStart(2, '0') + ":" +
        String(d.getSeconds()).padStart(2, '0');
};

// --- LISTENERS FOR EXPORT ---
UI.get('export-db-btn').addEventListener('click', exportFullDatabase);
UI.get('editor-export-full-btn').addEventListener('click', exportFullDatabase);

// --- IMPORT LOGIC ---
UI.get('update-db-btn').addEventListener('click', async () => {
    UI.log("--- BULK IMPORT ---");
    const metaFile = UI.get('metadata-uploader').files[0];
    const dataFiles = UI.get('file-uploader').files;
    if (!metaFile && dataFiles.length === 0) return alert("Select files.");
    try {
        if (metaFile) {
            UI.showLoader('Parsing Metadata...');
            await new Promise((resolve, reject) => {
                Papa.parse(metaFile, {
                    header: true, skipEmptyLines: true,
                    complete: async (res) => {
                        if (res.data && res.data.length > 0) {
                            await db.saveMetadata(res.data); window.STATE.metadata = res.data; resolve();
                        } else reject(new Error("Metadata empty"));
                    }, error: reject
                });
            });
        }
        if (dataFiles.length > 0) {
            let filesProcessed = 0;
            for (let file of dataFiles) {
                UI.showLoader(`Processing ${file.name}...`);
                await new Promise((resolve, reject) => {
                    window.STATE.worker.postMessage({ type: 'PARSE_CSV', payload: file });
                    const handleMessage = async (e) => {
                        const { type, data, error, msg } = e.data;
                        if (type === 'DEBUG_LOG') UI.log(msg); 
                        else if (type === 'CHUNK_PROCESSED') await db.saveTimeSeriesBatch(data);
                        else if (type === 'COMPLETE') {
                            filesProcessed++; window.STATE.worker.removeEventListener('message', handleMessage); resolve();
                        } else if (type === 'ERROR') {
                            window.STATE.worker.removeEventListener('message', handleMessage); reject(error);
                        }
                    };
                    window.STATE.worker.addEventListener('message', handleMessage);
                });
            }
        }
        UI.log("Done. Reloading...", "success"); setTimeout(() => window.location.reload(), 1000);
    } catch (error) { UI.log(error.message, "error"); UI.hideLoader(); }
});

UI.get('update-individual-btn').addEventListener('click', async () => {
    const stationID = UI.get('update-individual-select').value;
    const file = UI.get('individual-uploader').files[0];
    if (!stationID || !file) return alert("Select station and file.");
    UI.log(`--- MERGING ${stationID} ---`); UI.showLoader(`Merging...`);
    try {
        Papa.parse(file, {
            header: true, skipEmptyLines: true,
            complete: async (results) => {
                const newData = [];
                const colName = `WL_${stationID}`;
                results.data.forEach(row => {
                    const dateStr = row.Date || row.DateTime || row.Time;
                    let date = new Date(dateStr);
                    if(isNaN(date.getTime())) {
                         const parts = dateStr.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
                         if (parts) date = new Date(parts[3], parts[2] - 1, parts[1]);
                    }
                    const valStr = row.Value || row['Water Level'] || row.WL || row[Object.keys(row)[1]]; 
                    const val = parseFloat(valStr);
                    if (!isNaN(date.getTime()) && !isNaN(val)) {
                        newData.push({ key: date.toISOString(), dt: date.getTime(), [colName]: val });
                    }
                });
                await db.mergeIndividualData(newData);
                UI.log("Merge complete. Reloading...", "success"); setTimeout(() => window.location.reload(), 1000);
            }, error: (err) => { UI.log(err.message, "error"); UI.hideLoader(); }
        });
    } catch (e) { UI.log(e.message, "error"); UI.hideLoader(); }
});

UI.get('export-individual-btn').addEventListener('click', () => {
    const stationId = UI.get('individual-station-select').value;
    if(!stationId) return alert("Select station.");
    const colName = `WL_${stationId}`;
    const data = window.STATE.timeSeries.map(r => ({ Date: r.key, Value: r[colName] })).filter(r => r.Value != null);
    const csv = Papa.unparse(data);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8;'}));
    link.download = `${stationId}_export.csv`;
    link.click();
});

UI.get('clear-db-btn').addEventListener('click', async () => {
    if(confirm('Clear all data?')) { await db.clear(); location.reload(); }
});

document.addEventListener('DOMContentLoaded', init);
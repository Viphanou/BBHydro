import { UI } from './ui.js';
import { db } from './db.js';
import { CONFIG } from './config.js';

export const Editor = {
    currentData: [],
    history: [],
    historyIndex: -1,
    anomalies: [],
    
    init: (metadata, allTimeSeries) => {
        const stationSelect = UI.get('editor-station-select');
        stationSelect.innerHTML = metadata.map(s => `<option value="${s.StationID}">${s.StationName}</option>`).join('');
        if (allTimeSeries.length > 0) {
            const years = [...new Set(allTimeSeries.map(d => new Date(d.key).getFullYear()))].sort((a,b) => b-a);
            const yearSelect = UI.get('editor-year-filter');
            yearSelect.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
        }

        stationSelect.addEventListener('change', () => Editor.loadView(window.STATE.timeSeries));
        UI.get('editor-year-filter').addEventListener('change', () => Editor.loadView(window.STATE.timeSeries));
        UI.get('editor-undo-btn').addEventListener('click', Editor.undo);
        UI.get('editor-redo-btn').addEventListener('click', Editor.redo);
        
        // LISTENER FOR "EXPORT THIS STATION"
        UI.get('editor-export-single-btn').addEventListener('click', Editor.exportView);

        if(metadata.length > 0) Editor.loadView(allTimeSeries);
    },

    addToHistory: () => {
        const snapshot = JSON.parse(JSON.stringify(Editor.currentData));
        if (Editor.historyIndex < Editor.history.length - 1) {
            Editor.history = Editor.history.slice(0, Editor.historyIndex + 1);
        }
        Editor.history.push(snapshot);
        Editor.historyIndex++;
        Editor.updateUIState();
    },

    undo: () => {
        if (Editor.historyIndex > 0) {
            Editor.historyIndex--;
            Editor.currentData = JSON.parse(JSON.stringify(Editor.history[Editor.historyIndex]));
            Editor.renderTable(false);
            Editor.renderChart();
            Editor.updateUIState();
        }
    },

    redo: () => {
        if (Editor.historyIndex < Editor.history.length - 1) {
            Editor.historyIndex++;
            Editor.currentData = JSON.parse(JSON.stringify(Editor.history[Editor.historyIndex]));
            Editor.renderTable(false);
            Editor.renderChart();
            Editor.updateUIState();
        }
    },

    loadView: (allTimeSeries) => {
        const stationID = UI.get('editor-station-select').value;
        const year = parseInt(UI.get('editor-year-filter').value);
        const colName = `WL_${stationID}`;
        if (!stationID || isNaN(year)) return;

        Editor.currentData = allTimeSeries
            .filter(d => new Date(d.key).getFullYear() === year)
            .map(d => ({ key: d.key, val: d[colName], original: d[colName], isEdited: false }))
            .sort((a, b) => new Date(a.key) - new Date(b.key));

        Editor.history = [];
        Editor.historyIndex = -1;
        Editor.anomalies = [];
        Editor.addToHistory(); 

        Editor.renderChart();
        Editor.renderTable();
    },

    renderChart: () => {
        const x = Editor.currentData.map(d => new Date(d.key));
        const y = Editor.currentData.map(d => d.val);
        const colors = Editor.currentData.map(d => d.isEdited ? '#f97316' : CONFIG.COLORS.PRIMARY);

        const trace = {
            x: x, y: y, mode: 'lines+markers', type: 'scatter',
            marker: { size: 6, color: colors },
            line: { color: '#ccc', width: 1 },
            text: Editor.currentData.map(d => d.isEdited ? 'Edited' : 'Original'),
            hoverinfo: 'x+y+text'
        };

        const shapes = [];
        Editor.anomalies.forEach(key => {
            const date = new Date(key).getTime();
            shapes.push({
                type: 'rect', x0: date - 43200000, x1: date + 43200000,
                y0: 0, y1: 1, xref: 'x', yref: 'paper', fillcolor: 'rgba(255, 0, 0, 0.2)', line: { width: 0 }
            });
        });

        Plotly.newPlot('editor-chart', [trace], {
            margin: { t: 10, l: 40, r: 20, b: 30 }, height: 200,
            xaxis: { fixedrange: false }, yaxis: { fixedrange: false }, dragmode: 'zoom',
            shapes: shapes
        }, { displayModeBar: false });

        const chartEl = document.getElementById('editor-chart');
        chartEl.on('plotly_click', (data) => {
            const pointIndex = data.points[0].pointIndex;
            const rowData = Editor.currentData[pointIndex];
            Editor.scrollToRow(rowData.key);
        });
    },

    renderTable: (saveToHistory = true) => {
        const tbody = UI.get('editor-table-body');
        let html = '';
        Editor.currentData.forEach((row) => {
            const valDisplay = row.val !== null && row.val !== undefined ? row.val.toFixed(2) : '';
            const statusClass = row.val === null ? 'bg-red-50' : (row.isEdited ? 'bg-orange-50' : '');
            const statusText = row.val === null ? 'Missing' : (row.isEdited ? 'Edited' : 'Original');
            html += `<tr id="row-${row.key.replace(/[:.]/g, '_')}" class="${statusClass} transition-colors duration-500"><td class="px-6 py-2 text-gray-500 text-xs">${new Date(row.key).toLocaleString()}</td><td class="px-6 py-2 font-medium text-gray-900 focus:bg-blue-50 outline-none cursor-text" contenteditable="true" data-key="${row.key}" onblur="window.Editor_handleEdit(this)" onkeydown="if(event.key==='Enter'){this.blur(); return false;}">${valDisplay}</td><td class="px-6 py-2 text-xs text-gray-400">${statusText}</td></tr>`;
        });
        tbody.innerHTML = html;
    },

    scrollToRow: (key) => {
        const rowId = `row-${key.replace(/[:.]/g, '_')}`;
        const row = document.getElementById(rowId);
        if (row) {
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            row.classList.add('bg-blue-100');
            setTimeout(() => row.classList.remove('bg-blue-100'), 1500);
        }
    },

    handleEdit: (cell) => {
        const key = cell.dataset.key;
        let newVal = parseFloat(cell.innerText);
        if (isNaN(newVal)) newVal = null;
        const row = Editor.currentData.find(d => d.key === key);
        if (row && row.val !== newVal) {
            row.val = newVal; row.isEdited = true;
            Editor.addToHistory(); Editor.renderChart(); Editor.renderTable(false);
        }
    },

    findAnomalies: () => {
        const input = prompt("Enter anomaly threshold (meters):\n\nUse 0.2 - 0.5 for Hourly data.\nUse 0.5 - 1.5 for Daily data.", "0.5");
        if (input === null) return; 
        
        const threshold = parseFloat(input);
        if (isNaN(threshold) || threshold <= 0) return alert("Invalid threshold.");

        let count = 0; 
        Editor.anomalies = [];
        
        Editor.currentData.forEach((d, i) => {
            if(i > 0) {
                const prev = Editor.currentData[i-1];
                if (d.val != null && prev.val != null && Math.abs(d.val - prev.val) > threshold) {
                    count++; 
                    Editor.anomalies.push(d.key);
                }
            }
        });
        
        Editor.renderChart();
        alert(`Scan complete using ${threshold}m threshold.\nFound ${count} anomalies (highlighted red).`);
    },

    fillGaps: () => {
        let filled = 0; let madeChanges = false;
        for(let i = 1; i < Editor.currentData.length - 1; i++) {
            const curr = Editor.currentData[i];
            const prev = Editor.currentData[i-1];
            const next = Editor.currentData[i+1];
            if ((curr.val === null || isNaN(curr.val)) && prev.val !== null && next.val !== null) {
                curr.val = (prev.val + next.val) / 2; curr.isEdited = true;
                filled++; madeChanges = true;
            }
        }
        if(madeChanges) { Editor.addToHistory(); Editor.renderTable(); Editor.renderChart(); alert(`Filled ${filled} single-point gaps.`); } else alert("No fillable single-point gaps found.");
    },

    save: async () => {
        const stationID = UI.get('editor-station-select').value;
        const colName = `WL_${stationID}`;
        UI.showLoader('Saving to Database...');
        const updates = [];
        
        Editor.currentData.forEach(row => {
            if(row.isEdited) {
                const globalRow = window.STATE.timeSeries.find(r => r.key === row.key);
                if(globalRow) { 
                    globalRow[colName] = row.val; 
                    updates.push(globalRow); 
                }
            }
        });

        if(updates.length > 0) {
            await db.saveTimeSeriesBatch(updates);
            UI.log(`Saved ${updates.length} corrections to DB.`, "success");
            
            Editor.currentData.forEach(d => d.isEdited = false);
            Editor.renderTable(); Editor.renderChart();
            alert("Changes saved successfully!");
        } else alert("No changes to save.");
        
        UI.hideLoader();
    },

    exportView: () => {
        const stationID = UI.get('editor-station-select').value;
        const year = UI.get('editor-year-filter').value;
        
        if (Editor.currentData.length === 0) return alert("No data loaded in editor view.");

        const exportData = Editor.currentData.map(row => ({
            DateTime: new Date(row.key).toLocaleString(),
            'Water Level (m)': row.val !== null && row.val !== undefined ? row.val.toFixed(2) : '',
            Status: row.isEdited ? 'EDITED' : (row.val === null ? 'MISSING' : 'ORIGINAL')
        }));

        const csv = Papa.unparse(exportData);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        
        link.href = URL.createObjectURL(blob);
        link.download = `BBHydro_Edited_${stationID}_${year}.csv`;
        link.click();
        
        UI.log(`Exported current edited view for ${stationID} (${year}).`, "success");
    },

    updateUIState: () => {
        UI.get('editor-undo-btn').disabled = (Editor.historyIndex <= 0);
        UI.get('editor-redo-btn').disabled = (Editor.historyIndex >= Editor.history.length - 1);
        const hasChanges = Editor.currentData.some(d => d.isEdited);
        UI.get('editor-save-btn').disabled = !hasChanges;
        UI.get('editor-status').textContent = hasChanges ? "Unsaved changes" : "All changes saved";
        UI.get('editor-status').className = hasChanges ? "text-xs text-center text-orange-500 font-bold" : "text-xs text-center text-green-600";
    }
};
window.Editor_handleEdit = Editor.handleEdit;
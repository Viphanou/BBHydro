import { UI } from './ui.js';
import { CONFIG } from './config.js';

export const Report = {
    init: () => {
        const yearSelect = UI.get('report-year');
        if (yearSelect) {
            const currentYear = new Date().getFullYear();
            yearSelect.innerHTML = '';
            for(let y = currentYear; y >= currentYear - 10; y--) {
                yearSelect.innerHTML += `<option value="${y}">${y}</option>`;
            }
        }

        // Week Selector
        const weekSelect = UI.get('report-week');
        if(weekSelect) {
            weekSelect.innerHTML = '';
            const ordinals = ["", "1st", "2nd", "3rd", "4th", "5th"];
            for(let w = 1; w <= 53; w++) {
                const d = new Date(new Date().getFullYear(), 0, 1 + (w - 1) * 7);
                const m = d.toLocaleString('default', {month:'short'});
                const weekOfMonth = Math.ceil(d.getDate()/7);
                weekSelect.innerHTML += `<option value="${w}">Week ${w} (${ordinals[weekOfMonth]} of ${m})</option>`;
            }
        }

        // Toggle Inputs
        const typeSelect = UI.get('report-type');
        if(typeSelect) {
            typeSelect.addEventListener('change', () => {
                const type = typeSelect.value;
                const monthSel = UI.get('report-month');
                const weekSel = UI.get('report-week');
                if(type === 'Weekly') {
                    monthSel.classList.add('hidden');
                    weekSel.classList.remove('hidden');
                } else if (type === 'Monthly') {
                    monthSel.classList.remove('hidden');
                    weekSel.classList.add('hidden');
                } else {
                    monthSel.classList.add('hidden');
                    weekSel.classList.add('hidden');
                }
            });
        }

        const genBtn = UI.get('generate-report-btn');
        if(genBtn) genBtn.addEventListener('click', Report.generate);
        const printBtn = UI.get('print-report-btn');
        if(printBtn) printBtn.addEventListener('click', () => window.print());
        const aiBtn = UI.get('generate-ai-btn');
        if(aiBtn) aiBtn.addEventListener('click', Report.generateAI);
    },

    // --- HELPER: Calculate Historical Stats ---
    getHistoricalContext: (stationId, type, month, week) => {
        const colName = `WL_${stationId}`;
        const allData = window.STATE.timeSeries.filter(d => d[colName] != null);
        if(allData.length === 0) return null;

        let historicalData = [];
        if (type === 'Monthly') {
            historicalData = allData.filter(d => new Date(d.key).getMonth() === month);
        } else if (type === 'Weekly') {
             historicalData = allData.filter(d => {
                 const date = new Date(d.key);
                 const start = new Date(date.getFullYear(), 0, 1);
                 const currentWeek = Math.ceil((((date - start) / 86400000) + start.getDay() + 1) / 7);
                 return currentWeek === week;
             });
        } else {
            historicalData = allData;
        }

        if (historicalData.length === 0) return null;
        const values = historicalData.map(d => d[colName]);
        const avg = values.reduce((a,b)=>a+b,0) / values.length;
        return { avg, min: Math.min(...values), max: Math.max(...values) };
    },

    calculateWMO: (stationId) => {
        const colName = `WL_${stationId}`;
        const vals = window.STATE.timeSeries.map(d => d[colName]).filter(v => v != null && !isNaN(v)).sort((a,b)=>a-b);
        if(vals.length === 0) return { q90: null, q95: null };
        return { q90: vals[Math.floor(vals.length * 0.10)], q95: vals[Math.floor(vals.length * 0.05)] };
    },

    generate: () => {
        try {
            const river = UI.get('report-river-select').value; 
            const type = UI.get('report-type').value; 
            const groupByType = UI.get('report-group').value; 
            const year = parseInt(UI.get('report-year').value);
            const month = parseInt(UI.get('report-month').value); 
            const week = parseInt(UI.get('report-week').value);
            
            const { start, end, label, isDrySeason } = Report.getDateRange(type, year, month, week);
            
            // --- 1. UPDATE DOCUMENT TITLE FOR PDF FILENAME ---
            // Format: "Weekly Report Week 1 2025-01-07_14-30"
            const now = new Date();
            const timeStr = `${now.getFullYear()}-${(now.getMonth()+1).toString().padStart(2,'0')}-${now.getDate().toString().padStart(2,'0')}_${now.getHours()}-${now.getMinutes()}`;
            const safeLabel = label.replace(/[^a-zA-Z0-9 ]/g, ""); // Remove slashes
            document.title = `${safeLabel} ${timeStr}`;

            if (!window.STATE.timeSeries || window.STATE.timeSeries.length === 0) {
                alert("No data loaded. Please Import Data first.");
                return;
            }

            const filteredData = window.STATE.timeSeries.filter(d => d.dt >= start && d.dt <= end);
            if (filteredData.length === 0) return alert(`No data found for ${label}.`);

            const container = UI.get('report-preview');
            container.innerHTML = ''; 

            const header = document.createElement('div');
            header.className = 'report-header';
            header.innerHTML = `
                <div>
                    <h1 class="text-2xl font-bold text-gray-800">Hydrological Report</h1>
                    <p class="text-sm text-gray-500">Period: <strong>${label}</strong> | Focus: ${river === 'All' ? 'All Rivers' : river}</p>
                    <p class="text-xs text-gray-400 mt-1 italic">
                        ${isDrySeason ? "Dry Season Analysis (Checks Q90/Q95 & Low Flow Anomalies)" : "Wet Season Analysis (Checks Flood Thresholds)"}
                    </p>
                </div>
                <div class="text-right"><p class="text-xs text-gray-400">Generated: ${new Date().toLocaleString()}</p><p class="text-xs font-bold text-blue-600">BBHydro System</p></div>
            `;
            container.appendChild(header);

            const aiSection = document.createElement('div');
            aiSection.id = 'report-ai-analysis';
            aiSection.className = 'mb-8 p-4 bg-purple-50 border-l-4 border-purple-500 text-sm text-gray-700 hidden';
            container.appendChild(aiSection);

            const stations = window.STATE.metadata;
            const targetStations = river === 'All' ? stations : stations.filter(s => s.river === river);
            
            if(targetStations.length === 0) return alert("No stations found for this river.");

            const groups = Report.groupStations(targetStations, groupByType);

            Object.keys(groups).forEach(groupName => {
                const groupStations = groups[groupName];
                const section = document.createElement('div');
                section.className = 'report-section';
                section.innerHTML = `<h2 class="text-lg font-bold text-gray-700 border-b border-gray-300 mb-4 pb-1">${groupName}</h2>`;
                
                const table = Report.createSummaryTable(groupStations, filteredData, isDrySeason, type, month, week);
                section.appendChild(table);

                const chartDiv = document.createElement('div');
                chartDiv.id = `report-chart-${groupName.replace(/[^a-zA-Z0-9]/g, '-')}`;
                chartDiv.className = 'h-64 w-full mt-4 border border-gray-100 rounded';
                section.appendChild(chartDiv);

                container.appendChild(section);

                setTimeout(() => {
                    Report.renderStaticChart(chartDiv.id, groupStations, filteredData);
                }, 100);
            });

            const printBtn = UI.get('print-report-btn');
            if(printBtn) printBtn.classList.remove('hidden');

            const aiBtn = UI.get('generate-ai-btn');
            if(aiBtn) { aiBtn.disabled = false; aiBtn.classList.remove('opacity-50'); }
            
            window.STATE.currentReportStats = Report.getStatsForAI(targetStations, filteredData, isDrySeason, type, month, week);
            UI.log("Report Generated.", "success");

        } catch (e) {
            console.error(e);
            UI.log(`Report Error: ${e.message}`, "error");
        }
    },

    getDateRange: (type, year, month, week) => {
        let start, end, label, isDrySeason;
        
        if (type === 'Weekly') {
            const jan1 = new Date(year, 0, 1);
            const startDate = new Date(year, 0, 1 + (week - 1) * 7);
            const endDate = new Date(startDate);
            endDate.setDate(startDate.getDate() + 6);
            endDate.setHours(23, 59, 59);
            
            start = startDate.getTime();
            end = endDate.getTime();
            label = `Weekly Report - Week ${week} (${startDate.toLocaleDateString()} - ${endDate.toLocaleDateString()})`;
            const m = startDate.getMonth();
            isDrySeason = (m >= 10 || m <= 4);

        } else if (type === 'Yearly') {
            start = new Date(year, 0, 1).getTime();
            end = new Date(year, 11, 31, 23, 59).getTime();
            label = `Annual Report - ${year}`;
            isDrySeason = null; 
        } else {
            start = new Date(year, month, 1).getTime();
            end = new Date(year, month + 1, 0, 23, 59).getTime();
            label = `Monthly Report - ${new Date(year, month).toLocaleString('default', { month: 'long' })} ${year}`;
            isDrySeason = (month >= 10 || month <= 4);
        }
        return { start, end, label, isDrySeason };
    },

    groupStations: (stations, groupBy) => {
        const groups = {};
        stations.forEach(s => {
            const key = groupBy === 'River' ? (s.river || 'Other') : s.StationName;
            if (!groups[key]) groups[key] = [];
            groups[key].push(s);
        });
        return groups;
    },

    // --- UPDATED TABLE: Added "Latest" Column ---
    createSummaryTable: (stations, data, isDrySeason, type, month, week) => {
        const table = document.createElement('table');
        table.className = 'min-w-full text-sm text-left text-gray-600 border-collapse mt-4';
        
        // ADDED "Latest" Header
        let thead = `<thead><tr class="bg-gray-100 text-gray-700 border-b"><th class="p-2">Station</th><th class="p-2">Latest (m)</th><th class="p-2">Min</th><th class="p-2">Max</th><th class="p-2">Avg</th><th class="p-2">Hist. Avg</th><th class="p-2">Status</th></tr></thead>`;
        let tbody = '<tbody>';

        stations.forEach(s => {
            const colName = `WL_${s.StationID}`;
            
            // Get data for this station and SORT by time to find Latest
            const stationRows = data
                .filter(d => d[colName] != null)
                .sort((a, b) => a.dt - b.dt);

            if (stationRows.length > 0) {
                const vals = stationRows.map(d => d[colName]);
                
                // Find Latest Value (Last item in sorted array)
                const latestVal = vals[vals.length - 1].toFixed(2);
                
                const min = Math.min(...vals).toFixed(2);
                const max = Math.max(...vals).toFixed(2);
                const avg = (vals.reduce((a,b)=>a+b,0) / vals.length).toFixed(2);
                
                const hist = Report.getHistoricalContext(s.StationID, type, month, week);
                const histAvg = hist ? hist.avg.toFixed(2) : '-';

                let status = '<span class="text-green-600 bg-green-50 px-2 py-0.5 rounded text-xs">Normal</span>';
                
                if (isDrySeason === false || isDrySeason === null) { 
                    if (s.Danger && max >= s.Danger) status = `<span class="text-red-600 bg-red-50 font-bold">Flood Danger</span>`;
                    else if (s.Warn && max >= s.Warn) status = `<span class="text-orange-600 bg-orange-50 font-bold">Flood Warn</span>`;
                }
                if (isDrySeason === true || isDrySeason === null) {
                    const wmo = Report.calculateWMO(s.StationID);
                    if (wmo.q95 && min <= wmo.q95) status = `<span class="text-amber-800 bg-amber-50 font-bold">Severe Drought</span>`;
                    else if (wmo.q90 && min <= wmo.q90) status = `<span class="text-yellow-600 bg-yellow-50 font-bold">Low Water</span>`;
                }

                // ADDED Latest Value to Row
                tbody += `<tr class="border-b hover:bg-gray-50"><td class="p-2 font-medium text-gray-900">${s.StationName}</td><td class="p-2 font-bold text-blue-700">${latestVal}</td><td class="p-2">${min}</td><td class="p-2">${max}</td><td class="p-2">${avg}</td><td class="p-2 text-blue-600">${histAvg}</td><td class="p-2 text-xs">${status}</td></tr>`;
            } else {
                tbody += `<tr class="border-b"><td class="p-2">${s.StationName}</td><td colspan="6" class="p-2 text-gray-400 italic">No Data</td></tr>`;
            }
        });

        table.innerHTML = `${thead}${tbody}</tbody>`;
        return table;
    },

    renderStaticChart: (divId, stations, data) => {
        const traces = stations.map(s => {
            const colName = `WL_${s.StationID}`;
            const pts = data.filter(d => d[colName] != null);
            if(pts.length === 0) return null;
            return { x: pts.map(d => new Date(d.key)), y: pts.map(d => d[colName]), mode: 'lines', name: s.StationName, line: { width: 2 } };
        }).filter(t => t !== null);

        if (traces.length === 0) return;

        Plotly.newPlot(divId, traces, {
            margin: { t: 30, r: 20, l: 50, b: 100 }, 
            height: 250,
            xaxis: { title: 'Date', showgrid: true }, 
            yaxis: { title: 'Level (m)', showgrid: true },
            showlegend: true, 
            legend: { orientation: 'h', y: -0.5, x: 0.5, xanchor: 'center' }
        }, { staticPlot: true });
    },

    getStatsForAI: (stations, data, isDrySeason, type, month, week) => {
        let summary = `DATA SUMMARY (${isDrySeason ? 'Dry Season Focus' : 'Wet Season Focus'}):\n`;
        
        stations.forEach(s => {
            const colName = `WL_${s.StationID}`;
            // Ensure sorting for latest value
            const stationRows = data.filter(d => d[colName] != null).sort((a, b) => a.dt - b.dt);
            
            if(stationRows.length > 0) {
                const vals = stationRows.map(d => d[colName]);
                const latest = vals[vals.length-1].toFixed(2); // Get Latest
                const max = Math.max(...vals).toFixed(2);
                const min = Math.min(...vals).toFixed(2);
                const avg = (vals.reduce((a,b)=>a+b,0) / vals.length).toFixed(2);
                
                const hist = Report.getHistoricalContext(s.StationID, type, month, week);
                const histAvg = hist ? hist.avg.toFixed(2) : 'N/A';
                
                let diff = "N/A";
                if(hist) {
                    const d = avg - hist.avg;
                    diff = `${d > 0 ? '+' : ''}${d.toFixed(2)}m`;
                }

                let status = [];
                if (s.Danger && max >= s.Danger) status.push(`FLOOD DANGER (>${s.Danger}m)`);
                else if (s.Warn && max >= s.Warn) status.push(`Flood Warning (>${s.Warn}m)`);
                
                const wmo = Report.calculateWMO(s.StationID);
                if (wmo.q95 && min <= wmo.q95) status.push(`SEVERE DROUGHT (< Q95 ${wmo.q95.toFixed(2)}m)`);
                else if (wmo.q90 && min <= wmo.q90) status.push(`Low Water (< Q90 ${wmo.q90.toFixed(2)}m)`);
                
                const statusStr = status.length > 0 ? status.join(" & ") : "Normal";
                
                summary += `- Station: ${s.StationName}\n  Latest: ${latest}m | Current Avg: ${avg}m | Hist. Avg: ${histAvg}m (Diff: ${diff})\n  Min: ${min}m, Max: ${max}m.\n  Status: ${statusStr}\n\n`;
            }
        });
        return summary;
    },

    generateAI: async () => {
        let apiKey = UI.get('gemini-api-key').value;
        apiKey = apiKey ? apiKey.trim() : '';
        const lang = UI.get('ai-language').value;
        const reportData = window.STATE.currentReportStats; 

        if(!apiKey) return alert("Please enter a Gemini API Key.");
        if(!reportData) return alert("Please generate the report first.");

        const btn = UI.get('generate-ai-btn');
        const originalText = btn.textContent;
        btn.textContent = "Thinking...";
        btn.disabled = true;

        UI.log("Sending data to Gemini AI...");

        const prompt = `
**ACT AS ROLE:** Hydrology Division.
**OBJECTIVE:** Produce a robust Hydrology Report based on the provided data.
**TONE:** Technical, objective, analytical, and authoritative.
**LANGUAGE:** ${lang}.

---

### 1. REPORT CONTEXT
* **Period:** ${reportData.period}
* **Season Context:** ${reportData.context} (Note: In Laos, Jun-Oct is Wet Season, Nov-May is Dry Season).

### 2. INPUT DATA (With Historical Comparisons)
${reportData.stats}

---

### 3. INSTRUCTIONS
Perform forensic hydrologic analysis. Compare current levels against the "Hist. Avg" (Historical Average) provided in the data.

**Structure your response as follows:**

#### 1. Executive Summary
Briefly state watershed conditions. Explicitly mention if this period is wetter or drier than the historical average.

#### 2. Hydrologic Analysis
* **Deviation from Normal:** Analyze the "Diff" values. Are we experiencing anomalies?
* **Trends:** Are water levels rising or falling?
* **Extremes:** Highlight specific stations that hit Min/Max records or Warning levels.

#### 3. Critical Assessment & Recommendations
* **Risks:** Identify immediate Flood or Drought risks based on the "Status" flags.
* **Action:** Provide 1-2 actionable recommendations for river monitoring.

**SIGN OFF:** Prepared By: Hydrology Division.
`;

        try {
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
            });

            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.error?.message || "API Error");
            }

            const json = await response.json();
            const text = json.candidates[0].content.parts[0].text;

            const aiDiv = document.getElementById('report-ai-analysis');
            const parsedText = (typeof marked !== 'undefined') ? marked.parse(text) : text;
            
            aiDiv.innerHTML = `<h3 class="font-bold text-purple-800 mb-2 text-lg">✨ Hydrologist Analysis (${lang})</h3><div class="prose prose-sm text-gray-800 leading-relaxed">${parsedText}</div>`;
            aiDiv.classList.remove('hidden');
            UI.log("AI Analysis Complete.", "success");

        } catch (e) {
            console.error(e);
            UI.log(`AI Failed: ${e.message}`, "error");
            alert(`AI Error: ${e.message}`);
        } finally {
            btn.textContent = originalText;
            btn.disabled = false;
        }
    }
};
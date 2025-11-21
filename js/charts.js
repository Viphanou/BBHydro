import { CONFIG } from './config.js';

export const ChartManager = {
    renderOverview: (elementId, data, stations) => {
        if (!data || data.length === 0) return;
        data.sort((a, b) => a.dt - b.dt);
        const stationsToRender = stations.length > 15 ? stations.slice(0, 15) : stations;
        const traces = stationsToRender.map(s => {
            const colName = `WL_${s.StationID}`;
            const x = [], y = [];
            data.forEach(row => { if (row[colName] != null) { x.push(new Date(row.key)); y.push(row[colName]); } });
            return { x, y, mode: 'lines', name: s.StationName, line: { width: 1.5 } };
        });
        const validTraces = traces.filter(t => t.y.length > 0);
        if (validTraces.length === 0) return;
        Plotly.newPlot(elementId, validTraces, {
            title: `Water Level Overview (${validTraces.length} stations)`,
            dragmode: 'zoom', margin: { t: 50, r: 20, l: 60, b: 100 },
            xaxis: { title: 'Date', automargin: true }, yaxis: { title: 'Level (m)', fixedrange: false },
            showlegend: true, legend: { orientation: 'h', y: -0.25, x: 0.5, xanchor: 'center' }
        }, CONFIG.CHART_CONFIG);
    },

    renderRiverCharts: (containerId, data, stations) => {
        const container = document.getElementById(containerId);
        container.innerHTML = ''; 
        const rivers = [...new Set(stations.map(s => s.river).filter(Boolean))];
        rivers.forEach(river => {
            const riverStations = stations.filter(s => s.river === river);
            const div = document.createElement('div');
            div.className = 'card p-2 shadow-sm border border-gray-200';
            div.innerHTML = `<div id="chart-river-${river.replace(/\s+/g, '-')}" class="h-80 w-full"></div>`;
            container.appendChild(div);
            const traces = riverStations.map(s => ({
                x: data.map(row => new Date(row.key)), y: data.map(row => row[`WL_${s.StationID}`]),
                mode: 'lines', name: s.StationName
            })).filter(t => t.y.some(val => val != null));
            if(traces.length > 0) {
                Plotly.newPlot(div.firstChild.id, traces, {
                    title: `${river} River`, dragmode: 'zoom',
                    margin: { t: 50, r: 20, l: 50, b: 80 }, xaxis: { title: '' }, yaxis: { title: 'm' },
                    showlegend: true, legend: { orientation: 'h', y: -0.25, x: 0.5, xanchor: 'center' }
                }, CONFIG.CHART_CONFIG);
            }
        });
    },

    renderIndividual: (elementId, data, stationId, stationName, options = {}) => {
        const { 
            showWarn, showDanger, warnLvl, dangerLvl, 
            mode = 'continuous', selectedYears = [], showMinMax = false, showAvg = false, climatology = null, showCurrentYear = true,
            warnLabel = 'Warning', dangerLabel = 'Danger', warnColor = 'orange', dangerColor = 'red'
        } = options;

        const colName = `WL_${stationId}`;
        const stationData = data.filter(d => d[colName] != null).map(d => ({
            date: new Date(d.key), val: d[colName], year: new Date(d.key).getFullYear(),
            seasonalDate: new Date(2000, new Date(d.key).getMonth(), new Date(d.key).getDate(), new Date(d.key).getHours())
        })).sort((a, b) => a.date - b.date);

        if (stationData.length === 0) return;

        const traces = [];
        const shapes = [];
        const currentYear = new Date().getFullYear();

        if (mode === 'seasonal' && climatology) {
            const xDates = climatology.map(d => new Date(2000, 0, d.day)); 
            if (showMinMax) {
                traces.push({ x: xDates, y: climatology.map(c => c.min), mode: 'lines', line: { width: 0 }, name: 'Min', showlegend: false, hoverinfo: 'skip' });
                traces.push({ x: xDates, y: climatology.map(c => c.max), mode: 'lines', fill: 'tonexty', fillcolor: 'rgba(180, 180, 180, 0.2)', line: { width: 0 }, name: 'Min-Max Range', hoverinfo: 'skip' });
            }
            if (showAvg) traces.push({ x: xDates, y: climatology.map(c => c.avg), mode: 'lines', line: { color: '#4b5563', width: 2, dash: 'dash' }, name: 'Long Term Avg' });
        }

        if (mode === 'continuous') {
            traces.push({ x: stationData.map(d => d.date), y: stationData.map(d => d.val), mode: 'lines', name: 'Water Level', line: { color: CONFIG.COLORS.PRIMARY, width: 2 } });
            const xStart = stationData[0].date; const xEnd = stationData[stationData.length - 1].date;
            if(showWarn && warnLvl) shapes.push({ type: 'line', x0: xStart, x1: xEnd, y0: warnLvl, y1: warnLvl, line: { color: warnColor, dash: 'dash', width: 2 } });
            if(showDanger && dangerLvl) shapes.push({ type: 'line', x0: xStart, x1: xEnd, y0: dangerLvl, y1: dangerLvl, line: { color: dangerColor, dash: 'dot', width: 2 } });
        } else if (mode === 'seasonal') {
            if (showCurrentYear) {
                const currentData = stationData.filter(d => d.year === currentYear);
                if (currentData.length > 0) {
                    traces.push({ x: currentData.map(d => d.seasonalDate), y: currentData.map(d => d.val), mode: 'lines', name: `${currentYear} (Current)`, line: { color: CONFIG.COLORS.PRIMARY, width: 3 } });
                }
            }
            const colors = ['#9333ea', '#db2777', '#ea580c', '#65a30d', '#0891b2'];
            selectedYears.forEach((yearStr, idx) => {
                const year = parseInt(yearStr);
                if (year === currentYear) return;
                const yearData = stationData.filter(d => d.year === year);
                if (yearData.length > 0) {
                    traces.push({ x: yearData.map(d => d.seasonalDate), y: yearData.map(d => d.val), mode: 'lines', name: `${year}`, line: { color: colors[idx % colors.length], width: 1.5 }, opacity: 0.8 });
                }
            });
            const xStart = new Date(2000, 0, 1); const xEnd = new Date(2000, 11, 31);
            if(showWarn && warnLvl) shapes.push({ type: 'line', x0: xStart, x1: xEnd, y0: warnLvl, y1: warnLvl, line: { color: warnColor, dash: 'dash' } });
            if(showDanger && dangerLvl) shapes.push({ type: 'line', x0: xStart, x1: xEnd, y0: dangerLvl, y1: dangerLvl, line: { color: dangerColor, dash: 'dot' } });
        }

        Plotly.newPlot(elementId, traces, {
            title: { text: stationName, y: 0.95 }, dragmode: 'zoom', hovermode: 'x unified',
            xaxis: { type: 'date', tickformat: mode === 'seasonal' ? '%b %d' : '%Y-%m-%d', title: mode === 'seasonal' ? 'Day of Year' : 'Date' },
            yaxis: { title: 'Water Level (m)' }, shapes: shapes,
            margin: { t: 60, l: 60, r: 30, b: 80 }, legend: { orientation: 'h', y: -0.25, x: 0.5, xanchor: 'center' }
        }, CONFIG.CHART_CONFIG);
    }
};
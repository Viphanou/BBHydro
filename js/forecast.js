import { UI } from './ui.js';
import { CONFIG } from './config.js';

export const Forecast = {
    init: () => {
        // Listeners
        const riverSelect = UI.get('forecast-river-select');
        if (riverSelect) riverSelect.addEventListener('change', Forecast.populateStations);

        UI.get('forecast-upstream-select').addEventListener('change', Forecast.resetResult);
        UI.get('forecast-downstream-select').addEventListener('change', Forecast.resetResult);
        UI.get('run-forecast-btn').addEventListener('click', Forecast.run);
        
        // Populate Initial Rivers
        if (window.STATE.metadata.length > 0) {
            const rivers = [...new Set(window.STATE.metadata.map(s => s.river).filter(Boolean))];
            UI.populateSelect('forecast-river-select', rivers);
            // Trigger initial station population
            Forecast.populateStations();
        }
    },

    populateStations: () => {
        const river = UI.get('forecast-river-select').value;
        if (!river) return;

        // 1. Filter Stations by River
        let stations = window.STATE.metadata.filter(s => s.river === river);

        // 2. SMART SORT: Sort by Latitude (Descending)
        // Assumption: Higher Latitude (North) is Upstream for Mekong/region.
        stations.sort((a, b) => parseFloat(b.Latitude) - parseFloat(a.Latitude));

        // 3. Populate Dropdowns
        // Upstream can be any station except the very last one
        UI.populateSelect('forecast-upstream-select', stations.slice(0, -1), 'StationID', 'StationName');
        
        // Downstream can be any station except the very first one
        UI.populateSelect('forecast-downstream-select', stations.slice(1), 'StationID', 'StationName');
        
        // Select logical defaults (1st and 2nd)
        if (stations.length >= 2) {
            UI.get('forecast-upstream-select').selectedIndex = 0;
            UI.get('forecast-downstream-select').selectedIndex = 0; // Which is actually the 2nd station due to slice
        }
    },

    resetResult: () => {
        UI.get('forecast-results').classList.add('hidden');
    },

    run: () => {
        const upID = UI.get('forecast-upstream-select').value;
        const downID = UI.get('forecast-downstream-select').value;
        const method = UI.get('forecast-method').value;
        const days = parseInt(UI.get('forecast-days').value);

        if (upID === downID) return alert("Upstream and Downstream stations cannot be the same.");
        
        UI.showLoader("Calculating Lag & Regression...");

        setTimeout(() => {
            try {
                const result = Forecast.calculateForecast(upID, downID, method, days);
                Forecast.renderChart(result, upID, downID);
                Forecast.renderStats(result);
                UI.get('forecast-results').classList.remove('hidden');
            } catch (e) {
                console.error(e);
                alert("Forecasting Error: " + e.message);
            } finally {
                UI.hideLoader();
            }
        }, 100);
    },

    // --- CORE MATH ENGINE ---
    calculateForecast: (upID, downID, method, forecastDays) => {
        const upCol = `WL_${upID}`;
        const downCol = `WL_${downID}`;
        const data = window.STATE.timeSeries;

        // 1. Align Data
        const pairedData = [];
        data.forEach(d => {
            if (d[upCol] != null && d[downCol] != null) {
                pairedData.push({ dt: d.dt, up: d[upCol], down: d[downCol], date: new Date(d.key) });
            }
        });
        pairedData.sort((a, b) => a.dt - b.dt);

        if (pairedData.length < 100) throw new Error("Not enough overlapping data points for regression (need >100).");

        // 2. Find Best Lag (Cross Correlation)
        // We check lags from 0 to 10 days
        let bestLag = 0;
        let bestCorrelation = -1;

        for (let lag = 0; lag <= 10; lag++) {
            // Create shifted arrays
            let sumProduct = 0;
            let sumUp = 0;
            let sumDown = 0;
            let count = 0;
            
            // Simple Pearson Correlation approximation loop
            for (let i = 0; i < pairedData.length - lag; i++) {
                const upVal = pairedData[i].up;           // Upstream at T
                const downVal = pairedData[i + lag].down; // Downstream at T + Lag
                sumProduct += upVal * downVal;
                sumUp += upVal * upVal;
                sumDown += downVal * downVal;
                count++;
            }
            
            const correlation = sumProduct / Math.sqrt(sumUp * sumDown);
            if (correlation > bestCorrelation) {
                bestCorrelation = correlation;
                bestLag = lag;
            }
        }

        // 3. Build Regression Model (y = mx + c) based on Best Lag
        // X = Upstream(t - lag), Y = Downstream(t)
        let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0, n = 0;
        
        for (let i = 0; i < pairedData.length - bestLag; i++) {
            const x = pairedData[i].up;
            const y = pairedData[i + bestLag].down;
            sumX += x;
            sumY += y;
            sumXY += x * y;
            sumXX += x * x;
            n++;
        }

        const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
        const intercept = (sumY - slope * sumX) / n;

        // 4. Generate Forecast
        // We take the *actual* recent upstream data to predict *future* downstream
        const lastDataIdx = data.length - 1;
        const forecastPoints = [];
        
        // Get recent observed data for context
        const recentObserved = [];
        for(let i = lastDataIdx - 30; i <= lastDataIdx; i++) {
            if(data[i][downCol] != null) {
                recentObserved.push({ date: new Date(data[i].key), val: data[i][downCol] });
            }
        }

        // Predict next 'forecastDays'
        // Note: We can only predict as far as the Lag allows using *measured* upstream data.
        // If Forecast Days > Lag, we technically need to forecast the upstream station first!
        // For robust simplicity, we will assume Upstream holds steady or follows trend if we run out of lag.
        
        // Let's grab the very latest Upstream values to drive the prediction
        const latestTime = data[lastDataIdx].dt;
        
        for(let i = 1; i <= forecastDays; i++) {
            const targetTime = latestTime + (i * 86400000); // +1 Day
            
            // To predict Downstream at T+i, we need Upstream at (T+i) - Lag
            // If (T+i - Lag) is in the past, we have real data! 
            // If it's in the future, we assume persistence (last known value).
            
            const lookbackTime = targetTime - (bestLag * 86400000);
            
            // Find upstream value at lookbackTime
            let driverValue = null;
            // Search data for closest match
            // Optimization: Just look at the end of the array
            for(let k = data.length-1; k >= 0; k--) {
                if (Math.abs(data[k].dt - lookbackTime) < 43200000) { // Within 12 hours
                    driverValue = data[k][upCol];
                    break;
                }
            }
            
            // If we need future upstream data (lag is short), use the very last known upstream value (Persistence)
            if (driverValue == null) driverValue = data[data.length-1][upCol];

            if (driverValue != null) {
                let predicted = (slope * driverValue) + intercept;
                forecastPoints.push({
                    date: new Date(targetTime),
                    val: predicted,
                    isProjected: true
                });
            }
        }

        return {
            recentObserved,
            forecastPoints,
            stats: {
                lag: bestLag,
                correlation: bestCorrelation.toFixed(3),
                formula: `Q_down = ${slope.toFixed(2)} * Q_up(t-${bestLag}d) + ${intercept.toFixed(2)}`
            }
        };
    },

    renderChart: (result, upID, downID) => {
        const obsTrace = {
            x: result.recentObserved.map(d => d.date),
            y: result.recentObserved.map(d => d.val),
            mode: 'lines',
            name: 'Observed Level',
            line: { color: 'blue', width: 3 }
        };

        const predTrace = {
            x: result.forecastPoints.map(d => d.date),
            y: result.forecastPoints.map(d => d.val),
            mode: 'lines+markers',
            name: 'Forecast (Regression)',
            line: { color: 'orange', width: 2, dash: 'dot' },
            marker: { size: 6 }
        };

        // Stitch them together for visual continuity
        // Add last observed point to start of prediction
        if(result.recentObserved.length > 0) {
            const lastObs = result.recentObserved[result.recentObserved.length-1];
            predTrace.x.unshift(lastObs.date);
            predTrace.y.unshift(lastObs.val);
        }

        const layout = {
            title: `Forecast: ${downID} (Derived from ${upID})`,
            xaxis: { title: 'Date' },
            yaxis: { title: 'Water Level (m)' },
            margin: { t: 40, r: 20, l: 50, b: 40 },
            showlegend: true,
            legend: { orientation: 'h', y: -0.2 }
        };

        Plotly.newPlot('forecast-chart', [obsTrace, predTrace], layout, CONFIG.CHART_CONFIG);
    },

    renderStats: (result) => {
        UI.get('fc-stat-lag').textContent = `${result.stats.lag} Days`;
        UI.get('fc-stat-corr').textContent = result.stats.correlation;
        UI.get('fc-stat-formula').textContent = result.stats.formula;
    }
};
importScripts('libs/papaparse.min.js'); // Path relative to js/ folder

function parseDate(dateStr) {
    if (!dateStr) return null;
    dateStr = dateStr.trim();
    if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/.test(dateStr)) return new Date(dateStr);
    let parts = dateStr.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (parts) return new Date(parts[3], parts[2] - 1, parts[1], 12, 0, 0);
    parts = dateStr.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2})$/);
    if (parts) return new Date(2000 + parseInt(parts[3]), parts[2] - 1, parts[1], 12, 0, 0);
    if (/[a-zA-Z]/.test(dateStr)) { const d = new Date(dateStr.replace(/-/g, ' ')); return !isNaN(d) ? d : null; }
    const d = new Date(dateStr); return !isNaN(d) ? d : null;
}

self.onmessage = function(e) {
    const { type, payload } = e.data;
    if (type === 'PARSE_CSV') {
        Papa.parse(payload, {
            header: true, skipEmptyLines: true, chunkSize: 1024 * 1024 * 5,
            chunk: function(results) {
                const processedData = [];
                if (results.data.length > 0) {
                    const firstRow = results.data[0];
                    const rawDate = firstRow.DateTime || firstRow.Date || firstRow.Time || "MISSING";
                    self.postMessage({ type: 'DEBUG_LOG', msg: `Worker Sample: Raw="${rawDate}" -> Parsed="${parseDate(rawDate)?.toISOString()}"` });
                }
                results.data.forEach(row => {
                    const dateStr = row.DateTime || row.Date || row.Time || row.date;
                    if (dateStr) {
                        const date = parseDate(dateStr);
                        if (date && !isNaN(date.getTime())) {
                            const entry = { key: date.toISOString(), dt: date.getTime() };
                            Object.keys(row).forEach(k => {
                                const lowerK = k.toLowerCase();
                                if (lowerK !== 'datetime' && lowerK !== 'date' && lowerK !== 'time') {
                                    const val = parseFloat(row[k]);
                                    if (!isNaN(val)) entry[k] = val;
                                }
                            });
                            processedData.push(entry);
                        }
                    }
                });
                self.postMessage({ type: 'CHUNK_PROCESSED', data: processedData });
            },
            complete: function() { self.postMessage({ type: 'COMPLETE' }); },
            error: function(err) { self.postMessage({ type: 'ERROR', error: err }); }
        });
    }
};
export const CONFIG = {
    DB_NAME: 'BBHydroDB_v2',
    DB_VERSION: 1,
    STORES: { METADATA: 'metadata', TS_DATA: 'timeSeries' },
    COLORS: { PRIMARY: '#3b82f6', DANGER: '#ef4444', WARNING: '#f97316', NORMAL: '#10b981' },
    CHART_CONFIG: {
        responsive: true, displayModeBar: true, scrollZoom: true, displaylogo: false,
        modeBarButtonsToRemove: ['lasso2d', 'select2d'],
        toImageButtonOptions: { format: 'png', filename: 'bbhydro_chart', scale: 2 }
    }
};
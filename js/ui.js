export const UI = {
    get: (id) => document.getElementById(id),
    
    showLoader: (text, subtext = '') => {
        const el = document.getElementById('loading-overlay');
        if (el) {
            el.classList.remove('hidden');
            const txtEl = document.getElementById('loading-text');
            if(txtEl) txtEl.textContent = text;
        }
    },
    
    hideLoader: () => {
        const el = document.getElementById('loading-overlay');
        if (el) el.classList.add('hidden');
    },

    toggleView: (viewName) => {
        document.querySelectorAll('.tab-pane').forEach(el => el.classList.add('hidden'));
        const target = document.getElementById(`content-${viewName}`);
        if (target) target.classList.remove('hidden');
        
        document.querySelectorAll('.tab-button').forEach(btn => {
            if(btn.dataset.tab === viewName) btn.classList.add('active');
            else btn.classList.remove('active');
        });
    },

    populateSelect: (elementId, options, valueKey = null, textKey = null) => {
        const select = document.getElementById(elementId);
        if(!select) return;
        select.innerHTML = '';
        options.forEach(opt => {
            const val = valueKey ? opt[valueKey] : opt;
            const text = textKey ? opt[textKey] : opt;
            const el = document.createElement('option');
            el.value = val;
            el.textContent = text;
            select.appendChild(el);
        });
    },

    log: (msg, type = 'info') => {
        const box = document.getElementById('debug-console');
        const content = document.getElementById('log-content');
        
        if (box && content) {
            box.classList.remove('hidden');
            const line = document.createElement('div');
            const time = new Date().toLocaleTimeString();
            
            if (type === 'error') line.className = 'text-red-400 font-bold';
            else if (type === 'success') line.className = 'text-green-300';
            else line.className = 'text-gray-300';

            // Use textContent for message to prevent log injection
            const timeSpan = document.createElement('span');
            timeSpan.className = "opacity-50 mr-2";
            timeSpan.textContent = `[${time}] `;
            
            const msgSpan = document.createElement('span');
            msgSpan.textContent = msg;

            line.appendChild(timeSpan);
            line.appendChild(msgSpan);
            content.appendChild(line);
            
            box.scrollTop = box.scrollHeight;
        }
        console.log(`[${type.toUpperCase()}] ${msg}`);
    },

    // --- NEW: SECURITY SANITIZER ---
    // Converts dangerous characters to safe HTML entities
    sanitize: (str) => {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    },

    initResizer: (resizerId, prevId, nextId, direction, onResizeCallback) => {
        const resizer = document.getElementById(resizerId);
        const prevEl = document.getElementById(prevId);
        const nextEl = document.getElementById(nextId);

        if (!resizer || !prevEl) return;

        const parent = resizer.parentNode;
        let startPos = 0;
        let startSize = 0;

        const onMouseDown = (e) => {
            startPos = direction === 'horizontal' ? e.clientY : e.clientX;
            startSize = direction === 'horizontal' ? prevEl.getBoundingClientRect().height : prevEl.getBoundingClientRect().width;

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
            resizer.classList.add('active');
            document.body.style.cursor = direction === 'horizontal' ? 'row-resize' : 'col-resize';
            document.body.style.userSelect = 'none';
        };

        const onMouseMove = (e) => {
            const currentPos = direction === 'horizontal' ? e.clientY : e.clientX;
            const delta = currentPos - startPos;
            const parentSize = direction === 'horizontal' ? parent.getBoundingClientRect().height : parent.getBoundingClientRect().width;
            
            const newSizePercent = ((startSize + delta) * 100) / parentSize;
            
            if (newSizePercent > 10 && newSizePercent < 90) {
                if (direction === 'horizontal') prevEl.style.height = `${newSizePercent}%`;
                else prevEl.style.width = `${newSizePercent}%`;
            }
        };

        const onMouseUp = () => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            resizer.classList.remove('active');
            document.body.style.removeProperty('cursor');
            document.body.style.removeProperty('user-select');
            if (onResizeCallback) onResizeCallback();
        };

        resizer.addEventListener('mousedown', onMouseDown);
    }
};
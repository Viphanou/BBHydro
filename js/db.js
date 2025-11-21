import { CONFIG } from './config.js';

class Database {
    constructor() { this.db = null; }

    async open() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(CONFIG.DB_NAME, CONFIG.DB_VERSION);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(CONFIG.STORES.METADATA)) db.createObjectStore(CONFIG.STORES.METADATA, { keyPath: 'StationID' });
                if (!db.objectStoreNames.contains(CONFIG.STORES.TS_DATA)) db.createObjectStore(CONFIG.STORES.TS_DATA, { keyPath: 'key' }); 
            };
            request.onsuccess = (e) => { this.db = e.target.result; resolve(this.db); };
            request.onerror = (e) => reject(e);
        });
    }

    async clear() {
        if (!this.db) await this.open();
        const tx = this.db.transaction([CONFIG.STORES.METADATA, CONFIG.STORES.TS_DATA], 'readwrite');
        tx.objectStore(CONFIG.STORES.METADATA).clear();
        tx.objectStore(CONFIG.STORES.TS_DATA).clear();
        return new Promise(resolve => tx.oncomplete = resolve);
    }

    async saveMetadata(data) {
        const tx = this.db.transaction(CONFIG.STORES.METADATA, 'readwrite');
        const store = tx.objectStore(CONFIG.STORES.METADATA);
        data.forEach(item => store.put(item));
        return new Promise(resolve => tx.oncomplete = resolve);
    }

    async getMetadata() {
        if (!this.db) await this.open();
        return new Promise(resolve => {
            const tx = this.db.transaction(CONFIG.STORES.METADATA, 'readonly');
            const req = tx.objectStore(CONFIG.STORES.METADATA).getAll();
            req.onsuccess = () => resolve(req.result);
        });
    }

    async saveTimeSeriesBatch(batch) {
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(CONFIG.STORES.TS_DATA, 'readwrite');
            const store = tx.objectStore(CONFIG.STORES.TS_DATA);
            batch.forEach(record => store.put(record));
            tx.oncomplete = () => resolve();
            tx.onerror = (e) => reject(e);
        });
    }

    async mergeIndividualData(newData) {
        if (!this.db) await this.open();
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction(CONFIG.STORES.TS_DATA, 'readwrite');
            const store = tx.objectStore(CONFIG.STORES.TS_DATA);
            newData.forEach(item => {
                const request = store.get(item.key);
                request.onsuccess = (e) => {
                    const existingRecord = e.target.result;
                    if (existingRecord) store.put({ ...existingRecord, ...item });
                    else store.put(item);
                };
            });
            tx.oncomplete = () => resolve();
            tx.onerror = (e) => reject(e);
        });
    }

    async getAllTimeSeries() {
        if (!this.db) await this.open();
        return new Promise(resolve => {
            const tx = this.db.transaction(CONFIG.STORES.TS_DATA, 'readonly');
            const req = tx.objectStore(CONFIG.STORES.TS_DATA).getAll();
            req.onsuccess = () => resolve(req.result);
        });
    }
}
export const db = new Database();
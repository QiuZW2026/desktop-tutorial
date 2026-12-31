/* =========================================================
   足迹地图 · 本机数据适配层（FootprintStore）
   现在：IndexedDB —— 文字、照片、录音（Blob）都存在你自己的浏览器里
   以后：接云端（方案 B）时只替换这个文件里的实现，上层页面不用动
   接口：list() / add(record) / update(record) / remove(id)
   ========================================================= */
window.FootprintStore = (() => {
    'use strict';

    const DB_NAME = 'footprint-map';
    const DB_VER = 1;
    const STORE = 'footprints';

    let memory = [];
    let idbBroken = false;
    let dbPromise = null;

    function openDB() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise((resolve, reject) => {
            if (!('indexedDB' in window)) {
                reject(new Error('indexedDB unavailable'));
                return;
            }
            const req = indexedDB.open(DB_NAME, DB_VER);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE)) {
                    db.createObjectStore(STORE, { keyPath: 'id' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
            req.onblocked = () => reject(new Error('indexedDB blocked'));
        }).catch((err) => {
            idbBroken = true;
            throw err;
        });
        return dbPromise;
    }

    function run(mode, action) {
        return openDB().then((db) => new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const store = tx.objectStore(STORE);
            const req = action(store);
            tx.oncomplete = () => resolve(req ? req.result : undefined);
            tx.onerror = () => reject(tx.error || new Error('indexedDB tx failed'));
            tx.onabort = () => reject(tx.error || new Error('indexedDB tx aborted'));
        }));
    }

    const sortNewest = (arr) => arr.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    async function list() {
        if (!idbBroken) {
            try {
                const all = await run('readonly', (s) => s.getAll());
                memory = all.slice();
                return sortNewest(all);
            } catch (e) {
                idbBroken = true;
            }
        }
        return sortNewest(memory);
    }

    async function add(record) {
        memory = memory.filter((r) => r.id !== record.id).concat([record]);
        if (!idbBroken) {
            try {
                await run('readwrite', (s) => s.put(record));
            } catch (e) {
                idbBroken = true;
            }
        }
        return record;
    }

    async function update(record) {
        return add(record);
    }

    async function remove(id) {
        memory = memory.filter((r) => r.id !== id);
        if (!idbBroken) {
            try {
                await run('readwrite', (s) => s.delete(id));
            } catch (e) {
                idbBroken = true;
            }
        }
    }

    return {
        list,
        add,
        update,
        remove,
        isLocalOnly: () => idbBroken
    };
})();

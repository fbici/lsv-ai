/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — mini-couche IndexedDB (Sprint 5)
   ───────────────────────────────────────────────────────────────────────────
   Une seule base `lsv-motion`, un store `blobs` : les audio générés
   (narration, répliques) y sont dédupliqués sous leur `blobKey`.
   Le JSON du projet reste en localStorage (Sprint 4, API synchrone) ;
   IndexedDB ne sert qu'aux binaires trop lourds pour localStorage.

   Aucune dépendance (patron studio/storage/idb.js). En cas d'absence
   d'IndexedDB (navigateur privé, jsdom), `supported()` est faux et les
   modules appellants basculent sur le cache mémoire — jamais de plantage.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const DB_NAME = 'lsv-motion';
    const DB_VERSION = 1;
    let dbPromise = null;

    function req(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('IndexedDB'));
        });
    }

    function open() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise((resolve, reject) => {
            if (!IDB.supported()) {
                reject(new Error('IndexedDB indisponible'));
                return;
            }
            const r = indexedDB.open(DB_NAME, DB_VERSION);
            r.onupgradeneeded = () => {
                const db = r.result;
                if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
            };
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error || new Error('IndexedDB'));
            r.onblocked = () => reject(new Error('Base de données bloquée'));
        }).catch(e => { dbPromise = null; throw e; });
        return dbPromise;
    }

    const IDB = {
        supported() {
            try {
                return typeof indexedDB !== 'undefined' && indexedDB !== null;
            } catch (e) {
                return false;
            }
        },

        /* ── Blobs audio ─────────────────────────────────────────────────── */
        async putBlob(key, blob) {
            const db = await open();
            return new Promise((resolve, reject) => {
                const tx = db.transaction('blobs', 'readwrite');
                tx.objectStore('blobs').put({ blob: blob, at: Date.now() }, String(key));
                tx.oncomplete = () => resolve(String(key));
                tx.onerror = () => reject(tx.error || new Error('blobs store'));
                tx.onabort = () => reject(tx.error || new Error('aborted'));
            });
        },

        async getBlob(key) {
            const db = await open();
            const tx = db.transaction('blobs', 'readonly');
            const row = await req(tx.objectStore('blobs').get(String(key)));
            return row && row.blob ? row.blob : null;
        },

        async deleteBlob(key) {
            const db = await open();
            return new Promise((resolve, reject) => {
                const tx = db.transaction('blobs', 'readwrite');
                tx.objectStore('blobs').delete(String(key));
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error || new Error('blobs store'));
            });
        },

        /* Libère les blobs non référencés (appelé à la sauvegarde). */
        async pruneBlobs(usedKeys) {
            if (!IDB.supported()) return 0;
            const db = await open();
            const tx = db.transaction('blobs', 'readwrite');
            const store = tx.objectStore('blobs');
            const all = await req(store.getAllKeys());
            let removed = 0;
            for (const key of all || []) {
                if (!usedKeys.has(String(key))) {
                    store.delete(key);
                    removed++;
                }
            }
            return new Promise((resolve, reject) => {
                tx.oncomplete = () => resolve(removed);
                tx.onerror = () => reject(tx.error || new Error('blobs store'));
            });
        },

        async countBlobs() {
            const db = await open();
            const tx = db.transaction('blobs', 'readonly');
            return await req(tx.objectStore('blobs').count());
        }
    };

    M.IDB = IDB;
})();

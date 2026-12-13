/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Film Library (v3.33)
   ───────────────────────────────────────────────────────────────────────────
   Bibliothèque locale des vidéos générées (localStorage, même origine).
   Permet de recharger un film SANS reconsommer de quota : les champs média
   (imageUrl, iconData, blobKey…) sont conservés, seuls les nœuds DOM (Image)
   sont stripés. L'hydratation (préchargement + blobs IndexedDB) se fait via
   FilmAssets.hydrate — aucun appel ImageService/VoiceService.
   Modèle exposé : window.LSVMotion.FilmLibrary.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const KEY = 'lsv4_motion_films';
    const MAX_FILMS = 20;

    function storage() {
        try { return window.localStorage; } catch (e) { return null; }
    }

    function all() {
        const ls = storage();
        if (!ls) return [];
        try {
            const raw = ls.getItem(KEY);
            const list = raw ? JSON.parse(raw) : [];
            return Array.isArray(list) ? list : [];
        } catch (e) { return []; }
    }

    function persist(list) {
        const ls = storage();
        if (!ls) throw new Error('Sauvegarde indisponible (localStorage)');
        ls.setItem(KEY, JSON.stringify(list.slice(0, MAX_FILMS)));
    }

    /* Strippe les champs non sérialisables (nœuds DOM Image) d'une scène. */
    function plainScene(sc) {
        const out = {};
        Object.keys(sc || {}).forEach(k => {
            if (k === 'img' || k === 'iconImg' || k === 'accentImg') return;
            out[k] = sc[k];
        });
        return out;
    }

    /* Enregistre (ou remplace) un film préparé sous son id. */
    function save(film) {
        if (!film || !Array.isArray(film.scenes) || !film.scenes.length) {
            throw new Error('Film vide : rien à enregistrer');
        }
        const id = 'mo_film_' + Date.now().toString(36);
        const entry = {
            id: id,
            titre: String(film.titre || 'Film').slice(0, 80),
            savedAt: Date.now(),
            scenes: film.scenes.length,
            film: {
                titre: film.titre,
                scenes: film.scenes.map(plainScene)
            }
        };
        const list = all().filter(f => f.id !== entry.id);
        list.unshift(entry);
        persist(list);
        return { id: entry.id, titre: entry.titre, savedAt: entry.savedAt, scenes: entry.scenes };
    }

    /* Copie profonde du film, ou null. */
    function load(id) {
        const entry = all().find(f => f.id === String(id));
        if (!entry || !entry.film) return null;
        return JSON.parse(JSON.stringify(entry.film));
    }

    /* Liste légère (sans les films complets). */
    function list() {
        return all().map(f => ({
            id: f.id, titre: f.titre, savedAt: f.savedAt,
            scenes: Number(f.scenes) || 0
        }));
    }

    function remove(id) {
        const before = all().length;
        persist(all().filter(f => f.id !== String(id)));
        return all().length < before;
    }

    M.FilmLibrary = { KEY, MAX_FILMS, all, save, load, list, remove };
})();

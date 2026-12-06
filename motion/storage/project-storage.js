/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Project Storage (Sprint 4)
   ───────────────────────────────────────────────────────────────────────────
   Sauvegarde/chargement des plans MotionProject en JSON (localStorage,
   même origine que l'app). Aller-retour SANS perte de champs (copie
   JSON intégrale). Export/import fichier pour partage. Les blobs audio
   (Sprint 5) passeront par IndexedDB (storage/idb.js) en complément.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const KEY = 'lsv4_motion_projects';
    const MAX_PROJECTS = 20;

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
        ls.setItem(KEY, JSON.stringify(list.slice(0, MAX_PROJECTS)));
    }

    /* Enregistre (ou remplace) un plan sous son id. */
    function save(plan) {
        if (!plan || !plan.id || !plan.name) {
            throw new Error('Plan incomplet : nom ou id manquant');
        }
        const entry = {
            id: String(plan.id),
            name: String(plan.name).slice(0, 120),
            savedAt: Date.now(),
            scenes: Array.isArray(plan.scenes) ? plan.scenes.length : 0,
            plan: JSON.parse(JSON.stringify(plan))
        };
        const list = all().filter(p => p.id !== entry.id);
        list.unshift(entry);
        persist(list);
        return { id: entry.id, name: entry.name, savedAt: entry.savedAt, scenes: entry.scenes };
    }

    /* Copie profonde du plan, ou null. */
    function load(id) {
        const entry = all().find(p => p.id === String(id));
        if (!entry || !entry.plan) return null;
        return JSON.parse(JSON.stringify(entry.plan));
    }

    /* Liste légère (sans les plans complets). */
    function list() {
        return all().map(p => ({
            id: p.id, name: p.name, savedAt: p.savedAt,
            scenes: Number(p.scenes) || 0
        }));
    }

    function remove(id) {
        const before = all().length;
        persist(all().filter(p => p.id !== String(id)));
        return all().length < before;
    }

    /* Export fichier (JSON indenté). */
    function exportJson(plan) {
        if (!plan) throw new Error('Aucun plan à exporter');
        return JSON.stringify(plan, null, 2);
    }

    /* Import fichier : parse + validation stricte (jamais de plan cassé). */
    function importJson(text) {
        let raw = null;
        try {
            raw = JSON.parse(String(text));
        } catch (e) {
            throw new Error('Fichier illisible : JSON invalide');
        }
        const v = M.Schema.validatePlan(raw);
        if (!v.ok) throw new Error('Plan invalide : ' + v.errors[0]);
        return raw;
    }

    M.ProjectStorage = { KEY, MAX_PROJECTS, all, save, load, list, remove, exportJson, importJson };
})();

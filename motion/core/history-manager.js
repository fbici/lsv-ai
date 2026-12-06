/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — History Manager (Sprint 4)
   ───────────────────────────────────────────────────────────────────────────
   Annuler / rétablir par snapshots JSON du plan (patron simple, sans
   dépendance) : `record état` après chaque mutation, `undo/redo` rendent
   l'état à réappliquer. Pile bornée (50) pour ne pas gonfler la mémoire.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const MAX_DEPTH = 50;

    function snap(state) {
        return JSON.stringify(state === undefined ? null : state);
    }

    function create(limit) {
        const max = Number(limit) > 0 ? Number(limit) : MAX_DEPTH;
        let past = [];   /* états antérieurs (le plus récent en fin) */
        let future = [];  /* états rétablis annulables */
        let present = null; /* état courant (snapshot) */

        const mgr = {
            get canUndo() { return past.length > 0; },
            get canRedo() { return future.length > 0; },
            get depth() { return past.length; },

            /* État initial (ou réinitialisation après chargement d'un plan). */
            seed: function (state) {
                past = [];
                future = [];
                present = snap(state);
                return mgr;
            },

            /* Appelé APRÈS une mutation avec le nouvel état : l'ancien
               présent rejoint la pile d'annulation, la pile rétablir est
               vidé (branche nouvelle). */
            record: function (state) {
                if (present !== null) {
                    past.push(present);
                    if (past.length > max) past.shift();
                }
                present = snap(state);
                future = [];
                return mgr;
            },

            /* Retourne l'état à réappliquer, ou null. */
            undo: function () {
                if (!past.length) return null;
                future.push(present);
                present = past.pop();
                return JSON.parse(present);
            },
            redo: function () {
                if (!future.length) return null;
                past.push(present);
                present = future.pop();
                return JSON.parse(present);
            },

            /* État courant (pour comparaison/tests). */
            current: function () {
                return present === null ? null : JSON.parse(present);
            },
            clear: function () {
                past = [];
                future = [];
                present = null;
            }
        };
        return mgr;
    }

    M.HistoryManager = { create, MAX_DEPTH };
})();

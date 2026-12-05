/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — schéma & validation du plan de production
   ───────────────────────────────────────────────────────────────────────────
   Toute donnée affichée ou rendue passe par ce fichier : le Directeur IA
   produit un JSON que `validatePlan` accepte ou refuse avec la liste des
   erreurs. Aucune valeur n'est interprétée « à la volée ».
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const FORMATS = {
        '9:16': { w: 1080, h: 1920 },
        '16:9': { w: 1920, h: 1080 },
        '1:1': { w: 1080, h: 1080 }
    };
    const EXPRESSIONS = ['joy', 'sadness', 'anger', 'surprise', 'fear', 'reflection', 'determination'];
    const GESTURES = ['idle', 'walk', 'run', 'jump', 'rotate', 'point', 'talk', 'react'];
    const DECORS = ['city-day', 'city-night', 'home', 'office', 'nature', 'studio', 'market', 'abstract'];
    const TRANSITIONS = ['fade', 'slide-left', 'slide-right', 'zoom', 'cut'];
    const LAYER_TYPES = ['decor', 'character', 'object', 'shape', 'text', 'image'];
    const FPS = [24, 25, 30, 60];
    const NARRATION_MODES = ['narrator', 'dialogue'];
    const LIMITS = {
        SCENES_MAX: 40,
        CHARACTERS_MAX: 20,
        SCENE_MIN: 2,
        SCENE_MAX: 30,
        DIALOGUE_MAX: 500,
        NARRATION_MAX: 1200,
        TITLE_MAX: 120,
        LOGLINE_MAX: 300
    };

    function uid(prefix) {
        return 'mo_' + prefix + '_' + Date.now().toString(36).slice(-4) +
            Math.random().toString(36).slice(2, 8);
    }

    function defaultDirection() {
        return {
            style: 'flat',
            format: '9:16',
            narration: 'dialogue',
            tone: '',
            animationStyle: 'doux',
            language: 'fr',
            fps: 30,
            resolution: { w: 1080, h: 1920 }
        };
    }

    /* Validation stricte d'un plan complet. Renvoie { ok, errors[] }.
       Les normalisations (enums inconnus → défaut, troncatures) sont faites
       par le Directeur AVANT cet appel : ici, tout écart est une erreur. */
    function validatePlan(plan) {
        const errors = [];
        const err = m => errors.push(m);
        if (!plan || typeof plan !== 'object') return { ok: false, errors: ['plan absent'] };

        if (!plan.name || typeof plan.name !== 'string') err('nom du projet manquant');
        else if (plan.name.length > LIMITS.TITLE_MAX) err('nom du projet trop long');

        const d = plan.direction;
        if (!d || typeof d !== 'object') err('direction absente');
        else {
            if (!FORMATS[d.format]) err('format inconnu : ' + d.format);
            if (NARRATION_MODES.indexOf(d.narration) < 0) err('mode de narration invalide');
            if (FPS.indexOf(Number(d.fps)) < 0) err('fps invalide : ' + d.fps);
            if (d.resolution && (!Number(d.resolution.w) || !Number(d.resolution.h))) {
                err('résolution invalide');
            }
        }

        const chars = plan.characters;
        if (!Array.isArray(chars)) err('personnages absents');
        else {
            if (chars.length > LIMITS.CHARACTERS_MAX) err('trop de personnages');
            const ids = {};
            chars.forEach((c, i) => {
                if (!c || !c.name || !String(c.name).trim()) err('personnage ' + (i + 1) + ' sans nom');
                if (!c || !c.id) err('personnage ' + (i + 1) + ' sans id');
                else if (ids[c.id]) err('id personnage dupliqué : ' + c.id);
                else ids[c.id] = 1;
                if (c && c.defaultExpression && EXPRESSIONS.indexOf(c.defaultExpression) < 0) {
                    err('expression inconnue sur ' + (c.name || i + 1) + ' : ' + c.defaultExpression);
                }
            });
        }

        const scenes = plan.scenes;
        if (!Array.isArray(scenes) || !scenes.length) err('aucune scène');
        else {
            if (scenes.length > LIMITS.SCENES_MAX) err('trop de scènes');
            const sids = {};
            scenes.forEach((s, i) => {
                const n = 'scène ' + (i + 1);
                if (!s || !s.id) err(n + ' sans id');
                else if (sids[s.id]) err('id scène dupliqué : ' + s.id);
                else sids[s.id] = 1;
                if (!s || !s.title) err(n + ' sans titre');
                if (s && s.duration != null) {
                    if (typeof s.duration !== 'number' || !isFinite(s.duration) ||
                        s.duration < LIMITS.SCENE_MIN || s.duration > LIMITS.SCENE_MAX) {
                        err(n + ' : durée hors limites (' + LIMITS.SCENE_MIN + '–' + LIMITS.SCENE_MAX + ' s)');
                    }
                }
                if (s && s.narration && s.narration.length > LIMITS.NARRATION_MAX) {
                    err(n + ' : narration trop longue');
                }
                if (s && Array.isArray(s.dialogue)) {
                    s.dialogue.forEach((line, j) => {
                        if (!line || !line.text) err(n + ' réplique ' + (j + 1) + ' sans texte');
                        else if (line.text.length > LIMITS.DIALOGUE_MAX) {
                            err(n + ' réplique ' + (j + 1) + ' trop longue');
                        }
                        if (line && line.characterId && chars && Array.isArray(chars) &&
                            !chars.some(c => c && c.id === line.characterId)) {
                            err(n + ' réplique ' + (j + 1) + ' : personnage inconnu ' + line.characterId);
                        }
                        if (line && line.expression && EXPRESSIONS.indexOf(line.expression) < 0) {
                            err(n + ' réplique ' + (j + 1) + ' : expression invalide');
                        }
                        if (line && line.gesture && GESTURES.indexOf(line.gesture) < 0) {
                            err(n + ' réplique ' + (j + 1) + ' : geste invalide');
                        }
                    });
                }
                if (s && s.background) {
                    if (DECORS.indexOf(s.background.decor) < 0) {
                        err(n + ' : décor inconnu ' + s.background.decor);
                    }
                } else err(n + ' sans décor');
                if (s && Array.isArray(s.layers)) {
                    const lids = {};
                    s.layers.forEach((l, k) => {
                        if (!l || !l.id) err(n + ' couche ' + (k + 1) + ' sans id');
                        else if (lids[l.id]) err('id couche dupliqué : ' + l.id);
                        else lids[l.id] = 1;
                        if (l && LAYER_TYPES.indexOf(l.type) < 0) err(n + ' : type de couche invalide');
                        if (l && l.transform) {
                            ['x', 'y'].forEach(ax => {
                                const v = l.transform[ax];
                                if (v != null && (typeof v !== 'number' || !isFinite(v))) {
                                    err(n + ' : transform.' + ax + ' invalide');
                                }
                            });
                        }
                        if (l && l.type === 'character' && l.refId && chars && Array.isArray(chars) &&
                            !chars.some(c => c && c.id === l.refId)) {
                            err(n + ' : couche personnage inconnue ' + l.refId);
                        }
                        if (l && l.type === 'text' && (!l.text || !l.text.content)) {
                            err(n + ' : couche texte sans contenu');
                        }
                    });
                }
            });
        }
        return { ok: errors.length === 0, errors: errors };
    }

    /* Durée « visée » d'une scène : la durée éditoriale tant que l'audio
       n'existe pas (Sprint 5 la recalera sur la durée réelle mesurée). */
    function sceneDuration(scene) {
        if (!scene) return 0;
        if (typeof scene.duration === 'number' && isFinite(scene.duration)) return scene.duration;
        return LIMITS.SCENE_MIN;
    }

    function totalDuration(plan) {
        if (!plan || !Array.isArray(plan.scenes)) return 0;
        return plan.scenes.reduce((sum, s) => sum + sceneDuration(s), 0);
    }

    M.Schema = {
        FORMATS, EXPRESSIONS, GESTURES, DECORS, TRANSITIONS, LAYER_TYPES,
        FPS, NARRATION_MODES, LIMITS,
        uid, defaultDirection, validatePlan, sceneDuration, totalDuration
    };
})();

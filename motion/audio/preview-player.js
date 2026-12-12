/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — voix off en aperçu + sous-titres synchronisés (Sprint 8)
   ───────────────────────────────────────────────────────────────────────────
   Mécanisme repris du rendu (exporter.js) : pool d'éléments <audio> un par
   piste `ready` (réutilisés entre lectures), fenêtre de piste en temps de
   scène (starts relatifs à la scène), niveau via AudioMixer.levelFor.
   Différence assumée : l'aperçu n'attache PAS au graphe Web Audio —
   l'exporteur détacherait les gains à la fin de l'export et un élément déjà
   passé par createMediaElementSource ne peut plus être relié (le volume est
   donc posé directement sur l'élément).
   Les sous-titres de la scène active s'affichent sur le stage, mot à mot
   (cue active via SVGToCanvas.cueAt, surlignage progressif).

   Contrats :
   - silencieux pendant un export (l'exporteur pilote ses propres éléments) ;
   - aucun crash sous jsdom (Audio / URL.createObjectURL absents → no-op) ;
   - pause / arrêt / fin de lecture → coupure immédiate ;
   - les écouteurs d'un timeline détruit meurent avec lui (emit isole).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    let bound = null;        /* { tl, getPlan, isBusy } — timeline courante */
    let overlayKey = null;   /* dernière cue rendue (évite les réécritures) */
    const els = new Map();   /* trackId → { el, url, blobKey } — pool persistant */
    const spoken = new Set(); /* pistes voix navigateur déjà énoncées (live) */

    function clamp01(v) {
        return (!isFinite(v) ? 1 : (v < 0 ? 0 : (v > 1 ? 1 : v)));
    }

    /* Lecture réelle possible ? (jsdom : URL.createObjectURL absent → no-op) */
    function canPlay() {
        return typeof Audio === 'function' &&
            typeof URL !== 'undefined' &&
            typeof URL.createObjectURL === 'function';
    }

    function overlayEl() {
        return document.getElementById('mo-sub-overlay');
    }

    function escapeHtml(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function hideOverlay() {
        const el = overlayEl();
        if (!el) return;
        el.hidden = true;
        el.textContent = '';
        overlayKey = null;
    }

    /* Rendu d'une cue : un <span> par mot, le mot courant en surbrillance.
       Seule la changement de mot déclenche une réécriture du DOM. */
    function renderCue(cue, local) {
        const el = overlayEl();
        if (!el) return;
        const text = String((cue && cue.text) || '').trim();
        if (!text) { hideOverlay(); return; }
        const words = text.split(/\s+/);
        const start = Number(cue.start) || 0;
        const end = Math.max(Number(cue.end) || 0, start + 0.001);
        const ratio = clamp01((local - start) / (end - start));
        let idx = Math.floor(ratio * words.length);
        if (idx >= words.length) idx = words.length - 1;
        if (idx < 0) idx = 0;
        const key = String(cue.id || text) + '#' + idx;
        if (overlayKey === key) return;
        overlayKey = key;
        el.innerHTML = words.map((w, i) =>
            '<span class="mo-sub-word' + (i === idx ? ' is-on' : '') + '">' +
            escapeHtml(w) + '</span>').join(' ');
        el.hidden = false;
    }

    function pauseEntry(entry) {
        if (!entry || !entry.el) return;
        try { entry.el.pause(); } catch (e) { /* média absent */ }
    }

    function stopAll() {
        els.forEach(pauseEntry);
        if (spoken.size) {
            spoken.clear();
            if (M.VoiceService && typeof M.VoiceService.stopSpeak === 'function') {
                M.VoiceService.stopSpeak();
            }
        }
    }

    /* Pool d'éléments : recréé seulement si le blob a changé. */
    function ensureEntry(track) {
        const cur = els.get(track.id);
        if (cur && cur.blobKey === track.blobKey) return cur;
        if (cur) {
            pauseEntry(cur);
            try { URL.revokeObjectURL(cur.url); } catch (e) { /* rien */ }
            els.delete(track.id);
        }
        if (!canPlay() || !M.AudioCache || typeof M.AudioCache.get !== 'function') return null;
        let blob = null;
        try { blob = M.AudioCache.get(track.blobKey); } catch (e) { return null; }
        if (!blob) return null;
        let url = null;
        try { url = URL.createObjectURL(blob); } catch (e) { return null; }
        let el;
        try {
            el = new Audio(url);
            el.preload = 'auto';
        } catch (e) {
            try { URL.revokeObjectURL(url); } catch (e2) { /* rien */ }
            return null;
        }
        const entry = { el: el, url: url, blobKey: track.blobKey };
        els.set(track.id, entry);
        return entry;
    }

    /* Niveau de la piste (volume × fondus × master), borné pour el.volume. */
    function levelFor(track, local, master) {
        let lvl = 1;
        if (M.AudioMixer && typeof M.AudioMixer.levelFor === 'function') {
            lvl = M.AudioMixer.levelFor(track, local, { masterVolume: master });
        }
        return clamp01(lvl);
    }

    /* Lecture de la voix off : les pistes de la scène courante dont la fenêtre
       couvre le temps local tournent, toutes les autres s'arrêtent.
       Deux chemins : blob WAV (élément <audio>) et voix navigateur (synthèse
       live, énoncée une fois par fenêtre de piste). */
    function syncAudio(plan, scene, local) {
        const tracks = (plan.audio && Array.isArray(plan.audio.tracks))
            ? plan.audio.tracks : [];
        const master = plan.audio ? plan.audio.masterVolume : 1;
        const active = new Set();
        let browserActive = false;
        tracks.forEach(t => {
            if (!t || t.sceneId !== scene.id || t.status !== 'ready') return;
            const dur = Number(t.duration) || 0;
            const start = Number(t.start) || 0;
            if (dur <= 0) return;
            if (local < start || local > start + dur) return;
            active.add(t.id);
            if (!t.blobKey) {
                /* Repli voix navigateur : pas de blob, synthèse live. */
                if (t.tts === 'browser') {
                    browserActive = true;
                    if (!spoken.has(t.id)) {
                        spoken.add(t.id);
                        if (M.VoiceService && typeof M.VoiceService.speak === 'function') {
                            M.VoiceService.speak(M.VoiceService.trackText(plan, t));
                        }
                    }
                }
                return;
            }
            if (!canPlay()) return;
            const entry = ensureEntry(t);
            if (!entry) return;
            const el = entry.el;
            try {
                if (el.paused) {
                    try { el.currentTime = Math.max(0, local - start); } catch (e) { /* pas prêt */ }
                    const p = el.play();
                    if (p && typeof p.catch === 'function') p.catch(() => {});
                } else if (Math.abs(el.currentTime - (local - start)) > 0.15) {
                    el.currentTime = Math.max(0, local - start);
                }
                el.volume = levelFor(t, local, master);
            } catch (e) { /* média non prêt : on continue */ }
        });
        /* Fin de fenêtre voix navigateur → on coupe la synthèse. */
        if (!browserActive && spoken.size) {
            spoken.clear();
            if (M.VoiceService && typeof M.VoiceService.stopSpeak === 'function') {
                M.VoiceService.stopSpeak();
            }
        }
        if (!canPlay()) return;
        els.forEach((entry, id) => {
            if (active.has(id)) return;
            pauseEntry(entry);
        });
    }

    /* Synchronisation générale (tick / scene / state / bind initial). */
    function sync() {
        if (!bound) return;
        const tl = bound.tl;
        const plan = bound.getPlan ? bound.getPlan() : null;
        const busy = !!(bound.isBusy && bound.isBusy());
        if (!tl || !plan || busy) { stopAll(); hideOverlay(); return; }
        const idx = tl.sceneAt(tl.time);
        const scene = plan.scenes && plan.scenes[idx];
        const seg = tl.segments && tl.segments[idx];
        if (!scene || !seg) { stopAll(); hideOverlay(); return; }
        const local = tl.time - seg.start;

        /* Sous-titres : cue active de la scène (coupés → masqués). */
        const subsOn = !plan.subtitles || plan.subtitles.enabled !== false;
        if (subsOn && M.SVGToCanvas && typeof M.SVGToCanvas.cueAt === 'function') {
            const cue = M.SVGToCanvas.cueAt(scene, local);
            if (cue) renderCue(cue, local);
            else hideOverlay();
        } else {
            hideOverlay();
        }

        /* Voix : seulement pendant la lecture (scrub → coupé). */
        if (!tl.playing) { stopAll(); return; }
        syncAudio(plan, scene, local);
    }

    function onTick() { sync(); }
    function onState() { sync(); }
    function onStop() { stopAll(); }

    /* Attache le module à la timeline courante (appelée à chaque
       wireTimeline : nouveau plan ou reconstruction après édition). */
    function bind(ctx) {
        unbind();
        if (!ctx || !ctx.tl || typeof ctx.tl.on !== 'function') return;
        bound = ctx;
        ctx.tl.on('tick', onTick);
        ctx.tl.on('state', onState);
        ctx.tl.on('scene', onTick);
        ctx.tl.on('end', onStop);
        sync();
    }

    function unbind() {
        if (!bound) return;
        const tl = bound.tl;
        if (tl && typeof tl.off === 'function') {
            tl.off('tick', onTick);
            tl.off('state', onState);
            tl.off('scene', onTick);
            tl.off('end', onStop);
        }
        stopAll();
        bound = null;
    }

    /* État du pool (tests + diagnostics) : un objet par piste poolée. */
    function entries() {
        const out = [];
        els.forEach((entry, id) => {
            out.push({
                id: id,
                blobKey: entry.blobKey,
                paused: entry.el ? entry.el.paused !== false : true,
                currentTime: entry.el ? Number(entry.el.currentTime) || 0 : 0,
                volume: entry.el ? Number(entry.el.volume) : 0
            });
        });
        return out;
    }

    /* Libère le pool (fin de session). */
    function destroy() {
        unbind();
        els.forEach(entry => {
            pauseEntry(entry);
            try { if (entry.url) URL.revokeObjectURL(entry.url); } catch (e) { /* rien */ }
        });
        els.clear();
        hideOverlay();
    }

    M.PreviewAudio = { bind, unbind, sync, entries, destroy };
})();

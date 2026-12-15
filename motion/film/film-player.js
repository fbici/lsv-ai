/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — lecteur du film (phase 5)
   ───────────────────────────────────────────────────────────────────────────
   Monte le film dans le stage, le met à l'échelle (`fit()`), expose une
   horloge COMPATIBLE M.Timeline (time/playing/duration/segments/sceneAt/
   seek/play/pause/stop/toggle/on/destroy) pilotée par la master GSAP, gère
   la voix par scène (blob → <audio>, voix navigateur → speak) et fournit
   l'adaptateur d'export (plan + stage.drawFrame) pour MediaRecorder.
   Modèle exposé : window.LSVMotion.FilmPlayer.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    function canPlayAudio() {
        return typeof Audio === 'function' &&
            typeof URL !== 'undefined' &&
            typeof URL.createObjectURL === 'function';
    }

    function create(film, opts) {
        if (!film || !Array.isArray(film.scenes) || !film.scenes.length) {
            throw new Error('Film vide : rien à lire.');
        }
        const o = opts || {};
        const stage = o.stage || document.getElementById('mo-stage');
        if (!stage) throw new Error('Aperçu indisponible : recharge la page puis réessaie.');

        const root = M.FilmBuild.buildFilm(film);
        stage.appendChild(root);
        stage.classList.add('mo-film-on');

        const segments = M.FilmBuild.segmentsOf(film);
        const duration = M.FilmBuild.durationOf(film);
        const layers = Array.prototype.slice.call(root.querySelectorAll('.mo-film-layer'));
        const audios = new Map();
        const listeners = Object.create(null);
        let destroyed = false;
        let suppressTick = false;

        function emit(ev, payload) {
            const l = listeners[ev];
            if (l) l.slice().forEach(fn => {
                try { fn(payload); } catch (e) { /* observateur fautif : isolé */ }
            });
        }

        /* ── Voix par scène ──────────────────────────────────────────────── */
        function stopAudio() {
            audios.forEach(entry => {
                try { entry.el.pause(); entry.el.currentTime = 0; } catch (e) { /* rien */ }
            });
            if (M.VoiceService && typeof M.VoiceService.stopSpeak === 'function') {
                M.VoiceService.stopSpeak();
            }
        }

        function audioEntry(i) {
            const sc = film.scenes[i];
            if (!sc || !sc.blobKey || !canPlayAudio()) return null;
            if (audios.has(i)) return audios.get(i);
            const blob = (M.AudioCache && typeof M.AudioCache.get === 'function')
                ? M.AudioCache.get(sc.blobKey) : null;
            if (!blob) return null;
            let url = null;
            try { url = URL.createObjectURL(blob); } catch (e) { return null; }
            let el = null;
            try {
                el = new Audio(url);
                el.preload = 'auto';
            } catch (e) {
                if (url) { try { URL.revokeObjectURL(url); } catch (e2) { /* rien */ } }
                return null;
            }
            const entry = { el: el, url: url };
            audios.set(i, entry);
            return entry;
        }

        /* Lecture de la voix d'une scène (miroir master.call(playAudio…)). */
        function playAudioForScene(i) {
            if (destroyed) return;
            /* Pendant un export, l'exporteur pilote ses propres éléments. */
            if (M.Exporter && M.Exporter.isRunning()) return;
            stopAudio();
            if (!adapter.playing) return;
            const sc = film.scenes[i];
            if (!sc) return;
            const text = String(sc.audioText || sc.dialogue || '').trim();
            if (!text) return;
            if (sc.tts === 'browser' || !sc.blobKey) {
                if (sc.tts === 'browser' && M.VoiceService &&
                    typeof M.VoiceService.speak === 'function') {
                    M.VoiceService.speak(text);
                }
                return;
            }
            const entry = audioEntry(i);
            if (!entry) return;
            try {
                entry.el.currentTime = 0;
                const p = entry.el.play();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch (e) { /* média indisponible : la scène reste muette */ }
        }

        /* ── Master GSAP ─────────────────────────────────────────────────── */
        const master = M.FilmAnim.buildMaster(film, layers, {
            onScene: i => playAudioForScene(i),
            onTick: t => {
                if (suppressTick || destroyed) return;
                adapter.time = t;
                emit('tick', t);
            },
            onComplete: () => {
                if (destroyed) return;
                stopAudio();
                if (adapter.loop) {
                    suppressTick = true;
                    try { master.seek(0, false); } catch (e) { /* rien */ }
                    suppressTick = false;
                    adapter.time = 0;
                    emit('tick', 0);
                    try { master.restart(); } catch (e) {
                        try { master.play(); } catch (e2) { /* rien */ }
                    }
                    playAudioForScene(0);
                    return;
                }
                adapter.playing = false;
                emit('state', false);
                emit('end');
            }
        });
        if (!master) {
            stage.removeChild(root);
            stage.classList.remove('mo-film-on');
            throw new Error('Animation indisponible : GSAP absent.');
        }

        /* ── Horloge compatible M.Timeline ───────────────────────────────── */
        const adapter = {
            segments: segments,
            duration: duration,
            time: 0,
            playing: false,
            loop: false,

            on: function (ev, fn) {
                (listeners[ev] = listeners[ev] || []).push(fn);
                return adapter;
            },
            off: function (ev, fn) {
                const l = listeners[ev];
                if (l) {
                    const i = l.indexOf(fn);
                    if (i >= 0) l.splice(i, 1);
                }
                return adapter;
            },

            sceneAt: function (t) {
                if (!segments.length) return -1;
                const time = Math.max(0, Math.min(Number(t) || 0, duration));
                for (let i = segments.length - 1; i >= 0; i--) {
                    if (time >= segments[i].start) return i;
                }
                return 0;
            },

            progress: function () {
                return duration > 0
                    ? Math.max(0, Math.min(1, adapter.time / duration)) : 0;
            },

            seek: function (t) {
                const time = Math.max(0, Math.min(Number(t) || 0, duration));
                suppressTick = true;
                try { master.seek(time, false); } catch (e) { /* rien */ }
                suppressTick = false;
                adapter.time = time;
                emit('tick', time);
                if (adapter.playing) {
                    playAudioForScene(adapter.sceneAt(time));
                } else {
                    stopAudio();
                }
                return adapter.time;
            },

            play: function () {
                if (adapter.playing || !duration || destroyed) return adapter;
                if (adapter.time >= duration) adapter.seek(0);
                adapter.playing = true;
                try { master.play(); } catch (e) { /* rien */ }
                emit('state', true);
                playAudioForScene(adapter.sceneAt(adapter.time));
                return adapter;
            },

            pause: function () {
                if (!adapter.playing) return adapter;
                adapter.playing = false;
                try { master.pause(); } catch (e) { /* rien */ }
                stopAudio();
                emit('state', false);
                return adapter;
            },

            stop: function () {
                adapter.pause();
                adapter.seek(0);
                return adapter;
            },

            toggle: function () {
                return adapter.playing ? adapter.pause() : adapter.play();
            }
        };

        /* ── Mise à l'échelle du cadre 1080×1920 ─────────────────────────── */
        function fit() {
            if (destroyed) return 1;
            const availW = (stage.clientWidth || 0) - 24;
            const availH = (stage.clientHeight || 0) - 24;
            if (availW <= 0 || availH <= 0) return 1;
            const k = Math.min(availW / M.FilmBuild.W, availH / M.FilmBuild.H);
            root.style.transform = 'translate(-50%,-50%) scale(' + k + ')';
            return k;
        }

        let ro = null;
        if (typeof ResizeObserver === 'function') {
            try {
                ro = new ResizeObserver(() => fit());
                ro.observe(stage);
            } catch (e) { ro = null; }
        }
        const onResize = () => fit();
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('resize', onResize);
        }
        fit();
        if (document.fonts && typeof document.fonts.ready !== 'undefined' &&
            document.fonts.ready && typeof document.fonts.ready.then === 'function') {
            document.fonts.ready.then(() => { if (!destroyed) fit(); }).catch(() => {});
        }

        /* ── Export (MediaRecorder conservé) ─────────────────────────────── */
        function exportPlan() {
            const scenes = film.scenes.map(sc => ({
                id: sc.id,
                duration: Number(sc.dur) > 0 ? Number(sc.dur) : 6,
                subtitleCues: []
            }));
            const tracks = [];
            film.scenes.forEach((sc, i) => {
                const base = {
                    id: 'film_tr_' + (i + 1),
                    kind: 'narration',
                    sceneId: sc.id,
                    dialogueIndex: 0,
                    start: 0,
                    duration: Number(sc.audioDuration) || 0,
                    status: 'ready'
                };
                if (sc.blobKey) {
                    tracks.push(Object.assign(base, {
                        blobKey: sc.blobKey,
                        tts: sc.tts || 'piper',
                        ttsFallback: sc.ttsFallback || null
                    }));
                } else if (sc.tts === 'browser' && sc.audioText) {
                    /* Voix navigateur : aucun fichier → export silencieux
                       (avertissement honnête de la boîte d'export). La cause
                       du repli Piper (v3.34.7) est recopiée depuis la scène
                       pour que l'avertissement la cite. */
                    tracks.push(Object.assign(base, {
                        blobKey: '',
                        tts: 'browser',
                        ttsFallback: sc.ttsFallback || null
                    }));
                }
            });
            return {
                id: 'mo_film_export',
                version: 1,
                name: film.titre || 'Film',
                idea: '',
                createdAt: Date.now(),
                updatedAt: Date.now(),
                direction: {
                    format: '9:16',
                    fps: 30,
                    resolution: { w: 1080, h: 1920 },
                    style: 'flat',
                    narration: 'narrator',
                    animationStyle: 'doux',
                    tone: '',
                    scenesTarget: film.scenes.length,
                    language: 'fr'
                },
                scenario: { title: film.titre || 'Film', logline: '' },
                characters: [],
                scenes: scenes,
                audio: {
                    tracks: tracks,
                    music: { trackId: null, volume: 0.25, fadeInSeconds: 1.5, fadeOutSeconds: 2 },
                    masterVolume: 1,
                    voiceDefault: 'auto'
                },
                subtitles: {
                    enabled: false,
                    style: 'social',
                    fontFamily: 'Inter',
                    fontSize: 42,
                    color: '#ffffff',
                    background: 'rgba(0,0,0,0.55)',
                    position: 'bottom',
                    burnIn: false
                },
                assets: { audio: [] }
            };
        }

        function stageAdapter() {
            return {
                tl: () => adapter,
                slots: () => [],
                show: function () { /* le film se dessine lui-même */ },
                drawFrame: function (ctx, t, res) {
                    M.FilmCanvas.draw(ctx, film, t, res);
                }
            };
        }

        /* ── Destruction ─────────────────────────────────────────────────── */
        function destroy() {
            if (destroyed) return;
            destroyed = true;
            adapter.pause();
            try { master.kill(); } catch (e) { /* rien */ }
            audios.forEach(entry => {
                try { entry.el.pause(); } catch (e) { /* rien */ }
                if (entry.url && typeof URL !== 'undefined' &&
                    typeof URL.revokeObjectURL === 'function') {
                    try { URL.revokeObjectURL(entry.url); } catch (e) { /* rien */ }
                }
            });
            audios.clear();
            if (ro) { try { ro.disconnect(); } catch (e) { /* rien */ } ro = null; }
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
                window.removeEventListener('resize', onResize);
            }
            if (root.parentNode) root.parentNode.removeChild(root);
            stage.classList.remove('mo-film-on');
            Object.keys(listeners).forEach(k => { delete listeners[k]; });
        }

        return {
            film: film,
            el: root,
            tl: adapter,
            fit: fit,
            play: () => adapter.play(),
            pause: () => adapter.pause(),
            stop: () => adapter.stop(),
            seek: t => adapter.seek(t),
            exportPlan: exportPlan,
            stageAdapter: stageAdapter,
            destroy: destroy
        };
    }

    M.FilmPlayer = { create };
})();

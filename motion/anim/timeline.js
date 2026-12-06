/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Timeline (Sprint 3)
   ───────────────────────────────────────────────────────────────────────────
   Horloge de lecture du plan : segments par scène (durées éditoriales),
   lecture / pause / arrêt / boucle, recherche (seek), position de lecture,
   scène courante, événements (tick, scene, state, end).
   Logique pure testable : `tick(dt)` avance manuellement (aucun rAF requis
   dans les tests) ; le pilote rAF n'est démarré que par `play()`.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const MIN_SCENE = 0.25; /* plancher d'une scène, jamais 0 */

    function clamp(v, min, max) {
        return v < min ? min : (v > max ? max : v);
    }

    /* mm:ss (72 s → « 1:12 ») */
    function formatTime(sec) {
        const s = Math.max(0, Math.floor(Number(sec) || 0));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return m + ':' + (r < 10 ? '0' : '') + r;
    }

    function create(plan) {
        const scenes = (plan && Array.isArray(plan.scenes)) ? plan.scenes : [];
        const segments = [];
        let cursor = 0;
        scenes.forEach((s, i) => {
            let d = Number(s && s.duration);
            if (!isFinite(d) || d <= 0) d = Number(s && s.durationHint);
            if (!isFinite(d) || d <= 0) d = 3;
            d = Math.max(MIN_SCENE, d);
            segments.push({ index: i, start: cursor, end: cursor + d, duration: d });
            cursor += d;
        });
        const duration = cursor;

        const listeners = Object.create(null);
        let rafId = 0;
        let lastNow = 0;

        const tl = {
            segments: segments,
            duration: duration,
            time: 0,
            playing: false,
            loop: false,

            on: function (ev, fn) {
                (listeners[ev] = listeners[ev] || []).push(fn);
                return tl;
            },
            off: function (ev, fn) {
                const l = listeners[ev];
                if (l) {
                    const i = l.indexOf(fn);
                    if (i >= 0) l.splice(i, 1);
                }
                return tl;
            },
            emit: function (ev, payload) {
                const l = listeners[ev];
                if (l) l.slice().forEach(fn => {
                    try { fn(payload); } catch (e) { /* observateur fautif : isolé */ }
                });
            },

            /* Index de scène à t (borné : avant le début → 0, fin incluse → dernière). */
            sceneAt: function (t) {
                if (!segments.length) return -1;
                const time = clamp(Number(t) || 0, 0, duration);
                for (let i = segments.length - 1; i >= 0; i--) {
                    if (time >= segments[i].start) return i;
                }
                return 0;
            },

            progress: function () {
                return duration > 0 ? clamp(tl.time / duration, 0, 1) : 0;
            },

            seek: function (t) {
                const prevScene = tl.sceneAt(tl.time);
                tl.time = clamp(Number(t) || 0, 0, duration);
                tl.emit('tick', tl.time);
                const nextScene = tl.sceneAt(tl.time);
                if (nextScene !== prevScene) tl.emit('scene', nextScene);
                return tl.time;
            },

            /* Avance de dt s (pilote manuel ou rAF). */
            tick: function (dt) {
                if (!tl.playing || !duration) return tl.time;
                const step = Number(dt) || 0;
                let next = tl.time + step;
                if (next >= duration) {
                    if (tl.loop) {
                        next = next % duration;
                    } else {
                        next = duration;
                        tl.time = next;
                        tl.emit('tick', tl.time);
                        tl.pause();
                        tl.emit('end');
                        const last = tl.sceneAt(next);
                        if (last !== undefined) tl.emit('scene', last);
                        return tl.time;
                    }
                }
                const prevScene = tl.sceneAt(tl.time);
                tl.time = next;
                tl.emit('tick', tl.time);
                const nextScene = tl.sceneAt(tl.time);
                if (nextScene !== prevScene) tl.emit('scene', nextScene);
                return tl.time;
            },

            play: function () {
                if (tl.playing || !duration) return tl;
                if (tl.time >= duration) tl.seek(0);
                tl.playing = true;
                tl.emit('state', true);
                startDriver();
                return tl;
            },
            pause: function () {
                if (!tl.playing) return tl;
                tl.playing = false;
                stopDriver();
                tl.emit('state', false);
                return tl;
            },
            stop: function () {
                tl.pause();
                tl.seek(0);
                return tl;
            },
            toggle: function () {
                return tl.playing ? tl.pause() : tl.play();
            },
            destroy: function () {
                tl.pause();
                Object.keys(listeners).forEach(k => { delete listeners[k]; });
                return tl;
            }
        };

        /* Pilote rAF : avance l'horloge en temps réel pendant la lecture.
           `tick(dt)` reste utilisable seul (tests, rendu déterministe). */
        function frame(now) {
            if (!tl.playing) return;
            const dt = lastNow ? (now - lastNow) / 1000 : 0;
            lastNow = now;
            if (dt > 0) tl.tick(dt);
            if (tl.playing) rafId = requestAnimationFrame(frame);
        }
        function startDriver() {
            if (rafId || typeof requestAnimationFrame !== 'function') return;
            lastNow = 0;
            rafId = requestAnimationFrame(frame);
        }
        function stopDriver() {
            if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
            rafId = 0;
            lastNow = 0;
        }

        return tl;
    }

    M.Timeline = { create, formatTime, MIN_SCENE };
})();

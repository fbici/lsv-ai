/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — export vidéo (Sprint 6, patron studio/render/exporter)
   ───────────────────────────────────────────────────────────────────────────
   Export EN TEMPS RÉEL : l'aperçu (SVG dans le DOM) est rejoué à l'horloge
   réelle, chaque cadre est rasterisé sur un canvas hors écran
   (`canvas.captureStream`), l'AudioMixer fournit le flux audio, et
   MediaRecorder assemble le tout.

   Choix assumés (validés dès l'audit §5-7) :
     • MP4/H.264 quand le navigateur le sait, sinon WebM — jamais de
       renommage : l'extension suit le conteneur réel.
     • Aucune dépendance externe, pas de FFmpeg.wasm (GitHub Pages sans
       COOP/COEP → pas de SharedArrayBuffer).
     • Temps réel : 30 s de vidéo ≈ 30 s d'export. Prix assumé de
       l'absence de dépendance native.

   Contrat : preflight(plan, stage) → message|null ;
             export(plan, onProgress, stage) → {blob, ext, mime, duration}.
   Une seule session à la fois, annulation propre.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const Exporter = {
        _running: false,
        _cancelled: false,
        _els: new Map(), /* trackId → { el, url, blobKey } : pool réutilisé */

        isRunning() { return this._running; },

        /* Durée totale du plan (somme des scènes, bornes schéma). */
        durationOf(plan) {
            if (!plan || !M.Schema) return 0;
            return M.Schema.totalDuration(plan);
        },

        /* Résolution d'export : direction.resolution bornée au Full HD
           (côté long ≤ 1920), ratios du schéma préservés. */
        resolutionOf(plan) {
            const dir = plan && plan.direction ? plan.direction : null;
            let w = Number(dir && dir.resolution && dir.resolution.w) || 1080;
            let h = Number(dir && dir.resolution && dir.resolution.h) || 1920;
            w = Math.max(2, Math.round(w));
            h = Math.max(2, Math.round(h));
            const long = Math.max(w, h);
            if (long > 1920) {
                const k = 1920 / long;
                w = Math.max(2, Math.round(w * k));
                h = Math.max(2, Math.round(h * k));
            }
            return { w: w, h: h };
        },

        /* Débit vidéo (patron Studio) : ~0,12 bit/pixel/image en qualité
           élevée, la moitié en standard. Borné [1 Mbit, 16 Mbit]. */
        bitrateFor(res, fps, quality) {
            const pixels = (Number(res.w) || 1080) * (Number(res.h) || 1920);
            const rate = Number(fps) || 30;
            const base = Math.round(pixels * rate * (quality === 'low' ? 0.06 : 0.12));
            const v = Math.max(2000000, Math.min(16000000, base));
            return quality === 'low' ? Math.max(1000000, Math.round(v / 2)) : v;
        },

        /* Vérifie tout avant de lancer. Renvoie null si OK, sinon un message
           utilisateur (jamais une stack technique). L'ordre compte : d'abord
           ce que l'utilisateur peut corriger (plan vide), puis l'aperçu,
           puis l'environnement. */
        preflight(plan, stage) {
            if (!plan || !Array.isArray(plan.scenes) || !plan.scenes.length) {
                return 'Aucun plan à exporter : charge ou génère un plan d’abord.';
            }
            if (this.durationOf(plan) <= 0) {
                return 'La timeline est vide : ajoute au moins une scène avant d’exporter.';
            }
            if (!stage || typeof stage !== 'object') {
                return 'Aperçu indisponible : recharge la page puis réessaie.';
            }
            if (!M.Capability) return 'Module d’export indisponible.';
            const caps = M.Capability.detect();
            if (!caps.canvasCapture) {
                return 'Ce navigateur ne peut pas capturer le dessin : ' +
                    'export vidéo impossible ici. L’aperçu reste utilisable.';
            }
            if (!caps.mediaRecorder || !caps.bestMime) {
                return 'Ce navigateur ne sait pas enregistrer une vidéo. ' +
                    'Essaie Chrome, Edge, Firefox ou Safari récent.';
            }
            return null;
        },

        /* ── Export ─────────────────────────────────────────────────────── */
        /* onProgress(ratio 0→1, texte). stage = { slots(), tl(), show() }
           (références vivantes fournies par l'amorçage de la page). */
        async export(plan, onProgress, stage) {
            const err = this.preflight(plan, stage);
            if (err) return { ok: false, error: err };
            if (this._running) return { ok: false, error: 'Un export est déjà en cours.' };

            this._running = true;
            this._cancelled = false;

            const caps = M.Capability.detect();
            const duration = this.durationOf(plan);
            const dirFps = Number(plan.direction && plan.direction.fps) || 30;
            const fps = Math.max(12, Math.min(60, Math.round(dirFps)));
            const res = this.resolutionOf(plan);
            const quality = (plan.exportSettings && plan.exportSettings.quality) || 'high';

            /* ── Canvas hors écran ── */
            let canvas, ctx;
            try {
                canvas = document.createElement('canvas');
                canvas.width = res.w;
                canvas.height = res.h;
                ctx = canvas.getContext('2d');
            } catch (e) { ctx = null; }
            if (!ctx) {
                this._running = false;
                return { ok: false, error: 'Canvas indisponible : dessin impossible.' };
            }

            /* ── Flux vidéo ── */
            let videoStream;
            try {
                videoStream = canvas.captureStream(fps);
            } catch (e) {
                this._running = false;
                return { ok: false, error: 'Capture du canvas impossible.' };
            }

            /* ── Audio : mêmes <audio> que l'aperçu, branchés sur le mixeur
               puis sur le bus d'export (flux réel, jamais simulé) ── */
            const audioTracks = this._prepareAudio(plan);
            let audioDest = null;
            if (M.AudioMixer && M.AudioMixer.supported()) {
                audioDest = M.AudioMixer.connectExport();
            }

            const tracks = [];
            try { tracks.push(...videoStream.getVideoTracks()); } catch (e) { /* vide */ }
            if (audioDest) {
                try { tracks.push(...audioDest.stream.getAudioTracks()); } catch (e) { /* vide */ }
            }
            let stream;
            try {
                stream = new MediaStream(tracks);
            } catch (e) {
                this._cleanup(videoStream, audioTracks);
                if (M.AudioMixer) M.AudioMixer.disconnectExport();
                this._running = false;
                return { ok: false, error: 'Flux d’enregistrement indisponible.' };
            }

            /* ── Enregistreur ── */
            let recorder;
            try {
                recorder = new MediaRecorder(stream, {
                    mimeType: caps.bestMime,
                    videoBitsPerSecond: this.bitrateFor(res, fps, quality)
                });
            } catch (e) {
                this._cleanup(videoStream, audioTracks);
                if (M.AudioMixer) M.AudioMixer.disconnectExport();
                this._running = false;
                return { ok: false, error: 'Initialisation de l’enregistreur impossible.' };
            }

            const chunks = [];
            recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
            const finished = new Promise(resolve => {
                recorder.onstop = () => resolve();
                recorder.onerror = () => resolve();
            });

            /* ── Horloge de lecture : la timeline de l'aperçu, rejouée en
               temps réel (un seul moteur de temps aperçu/export). ── */
            const tl = stage.tl();
            if (!tl) {
                this._cleanup(videoStream, audioTracks);
                if (M.AudioMixer) M.AudioMixer.disconnectExport();
                this._running = false;
                return { ok: false, error: 'Lecture indisponible : recharge la page.' };
            }
            try { tl.pause(); } catch (e) { /* déjà en pause */ }
            tl.seek(0);
            try { stage.show(0, { force: true }); } catch (e) { /* scène initiale */ }

            const segments = tl.segments || [];
            const segStartOf = sceneId => {
                for (const seg of segments) {
                    const sc = plan.scenes[seg.index];
                    if (sc && sc.id === sceneId) return seg.start;
                }
                return 0;
            };

            const stopRecording = () => {
                this._pauseAudio(audioTracks);
                try { recorder.stop(); } catch (e) { /* déjà arrêté */ }
            };

            /* Boucle pilotée par un TIMER, pas par requestAnimationFrame :
               rAF est GELÉ en arrière-plan, ce qui laisserait un export
               interrompu et `_running` coincé à true (leçon du Studio). */
            const interval = Math.max(16, Math.round(1000 / fps));
            let timer = null;
            const t0 = (typeof performance !== 'undefined' && performance.now)
                ? performance.now() : Date.now();
            const now = () => (typeof performance !== 'undefined' && performance.now)
                ? performance.now() : Date.now();

            /* Démarrage protégé : une exception ici ne doit pas laisser
               `_running` coincé à true (bouton d'export mort en silence). */
            try {
                recorder.start(250);
            } catch (e) {
                console.warn('[Motion] Export : démarrage enregistreur impossible', e);
                if (timer) clearTimeout(timer);
                this._pauseAudio(audioTracks);
                this._cleanup(videoStream, audioTracks);
                if (M.AudioMixer) M.AudioMixer.disconnectExport();
                this._running = false;
                return { ok: false, error: 'Démarrage de l’enregistrement impossible ' +
                    'sur ce navigateur. Réessaie ou change de navigateur.' };
            }

            /* Toute exception de la boucle est rattrapée : elle arrête proprement
               l'enregistrement au lieu de tuer la boucle en silence. */
            let fatal = null;
            const tick = async () => {
                try {
                    if (this._cancelled) { stopRecording(); return; }
                    const elapsed = (now() - t0) / 1000;
                    const t = Math.min(duration, elapsed);

                    /* Horloge de l'aperçu : seek → transitions/gestes/transport. */
                    try { tl.seek(t); } catch (e) { /* lecture figée */ }

                    /* Audio : synchro des fenêtres mesurées + niveaux/fondus. */
                    try {
                        this._syncAudio(plan, audioTracks, t, segStartOf);
                    } catch (e) { /* audio non prêt : on continue */ }

                    /* Cadre : le stage « film » se dessine lui-même (rendu
                       canvas synchrone du moteur vidéo v3.32) ; sinon on
                       rasterise le SVG vivant de la scène active, puis les
                       sous-titres incrustés (dessinés dans le canvas). */
                    if (typeof stage.drawFrame === 'function') {
                        try {
                            await stage.drawFrame(ctx, t, res);
                        } catch (e) { /* frame non dessinée : on continue */ }
                    } else {
                        const idx = (typeof tl.sceneAt === 'function')
                            ? tl.sceneAt(t)
                            : M.SVGToCanvas.sceneIndexAt(segments, t);
                        const slots = stage.slots() || [];
                        const slot = slots[idx];
                        if (slot) {
                            try {
                                await M.SVGToCanvas.drawSlot(ctx, slot, res.w, res.h);
                            } catch (e) { /* frame non dessinée : on continue */ }
                        }
                        if (plan.subtitles && plan.subtitles.enabled !== false &&
                            plan.subtitles.burnIn !== false) {
                            const scene = plan.scenes[idx];
                            const local = t - segStartOf(scene ? scene.id : null);
                            const cue = M.SVGToCanvas.cueAt(scene, local);
                            if (cue) this._drawCue(ctx, cue, res, plan.subtitles);
                        }
                    }

                    if (onProgress) {
                        onProgress(Math.min(1, t / duration),
                            'Export en cours — ' + Math.round(t) + ' / ' +
                            Math.round(duration) + ' s');
                    }

                    if (elapsed >= duration + 0.15) { stopRecording(); return; }
                } catch (e) {
                    console.warn('[Motion] Export : erreur de rendu, arrêt propre', e);
                    fatal = 'Export interrompu (erreur de rendu). Réessaie.';
                    stopRecording();
                    return;
                }
                timer = setTimeout(tick, interval);
            };
            timer = setTimeout(tick, interval);

            /* ── Attente de la fin (ou de l'annulation) ── */
            await finished;
            if (timer) clearTimeout(timer);
            this._pauseAudio(audioTracks);
            this._cleanup(videoStream, audioTracks);
            if (M.AudioMixer) M.AudioMixer.disconnectExport();
            this._running = false;

            if (fatal) return { ok: false, error: fatal };
            if (this._cancelled) return { ok: false, cancelled: true };
            if (!chunks.length) {
                return { ok: false, error: 'Aucune donnée produite (format non supporté ?).' };
            }
            const blob = new Blob(chunks, { type: caps.bestMime.split(';')[0] });
            return {
                ok: true,
                blob: blob,
                ext: caps.bestExt,
                mime: caps.bestMime,
                duration: duration,
                label: caps.bestLabel
            };
        },

        cancel() { this._cancelled = true; },

        /* ── Audio ──────────────────────────────────────────────────────── */
        /* Pool d'éléments <audio> (un par piste prête, réutilisés entre
           exports — createMediaElementSource n'appelle qu'UNE fois par
           élément, d'où l'attach idempotent du mixeur). */
        _prepareAudio(plan) {
            const out = [];
            if (!M.AudioMixer || !M.AudioMixer.supported()) return out;
            if (!M.AudioCache) return out;
            const tracks = (plan.audio && Array.isArray(plan.audio.tracks))
                ? plan.audio.tracks : [];
            for (const track of tracks) {
                if (!track || track.status !== 'ready' || !track.blobKey) continue;
                const blob = M.AudioCache.get(track.blobKey);
                if (!blob) continue;
                let entry = this._els.get(track.id);
                if (!entry || entry.blobKey !== track.blobKey) {
                    if (entry) {
                        try { entry.el.pause(); } catch (e) { /* rien */ }
                        if (entry.url && typeof URL !== 'undefined' &&
                            typeof URL.revokeObjectURL === 'function') {
                            try { URL.revokeObjectURL(entry.url); } catch (e) { /* rien */ }
                        }
                    }
                    let url = null;
                    try { url = URL.createObjectURL(blob); } catch (e) { continue; }
                    let el;
                    try {
                        el = new Audio(url);
                        el.preload = 'auto';
                    } catch (e) {
                        try { URL.revokeObjectURL(url); } catch (e2) { /* rien */ }
                        continue;
                    }
                    entry = { el: el, url: url, blobKey: track.blobKey };
                    this._els.set(track.id, entry);
                }
                if (M.AudioMixer.attach(entry.el, track.id)) out.push({ track: track, el: entry.el });
            }
            return out;
        },

        /* Fenêtre de la piste en temps ABSOLU (les starts de pistes sont
           relatifs à leur scène) + niveau (volume × fondus × master). */
        _syncAudio(plan, audioTracks, t, segStartOf) {
            if (!audioTracks || !audioTracks.length) return;
            const master = plan.audio ? plan.audio.masterVolume : 1;
            for (const item of audioTracks) {
                const track = item.track;
                const el = item.el;
                const start = (segStartOf(track.sceneId) || 0) + (Number(track.start) || 0);
                const dur = Number(track.duration) || 0;
                const local = t - start;
                const inside = local >= 0 && local <= dur && dur > 0;
                try {
                    if (inside) {
                        if (el.paused) {
                            try { el.currentTime = Math.max(0, local); } catch (e) { /* pas prêt */ }
                            const p = el.play();
                            if (p && typeof p.catch === 'function') p.catch(() => {});
                        } else if (Math.abs(el.currentTime - local) > 0.1) {
                            el.currentTime = Math.max(0, local);
                        }
                    } else if (!el.paused) {
                        el.pause();
                    }
                } catch (e) { /* média non prêt : on continue */ }
                M.AudioMixer.setLevel(track.id,
                    M.AudioMixer.levelFor(track, local, { masterVolume: master }));
            }
        },

        _pauseAudio(audioTracks) {
            for (const item of audioTracks || []) {
                try { item.el.pause(); } catch (e) { /* rien */ }
            }
        },

        _cleanup(videoStream) {
            try { for (const t of videoStream.getTracks()) t.stop(); } catch (e) { /* rien */ }
        },

        /* Sous-titre incrusté (rendu réel du canvas 2D, jamais sous jsdom). */
        _drawCue(ctx, cue, res, subs) {
            if (!ctx || !cue || typeof ctx.fillText !== 'function') return;
            const text = String(cue.text || '').trim();
            if (!text) return;
            const w = res.w;
            const h = res.h;
            const size = Math.round(Math.max(18, Math.min(w, h) *
                ((Number(subs.fontSize) || 42) / 1080)));
            const padX = Math.round(size * 0.45);
            const padY = Math.round(size * 0.28);
            const bottom = subs.position === 'top' ? h * 0.08 : h * 0.88;
            const font = size + 'px ' + (subs.fontFamily || 'Inter') + ', sans-serif';
            try {
                ctx.save();
                ctx.font = font;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const metrics = typeof ctx.measureText === 'function'
                    ? ctx.measureText(text) : null;
                const tw = metrics ? metrics.width : text.length * size * 0.55;
                const boxW = Math.min(w - 8, tw + padX * 2);
                const boxH = size + padY * 2;
                ctx.fillStyle = subs.background || 'rgba(0,0,0,0.55)';
                if (typeof ctx.roundRect === 'function') {
                    ctx.beginPath();
                    ctx.roundRect((w - boxW) / 2, bottom - boxH / 2, boxW, boxH,
                        Math.round(boxH / 4));
                    ctx.fill();
                } else if (typeof ctx.fillRect === 'function') {
                    ctx.fillRect((w - boxW) / 2, bottom - boxH / 2, boxW, boxH);
                }
                ctx.fillStyle = subs.color || '#ffffff';
                ctx.fillText(text, w / 2, bottom);
                ctx.restore();
            } catch (e) { /* cadre sans texte */ }
        },

        /* Nouveau projet : on jette le pool d'éléments (les objets MediaElement
           sont liés à l'ancien graphe). Appelé au chargement d'un plan. */
        reset() {
            for (const entry of this._els.values()) {
                try { entry.el.pause(); } catch (e) { /* rien */ }
                if (entry.url && typeof URL !== 'undefined' &&
                    typeof URL.revokeObjectURL === 'function') {
                    try { URL.revokeObjectURL(entry.url); } catch (e) { /* rien */ }
                }
            }
            this._els.clear();
            if (M.AudioMixer) {
                try { M.AudioMixer.detachAll(); } catch (e) { /* rien */ }
            }
        }
    };

    M.Exporter = Exporter;
})();

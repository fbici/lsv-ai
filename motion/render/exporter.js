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
           (références vivantes fournies par l'amorçage de la page).
           flags.noProbe (v3.34.3) : session de reprise SANS sonde après un
           zéro octet — la sonde elle-même est alors le suspect numéro un. */
        async export(plan, onProgress, stage, flags) {
            const err = this.preflight(plan, stage);
            if (err) return { ok: false, error: err };
            if (this._running) return { ok: false, error: 'Un export est déjà en cours.' };
            /* Onglet réellement masqué (pas « prerender » — jsdom) : l'export
               n'a aucune chance de capturer quoi que ce soit. */
            if (typeof document !== 'undefined' &&
                document.visibilityState === 'hidden') {
                return {
                    ok: false,
                    error: 'Onglet en arrière-plan : l’export nécessite ' +
                        'l’onglet visible. Reviens dessus puis réessaie.'
                };
            }

            this._running = true;
            this._cancelled = false;
            const noProbe = !!(flags && flags.noProbe);
            const noAudio = !!(flags && flags.noAudio);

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

            /* ── Audio : mêmes <audio> que l'aperçu, branchés sur le mixeur
               puis sur le bus d'export (flux réel, jamais simulé) ── */
            const audioTracks = this._prepareAudio(plan);
            let audioDest = null;
            if (M.AudioMixer && M.AudioMixer.supported()) {
                if (audioTracks.length) {
                    audioDest = M.AudioMixer.connectExport();
                } else {
                    /* Aucune piste exportable (voix navigateur sans
                       fichier) : inutile d'alimenter le bus d'export — la
                       session sera en vidéo seule, comme l'annonce déjà
                       l'avertissement du dialogue. */
                    console.log('[Motion] Export : aucune piste audio ' +
                        'exportable (voix navigateur) — session en vidéo seule');
                }
            }
            /* Contexte Web Audio : reprise explicite AVANT la sonde — une
               piste muette (contexte suspendu) peut vider le fichier. */
            if (M.AudioMixer && M.AudioMixer.ctx && M.AudioMixer.ctx.state === 'suspended') {
                try { await M.AudioMixer.ctx.resume(); } catch (e) { /* la sonde tranchera */ }
            }

            /* ── Sonde d'enregistrement (v3.34.2, alignée v3.34.3) ─────────
               MediaRecorder peut rendre ZÉRO octet alors que le dessin a
               réussi (« 2140 cadres dessinés, Aucune donnée produite ») :
               conteneur, piste audio ou requestFrame en sont les causes
               possibles. On teste les combinaisons en moins d'une seconde
               AVANT les minutes d'encodage et on garde la première qui
               produit réellement des données — avec la MÊME résolution, le
               MÊME débit et le même découpage que la session réelle (la
               sonde devient une répétition fidèle). Aucune sonde concluante
               → repli configuration v3.33 ; les garde-fous de fin restent
               juge. noProbe (reprise) : on saute la sonde, config v3.33. */
            const attempts = [];
            const mimes = (caps.recordingMimes || []).slice(0, 2).map(c => c.mime);
            if (!mimes.length && caps.bestMime) mimes.push(caps.bestMime);
            mimes.forEach((mime, i) => {
                attempts.push({ mime: mime, audio: true, rf: false });
                if (i === 0) attempts.push({ mime: mime, audio: true, rf: true });
                attempts.push({ mime: mime, audio: false, rf: false });
            });
            let chosen = null;
            let probeLog = '';
            if (noProbe) {
                chosen = { mime: caps.bestMime, audio: !noAudio, rf: false };
                console.log('[Motion] Export : session sans sonde' +
                    (noAudio ? ' SANS AUDIO' : '') +
                    ' (config v3.33 : ' + chosen.mime + ')');
            } else {
                const probeOpts = {
                    res: res,
                    bitrate: this.bitrateFor(res, fps, quality),
                    timeslice: 250
                };
                const results = [];
                for (const att of attempts) {
                    const pr = await this._probeConfig(att.mime, att.audio,
                        att.rf, audioDest, fps, probeOpts);
                    results.push({
                        mime: att.mime, audio: att.audio, rf: att.rf,
                        ok: !!(pr && pr.ok), why: (pr && pr.why) || ''
                    });
                    if (pr && pr.ok) { chosen = att; break; }
                }
                probeLog = results.filter(r => r.ok).length + '/' + results.length;
                results.filter(r => !r.ok).forEach(r => {
                    console.warn('[Motion] Export : sonde KO — ' + r.mime +
                        ' audio=' + r.audio + ' rf=' + r.rf + ' : ' + r.why);
                });
                if (!chosen) {
                    chosen = { mime: caps.bestMime, audio: true, rf: false };
                    console.warn('[Motion] Export : sonde sans résultat — repli ' +
                        'sur la config v3.33 (les garde-fous de fin trancheront)');
                }
                console.log('[Motion] Export : sonde — ' + chosen.mime +
                    ' · audio=' + chosen.audio + ' · requestFrame=' + chosen.rf +
                    ' (' + probeLog + ' OK)');
            }
            const outMeta = (caps.recordingMimes || [])
                .filter(c => c.mime === chosen.mime)[0] || {};
            const outMime = chosen.mime;
            const outExt = outMeta.ext || caps.bestExt;
            const outLabel = outMeta.label || caps.bestLabel;
            const audioSkipped = !chosen.audio || !audioDest;

            /* ── Flux vidéo : créée APRÈS la sonde (la config gagnante
               décide de requestFrame). captureStream(fps) automatique. ── */
            /* Première peinture AVANT la capture : le canvas doit avoir reçu
               au moins un pixel (certains navigateurs n'émettent rien sinon).
               QUELQUES PIXELS — jamais stage.drawFrame ici : dessiner le film
               (images cross-origin) AVANT la capture contamine le canvas et
               captureStream() lève SecurityError (la leçon de v3.34.4). Le
               premier vrai cadre arrive au premier tick, ~16 ms plus tard. */
            try {
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, res.w, res.h);
            } catch (e) { /* la boucle peindra au premier tick */ }
            let videoStream;
            let requestFrameFn = null;
            try {
                videoStream = canvas.captureStream(fps);
                const vt = videoStream.getVideoTracks()[0];
                if (chosen.rf && vt && typeof vt.requestFrame === 'function') {
                    requestFrameFn = () => vt.requestFrame();
                }
            } catch (e) {
                const nm = (e && e.name) ? e.name : '';
                const dm = (e && e.message) ? String(e.message).slice(0, 120) : '';
                console.warn('[Motion] Export : captureStream impossible', e);
                this._pauseAudio(audioTracks);
                if (M.AudioMixer) M.AudioMixer.disconnectExport();
                this._running = false;
                return {
                    ok: false,
                    error: 'Capture du canvas impossible' +
                        (nm === 'SecurityError'
                            ? ' : une image non autorisée a verrouillé le ' +
                              'dessin (origine). Retire l’image de fond ' +
                              'concernée puis réessaie.'
                            : (nm || dm
                                ? ' (' + nm + (dm ? ' : ' + dm : '') + ')'
                                : '.'))
                };
            }
            const pushFrame = () => {
                if (!requestFrameFn) return;
                try { requestFrameFn(); } catch (e) { /* frame suivante */ }
            };

            const tracks = [];
            try { tracks.push(...videoStream.getVideoTracks()); } catch (e) { /* vide */ }
            if (audioDest && !audioSkipped) {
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

            /* ── Enregistreur (options v3.33 : sans débit audio imposé ni
               capture manuelle — la sonde a choisi ce qui produit data) ── */
            let recorder;
            try {
                recorder = new MediaRecorder(stream, {
                    mimeType: outMime,
                    videoBitsPerSecond: this.bitrateFor(res, fps, quality)
                });
            } catch (e) {
                this._cleanup(videoStream, audioTracks);
                if (M.AudioMixer) M.AudioMixer.disconnectExport();
                this._running = false;
                return { ok: false, error: 'Initialisation de l’enregistreur impossible.' };
            }

            /* Journal de démarrage : la moitié du diagnostic tient dans
               cette ligne (mime, résolution, audio, piste, réglages). */
            try {
                const vt0 = videoStream.getVideoTracks()[0];
                let sett = '';
                if (vt0 && typeof vt0.getSettings === 'function') {
                    try {
                        const s0 = vt0.getSettings() || {};
                        if (s0.width) {
                            sett = ' · ' + s0.width + '×' + s0.height +
                                (s0.frameRate ? '@' + Math.round(s0.frameRate) : '');
                        }
                    } catch (e) { /* settings indisponibles */ }
                }
                console.log('[Motion] Export : session ' +
                    (noProbe ? 'sans sonde' : 'avec sonde') +
                    (noAudio ? ' SANS AUDIO' : '') + ' — ' + outMime +
                    ' · ' + res.w + '×' + res.h + '@' + fps +
                    ' · audio=' + !audioSkipped + ' · piste=' +
                    (vt0 ? vt0.readyState : 'aucune') +
                    (vt0 && vt0.muted ? ' (muted)' : '') + sett);
            } catch (e) { /* diagnostic best-effort */ }

            const chunks = [];
            let dataEvents = 0;
            recorder.ondataavailable = e => {
                dataEvents += 1;
                if (e.data && e.data.size) chunks.push(e.data);
            };
            let recorderFatal = null;
            const finished = new Promise(resolve => {
                recorder.onstop = () => resolve();
                recorder.onerror = e => {
                    const en = e && e.error && e.error.name ? e.error.name : '';
                    console.warn('[Motion] Export : erreur enregistreur' +
                        (en ? ' (' + en + ')' : ''), e && e.error);
                    recorderFatal = 'L’enregistreur a rencontré une erreur' +
                        (en ? ' (' + en + ')' : '') + '. Réessaie ' +
                        '(onglet visible, sans autre onglet en lecture).';
                    resolve();
                };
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

            /* État de l'enregistreur figé À L'ARRÊT (après `rec.stop()` le
               navigateur bascule en « inactive » et efface l'information). */
            let recState = '';
            const stopRecording = () => {
                this._pauseAudio(audioTracks);
                try {
                    const st = recorder && recorder.state;
                    if (st && st !== 'inactive') recState = st;
                } catch (e) { /* état indisponible */ }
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
               l'enregistrement au lieu de tuer la boucle en silence.
               v3.34 : chaque dessin réussi est compté (framesDrawn) et pousse
               une frame dans le flux ; les échecs ne sont plus avalés en
               silence — journal + compteur, et un export sans aucune frame
               est refusé (le fichier de 184 Ko du passé). */
            let fatal = null;
            let restartNoAudio = false;
            let framesDrawn = 0;
            let framesFailed = 0;
            let hiddenSkipped = 0;
            let warnedNoChunk = false;
            const tick = async () => {
                try {
                    if (this._cancelled) { stopRecording(); return; }
                    const elapsed = (now() - t0) / 1000;

                    /* Onglet en arrière-plan : le rendu navigateur est gelé et
                       le flux ne recevrait aucune frame utile — on saute le
                       tick (secondes hors-onglet déduites) plutôt que de
                       produire un fichier vide. visibilityState (pas hidden) :
                       jsdom dit « prerender », pas une page masquée réelle. */
                    if (typeof document !== 'undefined' &&
                        document.visibilityState === 'hidden') {
                        hiddenSkipped += 1;
                        timer = setTimeout(tick, interval);
                        return;
                    }
                    /* Contexte 2D perdu (mémoire graphique) : les dessins
                       deviennent des no-ops silencieux et le flux ne reçoit
                       plus rien — on arrête avec une explication. */
                    if (ctx && ctx.isContextLost && ctx.isContextLost()) {
                        fatal = 'Canvas de rendu perdu (mémoire graphique) : ' +
                            'recharge la page puis réessaie.';
                        stopRecording();
                        return;
                    }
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
                    let drew = false;
                    if (typeof stage.drawFrame === 'function') {
                        try {
                            await stage.drawFrame(ctx, t, res);
                            drew = true;
                        } catch (e) {
                            framesFailed += 1;
                            if (framesFailed <= 3) {
                                console.warn('[Motion] Export : cadre non dessiné', e);
                            }
                        }
                    } else {
                        const idx = (typeof tl.sceneAt === 'function')
                            ? tl.sceneAt(t)
                            : M.SVGToCanvas.sceneIndexAt(segments, t);
                        const slots = stage.slots() || [];
                        const slot = slots[idx];
                        if (slot) {
                            try {
                                const ok = await M.SVGToCanvas.drawSlot(ctx, slot, res.w, res.h);
                                drew = ok !== false;
                                if (!drew) {
                                    framesFailed += 1;
                                    if (framesFailed <= 3) {
                                        console.warn('[Motion] Export : rasterisation du ' +
                                            'storyboard impossible (scene ' + (idx + 1) + ')');
                                    }
                                }
                            } catch (e) {
                                framesFailed += 1;
                                if (framesFailed <= 3) {
                                    console.warn('[Motion] Export : cadre non dessiné', e);
                                }
                            }
                        } else {
                            framesFailed += 1;
                        }
                        if (plan.subtitles && plan.subtitles.enabled !== false &&
                            plan.subtitles.burnIn !== false) {
                            const scene = plan.scenes[idx];
                            const local = t - segStartOf(scene ? scene.id : null);
                            const cue = M.SVGToCanvas.cueAt(scene, local);
                            if (cue) this._drawCue(ctx, cue, res, plan.subtitles);
                        }
                    }
                    if (drew) {
                        framesDrawn += 1;
                        pushFrame();
                    }

                    /* Contamination du canvas (une image non autorisée a
                       traversé les gardes) : la spec impose que le flux
                       devienne muet — on arrête AU PREMIER cadre avec
                       l'explication, pas au bout de 78 s de zéro octet. */
                    if (framesDrawn === 1 && ctx.getImageData) {
                        try {
                            ctx.getImageData(0, 0, 1, 1);
                        } catch (te) {
                            if (te && te.name === 'SecurityError') {
                                fatal = 'Une image non autorisée a verrouillé ' +
                                    'le dessin (origine) : export impossible ' +
                                    'avec cette image. Retire l’image de fond ' +
                                    'concernée puis réessaie.';
                                stopRecording();
                                return;
                            }
                        }
                    }

                    /* Zéro fragment après 2 s : premier signal que l'encodeur
                       ne se met pas en route (diagnostic F12 immédiat, sans
                       attendre la fin de l'export). */
                    if (!warnedNoChunk && elapsed > 2 && chunks.length === 0) {
                        warnedNoChunk = true;
                        let vts = '?';
                        try {
                            const vt = videoStream && videoStream.getVideoTracks &&
                                videoStream.getVideoTracks()[0];
                            vts = vt ? vt.readyState : 'aucune';
                        } catch (e) { vts = 'inconnu'; }
                        console.warn('[Motion] Export : aucun fragment après 2 s ' +
                            '— piste=' + vts + ' · enregistreur=' +
                            (recorder && recorder.state) +
                            ' · événements=' + dataEvents);
                    }

                    /* ── Zéro fragment après 3 s : pipeline bloqué, on
                       tranche vite (plus d'export de 78 s pour rien) ── */
                    if (elapsed > 3 && chunks.length === 0) {
                        let deadTrack = false;
                        let mutedTrack = false;
                        try {
                            const vtd = videoStream && videoStream.getVideoTracks &&
                                videoStream.getVideoTracks()[0];
                            deadTrack = !vtd || vtd.readyState === 'ended';
                            /* Piste muette : canvas contaminé APRÈS la
                               capture (spec : le flux s'éteint). */
                            mutedTrack = !!(vtd && vtd.muted);
                        } catch (e) { deadTrack = true; }
                        if (mutedTrack) {
                            fatal = 'Capture muette : une image non autorisée ' +
                                'a verrouillé le canvas (origine). Retire ' +
                                'l’image de fond concernée puis réessaie.';
                            stopRecording();
                            return;
                        }
                        if (deadTrack) {
                            fatal = 'Piste de capture vidéo terminée après ' +
                                Math.round(elapsed) + ' s : réessaie (onglet ' +
                                'visible) ou change de navigateur.';
                            stopRecording();
                            return;
                        }
                        if (dataEvents > 0) {
                            /* L'enregistreur émet des événements mais ZÉRO
                               octet : la piste audio du mixeur est le suspect
                               (destination sans entrée quand aucun élément
                               n'est branché — la sonde ne le voit pas, ses
                               éléments sont en pause). Reprise en vidéo seule. */
                            if (!noAudio) {
                                restartNoAudio = true;
                                console.warn('[Motion] Export : encodeur muet ' +
                                    'malgré ' + dataEvents + ' événements — ' +
                                    'nouvelle session SANS AUDIO');
                                stopRecording();
                                return;
                            }
                            fatal = 'L’enregistreur émet sans produire d’octet ' +
                                '(audio déjà retiré) : réessaie ou change de ' +
                                'navigateur.';
                            stopRecording();
                            return;
                        }
                        /* dataEvents === 0 : un multiplexeur peut bufferiser
                           jusqu'au stop (MP4) — on laisse tourner, l'avertissement
                           2 s reste en console. */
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
            /* État capturé AVANT nettoyage (les pistes s'arrêtent). */
            let vtState = '';
            try {
                const vt = videoStream && videoStream.getVideoTracks &&
                    videoStream.getVideoTracks()[0];
                vtState = vt ? (vt.readyState || 'inconnu') : 'aucune';
            } catch (e) { vtState = 'inconnu'; }
            this._pauseAudio(audioTracks);
            this._cleanup(videoStream, audioTracks);
            if (M.AudioMixer) M.AudioMixer.disconnectExport();
            this._running = false;

            /* Reprise v3.34.4 : encodeur muet → nouvelle session SANS AUDIO
               (la piste du mixeur sans entrée est le suspect principal). */
            if (restartNoAudio && !this._cancelled) {
                return await this.export(plan, onProgress, stage,
                    { noProbe: true, noAudio: true });
            }
            if (fatal) return { ok: false, error: fatal };
            if (recorderFatal) return { ok: false, error: recorderFatal };
            if (this._cancelled) return { ok: false, cancelled: true };
            if (!chunks.length) {
                if (framesDrawn === 0) {
                    return {
                        ok: false,
                        error: 'Export impossible : aucun cadre n’a été dessiné ' +
                            '(détails dans la console, F12). Corige le rendu ' +
                            'de la scène puis réessaie.'
                    };
                }
                let ctxLost = false;
                try { ctxLost = !!(ctx && ctx.isContextLost && ctx.isContextLost()); }
                catch (e) { ctxLost = false; }
                const probeNote = noProbe
                    ? (noAudio ? 'sans sonde, sans audio' : 'sans sonde')
                    : ('sonde ' + probeLog + ' OK');
                const fragNote = 'frag ' + dataEvents + '×' + chunks.length +
                    ' · piste=' + vtState + ' · enr=' + recState +
                    ' · canvasPerdu=' + ctxLost;
                console.warn('[Motion] Export : zéro octet malgré ' + framesDrawn +
                    ' cadres — ' + fragNote + ' · ' + probeNote);
                /* Reprise v3.34.3 : la session SANS sonde (config v3.33,
                   canvas neuf) tranche — si elle produit un fichier, la
                   sonde était le problème ; sinon l'état ci-dessus dit où. */
                if (!noProbe) {
                    console.warn('[Motion] Export : nouvelle session SANS sonde ' +
                        '(config v3.33) pour trancher');
                    return await this.export(plan, onProgress, stage, { noProbe: true });
                }
                return {
                    ok: false,
                    error: 'Aucune donnée produite par le navigateur (' +
                        framesDrawn + ' cadres dessinés · ' + probeNote +
                        ' · ' + fragNote + '). Réessaie ou change de navigateur.'
                };
            }
            const blob = new Blob(chunks, { type: outMime.split(';')[0] });

            /* ── Garde-fous d'honnêteté (v3.34) ──
               Un export qui n'a dessiné AUCUNE frame, ou un fichier
               dérisoire pour une longue durée, est un échec — pas un succès
               silencieux de 184 Ko. */
            if (framesDrawn === 0) {
                return {
                    ok: false,
                    error: 'Export incomplet : aucun cadre n’a été capturé ' +
                        '(onglet en arrière-plan ?). Garde l’onglet visible ' +
                        'pendant toute l’exportation puis réessaie.'
                };
            }
            const expectedSec = duration;
            const minBytes = Math.max(50 * 1024, Math.round(expectedSec * 8 * 1024));
            if (expectedSec > 10 && blob.size < minBytes) {
                return {
                    ok: false,
                    error: 'Export incomplet : fichier trop petit (' +
                        Math.round(blob.size / 1024) + ' Ko pour ' +
                        Math.round(expectedSec) + ' s). Garde l’onglet visible ' +
                        'puis réessaie.'
                };
            }
            /* Durée réellement encodée (frames dessinées / fps) : si l'écart
               avec la durée du plan dépasse 20 %, on le signale. */
            const encodedSec = framesDrawn / fps;
            const realDuration = Math.min(duration, Math.max(encodedSec, 0.1));
            if (duration > 2 && Math.abs(encodedSec - duration) / duration > 0.2) {
                console.warn('[Motion] Export : durée encodée ' +
                    Math.round(encodedSec) + ' s pour un plan de ' +
                    Math.round(duration) + ' s (' + framesFailed +
                    ' cadres en échec, ' + hiddenSkipped + ' ticks masqués).');
            }
            const out = {
                ok: true,
                blob: blob,
                ext: outExt,
                mime: outMime,
                duration: realDuration,
                label: outLabel,
                frames: framesDrawn
            };
            if (audioSkipped) {
                /* Avertissement HONNÊTE (v3.34.6) : la cause dépend du cas.
                   - toutes les voix sont des voix du navigateur → il n'existe
                     AUCUN fichier audio ; la raison du repli Piper
                     (track.ttsFallback, posée au moment de la génération) est
                     recopiée telle quelle pour dire POURQUOI ;
                   - des pistes avec fichier existent mais le navigateur a
                     refusé la piste sonore → message d'origine ;
                   - plan muet (aucune piste) → le silence est attendu :
                     aucun avertissement. */
                const vTracks = (plan.audio && Array.isArray(plan.audio.tracks))
                    ? plan.audio.tracks : [];
                const vReason = vTracks
                    .map(t => t && (t.ttsFallback || t.error)).find(Boolean) || '';
                const allBrowser = vTracks.length > 0 &&
                    vTracks.every(t => t && t.tts === 'browser');
                if (allBrowser) {
                    out.warning = 'Voix non exportées : elles viennent de la ' +
                        'voix du navigateur (Piper indisponible' +
                        (vReason ? ' : ' + String(vReason).slice(0, 120) : '') +
                        ') — aucun fichier audio n\'existe, la vidéo est muette.';
                } else if (vTracks.length) {
                    out.warning = 'Audio non enregistré (piste sonore refusée ' +
                        'par ce navigateur)' +
                        (vReason ? ' — ' + String(vReason).slice(0, 120) : '') +
                        ' : vidéo seule, sans voix.';
                }
            }
            return out;
        },

        cancel() { this._cancelled = true; },

        /* ── Sonde d'enregistrement (v3.34.2) ─────────────────────────────
           Enregistre ~300 ms d'un canvas avec la combinaison demandée et
           répond { ok, why } selon que des données sont RÉELLEMENT
           produites. v3.34.3 : canvas, débit et découpage peuvent être
           ceux de la vraie session (`opts` : { res, bitrate, timeslice }) —
           la sonde devient une répétition fidèle, pas un test à 64 px /
           500 kbit. Jamais d'exception : échec = { ok:false, why }. */
        _probeConfig(mime, withAudio, useRf, audioDest, fps, opts) {
            return new Promise(resolve => {
                let done = false;
                const finish = (ok, why) => {
                    if (done) return;
                    done = true;
                    resolve({ ok: !!ok, why: why || (ok ? 'ok' : 'échec') });
                };
                let vs = null;
                let rec = null;
                try {
                    const pc = document.createElement('canvas');
                    pc.width = Math.max(1, Math.round(
                        (opts && opts.res && Number(opts.res.w)) || 64));
                    pc.height = Math.max(1, Math.round(
                        (opts && opts.res && Number(opts.res.h)) || 64));
                    const pctx = pc.getContext('2d');
                    if (!pctx) { finish(false, 'contexte 2D absent'); return; }
                    pctx.fillStyle = '#123456';
                    pctx.fillRect(0, 0, pc.width, pc.height);
                    vs = pc.captureStream(Math.max(1, Math.min(30, Number(fps) || 30)));
                    const trs = [];
                    const vt = vs.getVideoTracks()[0];
                    if (vt) trs.push(vt);
                    if (withAudio && audioDest) {
                        trs.push.apply(trs, audioDest.stream.getAudioTracks());
                    }
                    if (!trs.length) { finish(false, 'aucune piste à enregistrer'); return; }
                    rec = new MediaRecorder(new MediaStream(trs), {
                        mimeType: mime,
                        videoBitsPerSecond: (opts && Number(opts.bitrate)) || 500000
                    });
                    const got = [];
                    rec.ondataavailable = e => { if (e.data && e.data.size) got.push(e.data); };
                    const close = (ok, why) => {
                        try { if (vs) vs.getTracks().forEach(t => t.stop()); } catch (e) { /* rien */ }
                        finish(ok, why);
                    };
                    rec.onstop = () => close(got.length > 0,
                        got.length ? 'ok' : 'aucune donnée produite');
                    rec.onerror = () => close(false, 'erreur enregistreur');
                    rec.start((opts && opts.timeslice) || undefined);
                    /* Frame PENDANT l'enregistrement (t=100 ms), arrêt à
                       300 ms : laisse à l'encodeur le temps d'émettre. */
                    setTimeout(() => {
                        try {
                            pctx.fillStyle = '#654321';
                            pctx.fillRect(0, 0, pc.width, pc.height);
                            if (useRf && vt && typeof vt.requestFrame === 'function') {
                                vt.requestFrame();
                            }
                        } catch (e) { /* dessin de sonde best-effort */ }
                    }, 100);
                    setTimeout(() => {
                        try { rec.stop(); } catch (e) { close(false, 'arrêt impossible'); }
                    }, 300);
                } catch (e) {
                    try { if (vs) vs.getTracks().forEach(t => t.stop()); } catch (e2) { /* rien */ }
                    finish(false, 'exception : ' + ((e && e.name) || 'Error') + ' — ' +
                        String((e && e.message) || e).slice(0, 60));
                }
            });
        },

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
                /* v3.34.9 : recréation dès que le BLOB change (une régénération
                   garde la même clé : sinon l'export rejouait l'ancien audio). */
                if (!entry || entry.blob !== blob) {
                    if (entry) {
                        try { entry.el.pause(); } catch (e) { /* rien */ }
                        if (M.AudioMixer.detach) M.AudioMixer.detach(track.id);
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
                    entry = { el: el, url: url, blobKey: track.blobKey, blob: blob };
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
                /* Ombre portée : lisible sur image claire (l'image reste
                   visible, le texte se détache sans boîte opaque). */
                ctx.shadowColor = 'rgba(0,0,0,0.9)';
                ctx.shadowBlur = Math.round(size * 0.3);
                ctx.shadowOffsetY = Math.round(size * 0.07);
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
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;
                ctx.shadowOffsetY = 0;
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

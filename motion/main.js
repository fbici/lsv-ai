/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — amorçage (Sprint 3 : plan → scènes SVG → lecture)
   ───────────────────────────────────────────────────────────────────────────
   Charge un plan (IA via passerelle ou import JSON), le normalise/valide,
   construit les couches des scènes, les rend en emplacements empilés et
   pilote la lecture (timeline, transitions, gestes, transport).
   Aucun plan de démonstration : le stage reste vide jusqu'à une génération
   ou un import (v3.31).
   Modèle exposé : window.LSVMotion.App.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const state = {
        plan: null, sceneIndex: 0, tl: null, slots: [], scrubbing: false,
        selectedLayerId: null, history: null,
        /* Film (moteur de génération vidéo v3.32) : lecteur actif ou null.
           Tant qu'un film est monté, le storyboard SVG est masqué. */
        film: null, filmSceneIndex: -1
    };

    /* Horloge active : le film remplace la timeline du plan (transport,
       recherche, compte à rebours — un seul moteur de temps à l'écran). */
    function activeTl() {
        return state.film ? state.film.tl : state.tl;
    }

    /* Referme proprement le film (bouton ✕, nouveau plan, nouvelle vidéo). */
    function destroyFilm(silent) {
        const film = state.film;
        if (!film) return false;
        state.film = null;
        state.filmSceneIndex = -1;
        try { film.destroy(); } catch (e) { /* best-effort */ }
        const close = document.getElementById('mo-film-close');
        if (close) close.hidden = true;
        const stage = document.getElementById('mo-stage');
        if (stage) stage.classList.remove('mo-film-on');
        if (!silent) log('Film fermé — le storyboard du plan reprend.', 'ok');
        return true;
    }

    function wireFilmClose() {
        const close = document.getElementById('mo-film-close');
        if (close) close.addEventListener('click', () => { destroyFilm(); });
    }

    /* ── Journal ────────────────────────────────────────────────────────── */
    /* Les erreurs brutes (navigateur, import dynamique, chemins internes)
       restent en console.warn côté fournisseur ; le journal et les infobulles
       n'affichent jamais URL, extensions ni noms de fichiers internes. */
    function sanitizeErrorText(msg) {
        let s = (msg == null) ? '' : String(msg);
        s = s.replace(/failed to fetch dynamically imported module/gi, ' ');
        s = s.replace(/error loading dynamically imported module/gi, ' ');
        s = s.replace(/importing a module script failed/gi, ' ');
        s = s.replace(/\b(?:typeerror|referenceerror|syntaxerror|rangeerror)\b/gi, ' ');
        s = s.replace(/https?:\/\/\S+/g, ' ');
        s = s.replace(/\.(?:js|mjs|cjs|wasm|onnx|json|css|html|svg|mp4|webm|wav|mp3)\b/gi, ' ');
        s = s.replace(/\b(?:motion|vendor|audio|render|ui|core|svg|storage|supabase|functions)\b/gi, ' ');
        s = s.replace(/\btests\//g, ' ');
        s = s.replace(/\s+/g, ' ').trim();
        return (s && /[a-z0-9]/i.test(s)) ? s :
            'Erreur technique (détail dans la console).';
    }

    function log(msg, kind) {
        const box = document.getElementById('mo-log');
        if (!box) return;
        const line = document.createElement('div');
        line.className = 'mo-log-line' + (kind ? ' ' + kind : '');
        line.textContent = (kind === 'error') ? sanitizeErrorText(msg) : msg;
        if (box.querySelector('.mo-empty')) box.innerHTML = '';
        box.prepend(line);
        while (box.children.length > 30) box.removeChild(box.lastChild);
    }

    function setError(err) {
        const msg = (err && err.message) ? err.message : String(err);
        log(msg, 'error');
    }

    /* Analytics best-effort (patron contact.js) : jamais bloquant. */
    function track(event, props) {
        try {
            if (window.LSVAnalytics && typeof window.LSVAnalytics.track === 'function') {
                window.LSVAnalytics.track(event, props);
            }
        } catch (e) { /* analytics absent : on continue */ }
    }

    /* ── Rendu du plan ──────────────────────────────────────────────────── */
    function directionFromForm() {
        const g = id => {
            const el = document.getElementById(id);
            return el ? el.value : '';
        };
        const d = M.Schema.defaultDirection();
        d.format = g('mo-format') || d.format;
        d.narration = g('mo-narration') || d.narration;
        d.style = g('mo-style') || d.style;
        d.animationStyle = g('mo-animation') || d.animationStyle;
        d.tone = g('mo-tone') || d.tone;
        d.scenesTarget = Number(g('mo-scenes')) || 0;
        d.resolution = M.Schema.FORMATS[d.format];
        return d;
    }

    function setPlan(plan, sourceLabel) {
        M.Schema.ensureProject(plan);
        const v = M.Schema.validatePlan(plan);
        if (!v.ok) {
            log('Plan refusé : ' + v.errors[0], 'error');
            return false;
        }
        cancelCountdown();
        /* Nouveau plan : le film monté serait périmé (on le referme d'abord
           pour que le stage redevienne le storyboard SVG). */
        destroyFilm(true);
        M.SVGEngine.buildLayers(plan);
        if (state.tl) state.tl.destroy();
        /* Nouveau projet : pool audio d'export jeté (éléments liés à l'ancien
           graphe — createMediaElementSource n'appelle qu'une fois par élément). */
        if (M.Exporter) M.Exporter.reset();
        state.plan = plan;
        state.sceneIndex = 0;
        state.selectedLayerId = null;
        /* Atelier : le sélecteur de voix suit le plan chargé (projet sauvé
           ou nouveau plan) — options remplies par wireCreation(). */
        const voicePick = document.getElementById('mo-voice-pick');
        if (voicePick && plan.audio && voicePick.options.length > 1) {
            const wanted = plan.audio.voiceDefault || 'auto';
            const known = Array.prototype.some.call(voicePick.options,
                o => o.value === wanted);
            if (known) voicePick.value = wanted;
            else plan.audio.voiceDefault = 'auto';
        }
        if (!state.history) state.history = M.HistoryManager.create();
        state.history.seed(plan);
        state.slots = buildSlots(plan);
        state.tl = M.Timeline.create(plan);
        wireTimeline(state.tl);
        syncTransport();
        renderPlanCard(plan);
        renderSceneList(plan);
        renderScene(0, { instant: true });
        renderPanels();
        /* v3.34 : nouveau plan → carte Propriétés dépliée (vue « Idées »
           visible immédiatement ; repli transitoire, sans écraser le choix
           enregistré de l'utilisateur). */
        const propsCard = document.getElementById('mo-props-card');
        if (propsCard && propsCard.classList.contains('mo-card-collapsed')) {
            applyFold(propsCard, false);
        }
        syncUndoButtons();
        /* Audio : recharge les blobs enregistrés (best-effort) puis rend. */
        renderVoice();
        M.AudioCache.load(plan).then(() => renderVoice()).catch(() => {});
        log('Plan « ' + plan.name + ' » chargé (' + plan.scenes.length +
            ' scènes, ' + plan.characters.length + ' personnages) — ' + sourceLabel, 'ok');
        return true;
    }

    /* Contexte transmis aux panneaux d'édition. */
    function ctx() {
        return {
            plan: state.plan,
            sceneIndex: state.sceneIndex,
            selectedLayerId: state.selectedLayerId,
            tl: state.tl,
            onChange: mutate,
            onSeek: selectScene,
            onSelect: selectScene
        };
    }

    /* Mutation d'édition : applique, journalise (annuler/rétablir), rafraîchit. */
    function mutate(label, fn) {
        if (!state.plan) return false;
        try {
            fn(state.plan);
        } catch (e) {
            setError(e);
            return false;
        }
        /* La sélection peut viser une couche détruite par la mutation. */
        if (state.selectedLayerId &&
            !M.PropertiesPanel.findLayer(state.plan, state.selectedLayerId)) {
            state.selectedLayerId = null;
        }
        state.history.record(state.plan);
        refreshAll();
        log('Édition : ' + label, 'ok');
        return true;
    }

    /* Reconstruit l'ensemble de l'UI après une mutation (conservant la
       scène active et la sélection quand elles existent encore).
       En mode film, le stage n'est pas touché (le film reste monté). */
    function refreshAll() {
        const plan = state.plan;
        if (!plan) return;
        if (state.sceneIndex >= plan.scenes.length) state.sceneIndex = plan.scenes.length - 1;
        if (!state.film) {
            state.slots = buildSlots(plan);
            /* Recrée la timeline sur la nouvelle durée (sans perdre la position). */
            const keep = state.tl ? state.tl.time : 0;
            if (state.tl) state.tl.destroy();
            state.tl = M.Timeline.create(plan);
            wireTimeline(state.tl);
            state.tl.seek(Math.min(keep, state.tl.duration));
            showSlot(state.sceneIndex, { force: true, instant: true });
        }
        renderPlanCard(plan);
        renderSceneList(plan);
        renderPanels();
        syncTransport();
        syncUndoButtons();
    }

    function renderPanels() {
        M.PropertiesPanel.render(ctx());
        M.TimelineView.render(ctx());
        renderVoice();
        renderStepper();
    }

    function undo() {
        if (!state.history) return false;
        const prev = state.history.undo();
        if (!prev) return false;
        applyHistoryState(prev, 'Annuler');
        return true;
    }

    function redo() {
        if (!state.history) return false;
        const next = state.history.redo();
        if (!next) return false;
        applyHistoryState(next, 'Rétablir');
        return true;
    }

    function applyHistoryState(snapshot, label) {
        state.plan = snapshot;
        if (state.sceneIndex >= snapshot.scenes.length) state.sceneIndex = snapshot.scenes.length - 1;
        if (state.selectedLayerId &&
            !M.PropertiesPanel.findLayer(snapshot, state.selectedLayerId)) {
            state.selectedLayerId = null;
        }
        refreshAll();
        log(label + ' : ' + snapshot.scenes.length + ' scène(s)', 'ok');
    }

    function syncUndoButtons() {
        const u = document.getElementById('mo-undo');
        const r = document.getElementById('mo-redo');
        if (u) u.disabled = !(state.history && state.history.canUndo);
        if (r) r.disabled = !(state.history && state.history.canRedo);
    }

    /* Clic sur la scène (sélection de couche). */
    function selectLayerFromEvent(e) {
        const target = e.target && e.target.closest ? e.target.closest('[data-layer]') : null;
        if (!target || target.getAttribute('data-layer') === 'background') {
            state.selectedLayerId = null;
        } else {
            state.selectedLayerId = target.getAttribute('data-layer');
            /* Propriétés auto-ouvertes au clic sur une couche (Sprint 8) :
               dépliage transitoire, sans écraser le choix enregistré. */
            const props = document.getElementById('mo-props-card');
            if (props && props.classList.contains('mo-card-collapsed')) {
                applyFold(props, false);
            }
        }
        M.PropertiesPanel.render(ctx());
    }

    /* Sélection d'une scène (depuis la liste ou la timeline). */
    function selectScene(i) {
        const tl = state.tl;
        if (tl) {
            const seg = tl.segments[i];
            if (seg) tl.seek(seg.start);
        }
        showSlot(i, { force: true });
        M.PropertiesPanel.render(ctx());
        M.TimelineView.update(ctx());
    }

    /* Outils scènes : ajouter / monter / descendre / supprimer. */
    function wireSceneTools() {
        const add = document.getElementById('mo-scene-add');
        const up = document.getElementById('mo-scene-up');
        const down = document.getElementById('mo-scene-down');
        const del = document.getElementById('mo-scene-del');
        if (add) add.addEventListener('click', () => {
            mutate('ajout de scène', p => {
                M.ScenesPanel.addAfter(p, state.sceneIndex);
            });
            /* Activer la scène insérée (juste après l'active). */
            selectScene(Math.min(state.sceneIndex + 1, state.plan.scenes.length - 1));
        });
        if (up) up.addEventListener('click', () => {
            const from = state.sceneIndex;
            if (from <= 0) return;
            mutate('montée de scène', p => { M.ScenesPanel.move(p, from, from - 1); });
            selectScene(from - 1);
        });
        if (down) down.addEventListener('click', () => {
            const from = state.sceneIndex;
            if (from >= state.plan.scenes.length - 1) return;
            mutate('descente de scène', p => { M.ScenesPanel.move(p, from, from + 1); });
            selectScene(from + 1);
        });
        if (del) del.addEventListener('click', () => {
            const at = state.sceneIndex;
            if (state.plan.scenes.length <= 1) {
                log('Impossible de supprimer : il faut au moins une scène.', 'error');
                return;
            }
            mutate('suppression de scène', p => { M.ScenesPanel.removeAt(p, at); });
            selectScene(Math.min(at, state.plan.scenes.length - 1));
        });
    }

    /* Annuler / rétablir. */
    function wireHistoryButtons() {
        const u = document.getElementById('mo-undo');
        const r = document.getElementById('mo-redo');
        if (u) u.addEventListener('click', () => { undo(); });
        if (r) r.addEventListener('click', () => { redo(); });
    }

    /* ── Sauvegarde / ouverture / échange (Sprint 4) ─────────────────────── */
    function refreshProjectsSelect() {
        const sel = document.getElementById('mo-projects');
        if (!sel) return;
        const current = sel.value;
        sel.innerHTML = '';
        const base = document.createElement('option');
        base.value = '';
        base.textContent = 'Mes projets…';
        sel.appendChild(base);
        M.ProjectStorage.list().forEach(p => {
            const o = document.createElement('option');
            o.value = p.id;
            o.textContent = p.name + ' (' + p.scenes + ' s)';
            sel.appendChild(o);
        });
        if (current) sel.value = current;
    }

    /* ── Bibliothèque « Mes vidéos » (v3.33) ────────────────────────────── */
    function refreshFilmsSelect() {
        const sel = document.getElementById('mo-films');
        if (!sel || !M.FilmLibrary) return;
        const current = sel.value;
        sel.innerHTML = '';
        const base = document.createElement('option');
        base.value = '';
        base.textContent = 'Mes vidéos…';
        sel.appendChild(base);
        M.FilmLibrary.list().forEach(f => {
            const o = document.createElement('option');
            o.value = f.id;
            o.textContent = f.titre + ' (' + f.scenes + ' s)';
            sel.appendChild(o);
        });
        if (current) sel.value = current;
    }

    /* Recharge un film enregistré : hydratation SEULE (zéro quota), puis
       montage du lecteur. Le bouton « Exporter la vidéo » existant s'applique. */
    async function openFilm(id) {
        if (!M.FilmLibrary || !M.FilmAssets || !M.FilmPlayer) return false;
        const film = M.FilmLibrary.load(id);
        if (!film) {
            log('Vidéo introuvable dans la bibliothèque.', 'error');
            return false;
        }
        try {
            cancelCountdown();
            destroyFilm(true);
            setLoading(true, 'Restauration de la vidéo…');
            await M.FilmAssets.hydrate(film, { log: log });
            const player = M.FilmPlayer.create(film, {});
            state.film = player;
            state.filmSceneIndex = -1;
            wireFilm(player);
            const close = document.getElementById('mo-film-close');
            if (close) close.hidden = false;
            const label = document.getElementById('mo-stage-label');
            if (label) label.textContent = 'Film · ' + (film.titre || '');
            const dims = document.getElementById('mo-stage-dims');
            if (dims) dims.textContent = '1080×1920 · ' + film.scenes.length + ' scène(s)';
            setLoading(false);
            log('Vidéo restaurée : « ' + (film.titre || '') + ' » (sans quota).', 'ok');
            player.play();
            syncTransport();
            return true;
        } catch (e) {
            setLoading(false);
            setError(e);
            return false;
        }
    }

    function saveProject() {
        if (!state.plan) return false;
        const v = M.Schema.validatePlan(state.plan);
        if (!v.ok) {
            log('Sauvegarde refusée : ' + v.errors[0], 'error');
            return false;
        }
        try {
            const entry = M.ProjectStorage.save(state.plan);
            refreshProjectsSelect();
            const sel = document.getElementById('mo-projects');
            if (sel) sel.value = entry.id;
            /* Purge des blobs audio orphelins (best-effort, R7). */
            try {
                const used = new Set();
                (state.plan.audio.tracks || []).forEach(t => {
                    if (t && t.blobKey) used.add(String(t.blobKey));
                });
                if (M.IDB && M.IDB.supported()) M.IDB.pruneBlobs(used).catch(() => {});
            } catch (e) { /* best-effort */ }
            log('Projet « ' + entry.name + ' » enregistré (' + entry.scenes + ' scènes).', 'ok');
            return true;
        } catch (e) {
            setError(e);
            return false;
        }
    }

    function openProject(id) {
        const plan = M.ProjectStorage.load(id);
        if (!plan) {
            log('Projet introuvable.', 'error');
            return false;
        }
        return setPlan(plan, 'projet enregistré');
    }

    function exportProject() {
        if (!state.plan) return null;
        try {
            const json = M.ProjectStorage.exportJson(state.plan);
            /* Téléchargement best-effort (jsdom n'a pas de Blob URL). */
            try {
                const blob = new Blob([json], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = (state.plan.name || 'plan') + '.lsvmotion.json';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            } catch (e) { /* export texte seulement */ }
            log('Plan exporté en JSON (' + json.length + ' octets).', 'ok');
            return json;
        } catch (e) {
            setError(e);
            return null;
        }
    }

    /* ── Export vidéo (Sprint 6) ─────────────────────────────────────────── */
    /* Ouvre la boîte d'export en lui passant un stage « vivant » : les
       getters évitent une référence périmée si l'UI est reconstruite.
       Mode film (v3.32) : le plan d'export et le stage viennent du film
       (rendu canvas via stage.drawFrame) — l'export reste MediaRecorder. */
    function videoExport() {
        const film = state.film;
        if (!state.plan && !film) {
            log('Charge un plan avant d’exporter la vidéo.', 'error');
            return false;
        }
        if (M.Exporter && M.Exporter.isRunning()) {
            log('Un export est déjà en cours : attends sa fin ou annule-le.', 'error');
            return false;
        }
        let plan;
        let stage;
        if (film) {
            plan = film.exportPlan();
            stage = film.stageAdapter();
        } else {
            if (!state.slots.length) state.slots = buildSlots(state.plan);
            plan = state.plan;
            stage = {
                slots: () => state.slots,
                tl: () => state.tl,
                show: (i, o) => showSlot(i, o)
            };
        }
        return M.ExportDialog.open({
            plan: plan,
            stage: stage,
            log: log,
            track: track
        });
    }

    function wireTopbar() {
        const save = document.getElementById('mo-save');
        const sel = document.getElementById('mo-projects');
        const filmsSel = document.getElementById('mo-films');
        const exp = document.getElementById('mo-export');
        const expVid = document.getElementById('mo-export-video');
        const imp = document.getElementById('mo-import');
        if (save) save.addEventListener('click', saveProject);
        if (sel) sel.addEventListener('change', () => {
            if (sel.value) openProject(sel.value);
        });
        if (filmsSel) filmsSel.addEventListener('change', () => {
            if (filmsSel.value) openFilm(filmsSel.value);
        });
        if (exp) exp.addEventListener('click', exportProject);
        if (expVid) expVid.addEventListener('click', videoExport);
        if (imp) imp.addEventListener('change', () => {
            const file = imp.files && imp.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const plan = M.ProjectStorage.importJson(String(reader.result));
                    setPlan(plan, 'importé');
                    log('Plan importé : « ' + plan.name + ' »', 'ok');
                } catch (e) {
                    setError(e);
                }
            };
            reader.readAsText(file);
        });
        refreshProjectsSelect();
        refreshFilmsSelect();
    }

    /* Rend TOUTES les scènes en emplacements empilés (une seule visible). */
    function buildSlots(plan) {
        const stage = document.getElementById('mo-stage');
        /* Sous-titres : nœud permanent, ré-inséré après le raclage du stage
           (Sprint 8 — buildSlots vide innerHTML à chaque édition). */
        const sub = document.getElementById('mo-sub-overlay');
        stage.innerHTML = '';
        const slots = [];
        plan.scenes.forEach((s, i) => {
            const slot = document.createElement('div');
            slot.className = 'mo-scene-slot';
            slot.setAttribute('data-scene-slot', String(i));
            try {
                slot.appendChild(M.SVGEngine.renderScene(plan, i));
            } catch (e) {
                const bad = document.createElement('div');
                bad.className = 'mo-empty';
                bad.textContent = 'Scène ' + (i + 1) + ' illisible.';
                slot.appendChild(bad);
            }
            stage.appendChild(slot);
            slots.push(slot);
        });
        if (sub) stage.appendChild(sub);
        return slots;
    }

    /* Affiche un emplacement de scène (transition à l'entrée, gestes).
       En mode film, le stage est au film : aucun remplacement SVG. */
    function showSlot(index, opts) {
        const plan = state.plan;
        if (state.film || !plan || !state.slots.length) return;
        const i = Math.max(0, Math.min(index, state.slots.length - 1));
        const force = !!(opts && opts.force);
        if (!force && i === state.sceneIndex && state.slots[i] &&
            state.slots[i].classList.contains('active')) return;
        const prev = state.sceneIndex;
        const prevSlot = state.slots[prev];
        const nextSlot = state.slots[i];
        const instantMode = !!(opts && opts.instant) || prev === i || !window.gsap;

        /* Sortie de l'ancienne scène (classe .leaving : reste affichée le
           temps du tween, sans compter comme scène active). */
        if (prevSlot && prevSlot !== nextSlot && !instantMode) {
            const outName = (plan.scenes[prev].transition && plan.scenes[prev].transition.out) || 'cut';
            const leaving = prevSlot;
            leaving.classList.remove('active');
            leaving.classList.add('leaving');
            M.Gestures.killScene(leaving);
            const tw = M.Transitions.apply(outName, leaving, 'out', {
                onComplete: () => {
                    leaving.classList.remove('leaving');
                    leaving.style.opacity = '';
                    leaving.style.transform = '';
                }
            });
            if (!tw) {
                leaving.classList.remove('leaving');
                leaving.style.opacity = '';
                leaving.style.transform = '';
            }
        } else if (prevSlot && prevSlot !== nextSlot) {
            prevSlot.classList.remove('active', 'leaving');
            prevSlot.style.opacity = '';
            prevSlot.style.transform = '';
            M.Gestures.killScene(prevSlot);
        }

        state.sceneIndex = i;
        nextSlot.classList.add('active');
        nextSlot.classList.remove('leaving');

        const scene = plan.scenes[i];
        if (!instantMode) {
            const inName = (scene.transition && scene.transition.in) || 'cut';
            M.Transitions.apply(inName, nextSlot, 'in');
            M.Gestures.killScene(nextSlot);
            M.Gestures.playScene(nextSlot.querySelector('svg'), scene);
        }

        /* Liste + barre de scène */
        document.querySelectorAll('.mo-scene-item').forEach(el => {
            el.classList.toggle('active', Number(el.getAttribute('data-scene-index')) === i);
        });
        const label = document.getElementById('mo-stage-label');
        if (label) label.textContent = 'Scène ' + (i + 1) + ' · ' + scene.title;
        const dims = document.getElementById('mo-stage-dims');
        if (dims) {
            const size = M.SVGEngine.frame(plan);
            dims.textContent = size.w + '×' + size.h + ' · ' + scene.background.decor +
                ' · ' + scene.layers.length + ' couche' + (scene.layers.length > 1 ? 's' : '');
        }
    }

    function renderPlanCard(plan) {
        const card = document.getElementById('mo-plan-card');
        card.classList.remove('mo-card-hidden');
        document.getElementById('mo-plan-title').textContent = plan.name;
        document.getElementById('mo-plan-logline').textContent = plan.scenario.logline || '';

        const chars = document.getElementById('mo-chars');
        chars.innerHTML = '';
        plan.characters.forEach(c => {
            const chip = document.createElement('span');
            chip.className = 'mo-char-chip';
            const dot = document.createElement('span');
            dot.className = 'mo-char-dot';
            dot.style.background = c.palette.primary;
            chip.appendChild(dot);
            chip.appendChild(document.createTextNode(c.name + ' (' + c.voice.gender + ')'));
            chip.title = c.description;
            chars.appendChild(chip);
        });
        if (!plan.characters.length) {
            chars.innerHTML = '<span class="mo-empty">Aucun personnage (ajoute-les ensuite).</span>';
        }

        document.getElementById('mo-plan-meta').textContent =
            'Format ' + plan.direction.format + ' · ' + plan.direction.fps + ' i/s · ' +
            'narration ' + (plan.direction.narration === 'narrator' ? 'voix off' : 'dialogues') +
            ' · durée éditoriale ' + Math.round(M.Schema.totalDuration(plan)) + ' s';
    }

    function renderSceneList(plan) {
        M.ScenesPanel.render({
            plan: plan,
            sceneIndex: state.sceneIndex,
            onSelect: selectScene
        });
    }

    function renderScene(index, opts) {
        if (!state.plan || state.film) return;
        try {
            if (!state.slots.length) state.slots = buildSlots(state.plan);
            showSlot(index, opts);
        } catch (e) {
            setError(e);
        }
    }

    /* ── Transport & timeline (Sprint 3) ────────────────────────────────── */
    function syncTransport() {
        const tl = activeTl();
        const seek = document.getElementById('mo-seek');
        const time = document.getElementById('mo-time');
        if (!tl) return;
        if (seek) {
            seek.max = String(tl.duration);
            if (!state.scrubbing) seek.value = String(tl.time);
        }
        if (time) {
            time.textContent = M.Timeline.formatTime(tl.time) + ' / ' +
                M.Timeline.formatTime(tl.duration);
        }
        const icon = document.getElementById('mo-play-icon');
        if (icon) icon.textContent = tl.playing ? 'pause' : 'play_circle';
    }

    function wireTimeline(tl) {
        /* Voix off de l'aperçu + sous-titres synchronisés (Sprint 8) :
           rebind à chaque nouvelle horloge (plan ou reconstruction). */
        if (M.PreviewAudio) {
            M.PreviewAudio.bind({
                tl: tl,
                getPlan: () => state.plan,
                isBusy: () => !!(M.Exporter && M.Exporter.isRunning())
            });
        }
        tl.on('tick', () => {
            syncTransport();
            const idx = tl.sceneAt(tl.time);
            if (idx >= 0 && idx !== state.sceneIndex) showSlot(idx);
            M.TimelineView.update(ctx());
        });
        tl.on('state', () => syncTransport());
        tl.on('end', () => syncTransport());
    }

    function wireTransport() {
        const play = document.getElementById('mo-play');
        const stop = document.getElementById('mo-stop');
        const seek = document.getElementById('mo-seek');
        const loop = document.getElementById('mo-loop');
        /* Pendant un export, l'horloge appartient à l'exporteur. */
        const busy = () => !!(M.Exporter && M.Exporter.isRunning());
        if (play) play.addEventListener('click', () => {
            const tl = activeTl();
            if (!tl || busy()) return;
            /* Un second clic pendant le rebours l'annule (pause d'intention). */
            if (state.countdownTimer) { cancelCountdown(); return; }
            const cd = document.getElementById('mo-countdown-toggle');
            if (cd && cd.checked && !tl.playing) {
                startCountdown(() => {
                    const t = activeTl();
                    if (t) { t.play(); syncTransport(); }
                });
                return;
            }
            tl.toggle();
            syncTransport();
        });
        if (stop) stop.addEventListener('click', () => {
            const tl = activeTl();
            if (!tl || busy()) return;
            cancelCountdown();
            tl.stop();
            showSlot(0, { force: true });
            syncTransport();
        });
        if (seek) {
            seek.addEventListener('input', () => {
                const tl = activeTl();
                if (!tl || busy()) return;
                cancelCountdown();
                state.scrubbing = true;
                tl.seek(Number(seek.value));
                syncTransport();
            });
            seek.addEventListener('change', () => {
                state.scrubbing = false;
                syncTransport();
            });
        }
        if (loop) loop.addEventListener('change', () => {
            const tl = activeTl();
            if (tl) tl.loop = loop.checked;
        });
    }

    /* ── Voix & sous-titres (Sprint 5) ───────────────────────────────────── */
    function trackLabel(track) {
        if (!track) return '?';
        if (track.kind === 'narration') return 'Narration';
        const char = (state.plan.characters || [])
            .filter(c => c && c.id === track.characterId)[0];
        const n = (Number(track.dialogueIndex) || 0) + 1;
        return 'Réplique ' + n + (char ? ' — ' + char.name : '');
    }

    function fmtTime(s) {
        return (Math.round(Number(s) * 10) / 10) + ' s';
    }

    /* Rend la carte Voix & sous-titres pour la scène active. */
    function renderVoice() {
        const statusEl = document.getElementById('mo-voice-status');
        const listEl = document.getElementById('mo-track-list');
        const cueEl = document.getElementById('mo-cue-list');
        if (!statusEl || !listEl || !cueEl) return;
        const plan = state.plan;
        const styleSel = document.getElementById('mo-sub-style');
        const enabledChk = document.getElementById('mo-sub-enabled');
        if (!plan) {
            statusEl.textContent = 'Aucun plan chargé.';
            listEl.innerHTML = '';
            cueEl.innerHTML = '<div class="mo-empty">Charge un plan pour générer la voix.</div>';
            return;
        }
        const scene = plan.scenes[state.sceneIndex];
        if (!scene) return;
        const info = M.VoiceService.available();
        const tracks = (plan.audio.tracks || []).filter(t => t && t.sceneId === scene.id);
        const ready = tracks.filter(t => t.status === 'ready').length;
        const errors = tracks.filter(t => t.status === 'error').length;
        /* v3.34 : honnêteté du statut — si les pistes de cette scène sont en
           voix navigateur (repli Piper), on l'écrit NOIR SUR BLANC avec la
           cause, au lieu d'afficher « Piper TTS » à tort. */
        const browserTracks = tracks.filter(t => t.tts === 'browser');
        let providerLine;
        if (browserTracks.length) {
            const why = browserTracks.map(t => t.ttsFallback).filter(Boolean)[0] || '';
            providerLine = 'Voix navigateur (repli' +
                (why ? ' : ' + sanitizeErrorText(why).slice(0, 90) : ' Piper indisponible') + ')';
        } else {
            providerLine = info.label || info.provider;
        }
        statusEl.textContent = 'Fournisseur : ' + providerLine +
            (info.ok || browserTracks.length ? '' : ' — ' + (info.message || 'indisponible')) +
            ' · scène : ' + ready + ' piste(s) prête(s)' +
            (errors ? ' · ' + errors + ' en erreur' : '');
        statusEl.classList.toggle('mo-warn', (!info.ok && !browserTracks.length) || errors > 0);

        listEl.innerHTML = '';
        if (!tracks.length) {
            listEl.innerHTML = '<div class="mo-empty">Aucune piste sur cette scène.</div>';
        }
        tracks.forEach(t => {
            const row = document.createElement('div');
            row.className = 'mo-track-row mo-status-' + t.status;
            const name = document.createElement('span');
            name.className = 'mo-track-name';
            /* Badge honnête : la piste est en voix navigateur (pas Piper). */
            name.textContent = trackLabel(t) +
                (t.tts === 'browser' ? ' · voix navigateur' : '');
            const dur = document.createElement('span');
            dur.className = 'mo-track-dur';
            dur.textContent = t.status === 'ready' ? fmtTime(t.duration) :
                (t.status === 'error' ? 'erreur' : '…');
            if (t.status === 'error' && t.error) dur.title = sanitizeErrorText(t.error);
            row.appendChild(name);
            row.appendChild(dur);
            const acts = document.createElement('span');
            acts.className = 'mo-track-acts';
            const listen = document.createElement('button');
            listen.type = 'button';
            listen.className = 'mo-tbtn';
            listen.title = 'Écouter';
            listen.setAttribute('data-voice-action', 'play');
            listen.setAttribute('data-track-id', t.id);
            listen.innerHTML = '<span class="ms">volume_up</span>';
            const regen = document.createElement('button');
            regen.type = 'button';
            regen.className = 'mo-tbtn';
            regen.title = 'Régénérer ce segment';
            regen.setAttribute('data-voice-action', 'regen');
            regen.setAttribute('data-track-id', t.id);
            regen.innerHTML = '<span class="ms">refresh</span>';
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'mo-tbtn';
            del.title = 'Supprimer la piste';
            del.setAttribute('data-voice-action', 'delete');
            del.setAttribute('data-track-id', t.id);
            del.innerHTML = '<span class="ms">delete</span>';
            acts.appendChild(listen);
            acts.appendChild(regen);
            acts.appendChild(del);
            row.appendChild(acts);
            listEl.appendChild(row);
        });

        if (styleSel) styleSel.value = M.Subtitles.styleOf(plan);
        if (enabledChk) enabledChk.checked = !!plan.subtitles.enabled;

        const cues = Array.isArray(scene.subtitleCues) ? scene.subtitleCues : [];
        cueEl.innerHTML = '';
        if (!cues.length) {
            cueEl.innerHTML = '<div class="mo-empty">Aucun sous-titre sur cette scène ' +
                '(génère la voix pour les synchroniser).</div>';
            return;
        }
        cues.forEach(c => {
            const row = document.createElement('div');
            row.className = 'mo-cue-row' + (c.manual ? ' mo-cue-manual' : '');
            const time = document.createElement('span');
            time.className = 'mo-cue-time';
            time.textContent = fmtTime(c.start) + ' → ' + fmtTime(c.end);
            time.title = c.manual ? 'Sous-titre édité à la main (conservé)' : 'Dérivé de l’audio mesuré';
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'mo-cue-text';
            input.value = c.text;
            input.setAttribute('data-cue-id', c.id);
            input.addEventListener('change', () => {
                mutate('sous-titre édité', p => {
                    M.Subtitles.updateText(p, state.sceneIndex, c.id, input.value);
                });
            });
            row.appendChild(time);
            row.appendChild(input);
            if (c.manual) {
                const badge = document.createElement('span');
                badge.className = 'mo-cue-badge';
                badge.textContent = 'mani';
                badge.title = 'Édité à la main : conservé lors des recalculs';
                row.appendChild(badge);
            }
            cueEl.appendChild(row);
        });
    }

    /* Génération asynchrone : enregistre l'historique puis rafraîchit. */
    async function withVoiceHistory(fn) {
        try {
            const res = await fn();
            if (state.history && state.plan) state.history.record(state.plan);
            refreshAll();
            return res;
        } catch (e) {
            setError(e);
            refreshAll();
            return null;
        }
    }

    function reportVoiceResults(results) {
        (results || []).forEach(t => {
            if (!t) return;
            if (t.status === 'ready') {
                if (t.tts === 'browser') {
                    log('Voix prête : ' + trackLabel(t) +
                        ' (voix du navigateur, durée estimée).', 'ok');
                } else {
                    log('Voix prête : ' + trackLabel(t) + ' (' + fmtTime(t.duration) + ' mesurées).', 'ok');
                }
            } else if (t.status === 'error') {
                log('Voix en erreur — ' + trackLabel(t) + ' : ' + (t.error || 'erreur inconnue'), 'error');
            }
        });
    }

    /* Voix de la scène active : narration (si texte) + toutes les répliques. */
    async function generateVoiceScene() {
        const plan = state.plan;
        if (!plan) return null;
        const btn = document.getElementById('mo-voice-scene');
        if (btn) btn.disabled = true;
        log('Génération vocale de la scène ' + (state.sceneIndex + 1) + '…');
        const results = await withVoiceHistory(async () => {
            const i = state.sceneIndex;
            const scene = plan.scenes[i];
            const out = [];
            if (String(scene.narration || '').trim()) {
                out.push(await M.Narrator.generateScene(plan, i));
            }
            const reps = await M.Dialogue.generateScene(plan, i);
            return out.concat(reps);
        });
        if (btn) btn.disabled = false;
        reportVoiceResults(results);
        return results;
    }

    /* Voix de toutes les scènes (une erreur n'arrête pas la suite). */
    async function generateVoiceAll() {
        const plan = state.plan;
        if (!plan) return null;
        const btn = document.getElementById('mo-voice-all');
        if (btn) btn.disabled = true;
        log('Génération vocale de toutes les scènes…');
        const results = await withVoiceHistory(async () => {
            const out = [];
            for (let i = 0; i < plan.scenes.length; i++) {
                const scene = plan.scenes[i];
                if (String(scene.narration || '').trim()) {
                    out.push(await M.Narrator.generateScene(plan, i));
                }
                const reps = await M.Dialogue.generateScene(plan, i);
                out.push.apply(out, reps);
            }
            return out;
        });
        if (btn) btn.disabled = false;
        reportVoiceResults(results);
        return results;
    }

    /* Actions de la liste des pistes (délégation) : écouter / régénérer /
       supprimer. */
    async function handleVoiceAction(e) {
        const btn = e.target && e.target.closest ?
            e.target.closest('button[data-voice-action]') : null;
        if (!btn || !state.plan) return;
        const action = btn.getAttribute('data-voice-action');
        const trackId = btn.getAttribute('data-track-id');
        const plan = state.plan;
        const track = (plan.audio.tracks || []).filter(t => t && t.id === trackId)[0];
        if (!track) return;
        if (action === 'play') {
            const blob = track.blobKey ? M.AudioCache.get(track.blobKey) : null;
            if (!blob) {
                if (track.tts === 'browser') {
                    /* Repli voix navigateur : synthèse live, pas de fichier. */
                    const text = M.VoiceService.trackText(plan, track);
                    const ok = M.VoiceService.speak(text);
                    if (!ok) log('Voix du navigateur indisponible dans ce navigateur.', 'error');
                    return;
                }
                log('Audio non disponible pour « ' + trackLabel(track) +
                    ' » : réouvre le projet ou régénère la piste.', 'error');
                return;
            }
            const ok = M.VoiceService.play(blob);
            if (!ok) log('Écoute indisponible dans ce navigateur.', 'error');
            return;
        }
        if (action === 'regen') {
            const si = plan.scenes.findIndex(s => s && s.id === track.sceneId);
            if (si < 0) return;
            btn.disabled = true;
            log('Régénération : ' + trackLabel(track) + '…');
            const res = await withVoiceHistory(async () => {
                if (track.kind === 'narration') return [await M.Narrator.generateScene(plan, si)];
                return [await M.Dialogue.generateReplica(plan, si, Number(track.dialogueIndex))];
            });
            btn.disabled = false;
            reportVoiceResults(res);
            return;
        }
        if (action === 'delete') {
            mutate('suppression de piste', p => {
                M.AudioMixer.removeTrack(p, trackId);
            });
            log('Piste supprimée : ' + trackLabel(track), 'ok');
        }
    }

    function wireVoice() {
        const sceneBtn = document.getElementById('mo-voice-scene');
        const allBtn = document.getElementById('mo-voice-all');
        const list = document.getElementById('mo-track-list');
        const style = document.getElementById('mo-sub-style');
        const enabled = document.getElementById('mo-sub-enabled');
        if (sceneBtn) sceneBtn.addEventListener('click', generateVoiceScene);
        if (allBtn) allBtn.addEventListener('click', generateVoiceAll);
        if (list) list.addEventListener('click', handleVoiceAction);
        if (style) style.addEventListener('change', () => {
            mutate('style de sous-titres', p => {
                p.subtitles.style = style.value === 'classic' ? 'classic' : 'social';
                M.Subtitles.rebuildAll(p);
            });
        });
        if (enabled) enabled.addEventListener('change', () => {
            mutate('affichage des sous-titres', p => {
                p.subtitles.enabled = enabled.checked;
            });
        });
    }

    /* Atelier de création (Sprint 7) : sélecteur de voix Piper — options
       alimentées par la source unique VoiceService, choix porté sur le plan. */
    function wireCreation() {
        const vp = document.getElementById('mo-voice-pick');
        if (!vp) return;
        if (vp.options.length <= 1) {
            const info = M.VoiceService.available();
            (info.voices || []).forEach(v => {
                const o = document.createElement('option');
                o.value = v.voiceId;
                o.textContent = v.label;
                vp.appendChild(o);
            });
        }
        vp.addEventListener('change', () => {
            if (!state.plan) return;
            mutate('voix choisie', p => {
                p.audio.voiceDefault = vp.value || 'auto';
            });
        });
    }

    /* ── Rendu (Sprint 7b) : stepper, théâtre, compte à rebours ──────────── */
    function renderStepper() {
        const el = document.getElementById('mo-stepper');
        if (!el) return;
        const ideaEl = document.getElementById('mo-idea');
        const done = {
            idee: !!(ideaEl && String(ideaEl.value || '').trim()),
            plan: !!state.plan,
            voix: !!state.plan && ((state.plan.audio && state.plan.audio.tracks) || [])
                .some(t => t && t.status === 'ready'),
            export: !!state.exportDone
        };
        let activeTaken = false;
        ['idee', 'plan', 'voix', 'export'].forEach(k => {
            const step = el.querySelector('[data-step="' + k + '"]');
            if (!step) return;
            step.classList.toggle('is-done', done[k]);
            const active = !done[k] && !activeTaken;
            if (active) activeTaken = true;
            step.classList.toggle('is-active', active);
        });
    }

    function cancelCountdown() {
        if (state.countdownTimer) {
            clearInterval(state.countdownTimer);
            state.countdownTimer = null;
        }
        const ov = document.getElementById('mo-countdown-overlay');
        if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    }

    function startCountdown(onDone) {
        const stage = document.getElementById('mo-stage');
        if (!stage) { onDone(); return; }
        let n = 3;
        const ov = document.createElement('div');
        ov.className = 'mo-countdown';
        ov.id = 'mo-countdown-overlay';
        ov.setAttribute('role', 'status');
        ov.textContent = String(n);
        stage.appendChild(ov);
        state.countdownTimer = setInterval(() => {
            n -= 1;
            if (n <= 0) {
                cancelCountdown();
                onDone();
                return;
            }
            ov.textContent = String(n);
            /* Relance l'animation CSS du chiffre. */
            ov.style.animation = 'none';
            void ov.offsetWidth;
            ov.style.animation = '';
        }, 1000);
    }

    function wireTheater() {
        const btn = document.getElementById('mo-theater');
        if (!btn) return;
        btn.addEventListener('click', () => {
            const stage = document.getElementById('mo-stage');
            if (!stage) return;
            if (typeof stage.requestFullscreen !== 'function') {
                log('Plein écran indisponible ici (navigateur sans API plein écran).', 'error');
                return;
            }
            if (document.fullscreenElement) {
                const ex = document.exitFullscreen();
                if (ex && typeof ex.catch === 'function') ex.catch(() => {});
                return;
            }
            const p = stage.requestFullscreen();
            if (p && typeof p.catch === 'function') {
                p.catch(() => log('Passage en plein écran refusé.', 'error'));
            }
        });
        document.addEventListener('fullscreenchange', () => {
            const icon = btn.querySelector('.ms');
            if (icon) {
                icon.textContent = document.fullscreenElement ?
                    'fullscreen_exit' : 'fullscreen';
            }
        });
    }

    /* ── Actions ────────────────────────────────────────────────────────── */
    /* Voix choisie dans l'atelier : portée sur tout plan créé ici. */
    function applyVoicePick(plan) {
        const vp = document.getElementById('mo-voice-pick');
        if (plan && plan.audio && vp) plan.audio.voiceDefault = vp.value || 'auto';
        return plan;
    }

    /* ── Générer la vidéo (moteur v3.32) ──────────────────────────────────
       Étapes : plan de film IA (passerelle) → préparation des médias
       (icônes, images Agnes, voix) → construction DOM 1080×1920 → animation
       GSAP → lecture automatique. L'export fichier reste MediaRecorder. */
    /* ── État de chargement vidéo (v3.33) ─────────────────────────────────── */
    function setLoading(on, text) {
        const stage = document.getElementById('mo-stage');
        const ov = document.getElementById('mo-loading-overlay');
        const tx = document.getElementById('mo-loading-text');
        if (stage) stage.classList.toggle('mo-loading', !!on);
        if (ov) { if (on) ov.removeAttribute('hidden'); else ov.setAttribute('hidden', ''); }
        if (tx && on && text) tx.textContent = text;
    }

    async function generateVideo() {
        const btn = document.getElementById('mo-generate-video');
        const ideaEl = document.getElementById('mo-idea');
        const subject = String((ideaEl && ideaEl.value) || '').trim() ||
            (state.plan
                ? (state.plan.name +
                    (state.plan.scenario && state.plan.scenario.logline
                        ? ' — ' + state.plan.scenario.logline : ''))
                : '');
        if (!subject) {
            log('Écris une idée (ou charge un plan) pour générer la vidéo.', 'error');
            return false;
        }
        if (!M.FilmPlan || !M.FilmAssets || !M.FilmPlayer) {
            log('Moteur de vidéo indisponible : recharge la page.', 'error');
            return false;
        }
        if (btn) btn.disabled = true;
        const done = (msg, kind) => {
            if (btn) btn.disabled = false;
            setLoading(false);
            if (msg) log(msg, kind);
        };
        try {
            cancelCountdown();
            destroyFilm(true);
            /* Storyboard masqué + overlay : jamais l'image « bizarre »
               pendant le réseau (génération + médias = plusieurs secondes). */
            setLoading(true, 'Plan vidéo (IA)…');
            const scenesSel = document.getElementById('mo-scenes');
            const scenesTarget = Number(scenesSel && scenesSel.value) || 0;
            log('Plan vidéo (IA)…');
            const film = await M.FilmPlan.generate(subject, { scenes: scenesTarget });
            setLoading(true, 'Préparation des médias (images, voix, icônes)…');
            log('Préparation des médias (images, voix, icônes)…');
            await M.FilmAssets.prepare(film, { log: log });
            setLoading(true, 'Construction du film…');
            log('Construction du film…');
            /* Bibliothèque locale : réexport possible sans reconsommer de quota. */
            try {
                if (M.FilmLibrary && typeof M.FilmLibrary.save === 'function') {
                    M.FilmLibrary.save(film);
                    refreshFilmsSelect();
                }
            } catch (e) { /* best-effort : la lecture reste possible */ }
            const player = M.FilmPlayer.create(film, {});
            state.film = player;
            state.filmSceneIndex = -1;
            wireFilm(player);
            const close = document.getElementById('mo-film-close');
            if (close) close.hidden = false;
            const label = document.getElementById('mo-stage-label');
            if (label) label.textContent = 'Film · ' + (film.titre || '');
            const dims = document.getElementById('mo-stage-dims');
            if (dims) dims.textContent = '1080×1920 · ' + film.scenes.length + ' scène(s)';
            done('Vidéo prête : lecture automatique.', 'ok');
            track('motion_film_generated', {
                scenes: film.scenes.length,
                title: film.titre || ''
            });
            player.play();
            syncTransport();
            return true;
        } catch (e) {
            done(null);
            setError(e);
            return false;
        }
    }

    /* Câblage du lecteur film sur l'UI (transport + barre de scène). */
    function wireFilm(player) {
        const tl = player.tl;
        tl.on('tick', () => {
            syncTransport();
            const idx = tl.sceneAt(tl.time);
            if (idx >= 0 && idx !== state.filmSceneIndex) {
                state.filmSceneIndex = idx;
                const sc = player.film.scenes[idx];
                const label = document.getElementById('mo-stage-label');
                if (label && sc) {
                    label.textContent = 'Scène ' + (idx + 1) + ' · ' +
                        (sc.titre || sc.layout || '');
                }
            }
        });
        tl.on('state', () => syncTransport());
        tl.on('end', () => syncTransport());
    }

    function wireGenerateVideo() {
        const btn = document.getElementById('mo-generate-video');
        if (btn) btn.addEventListener('click', () => { generateVideo(); });
    }

    async function generate() {
        const idea = (document.getElementById('mo-idea') || {}).value || '';
        const btn = document.getElementById('mo-generate');
        btn.disabled = true;
        btn.innerHTML = '<span class="ms">progress_activity</span> Génération du plan…';
        /* v3.34 : le storyboard de l'ancien plan reste visible pendant
           l'appel réseau — on masque (overlay + .mo-loading) comme pour la
           vidéo, pour ne jamais montrer un SVG à moitié périmé. */
        setLoading(true, 'Plan (IA)…');
        log('Appel du Directeur IA (passerelle, quota chat)…');
        try {
            const plan = await M.Director.generate(idea, directionFromForm());
            setPlan(applyVoicePick(plan), 'généré par l\'IA');
        } catch (e) {
            setError(e);
        } finally {
            setLoading(false);
            btn.disabled = false;
            btn.innerHTML = '<span class="ms">auto_awesome</span> Générer le plan (IA)';
        }
    }

    /* ── Interface repliable (Sprint 8) ────────────────────────────────────
       Cartes : bouton de repli dans chaque titre (sauf Plan de production,
       affiché conditionnellement via mo-card-hidden), état persisté par
       carte ; secondaires repliés par défaut (Propriétés, Journal,
       Personnages), Propriétés auto-ouverte au clic sur une couche.
       Topbar : Enregistrer / projets / Exporter / Importer regroupés
       derrière une bascule persistée, « Exporter la vidéo » toujours
       visible. */
    const FOLD_STORE = 'lsv-motion-folds';
    const TOPBAR_STORE = 'lsv-motion-topbar';
    const FOLD_DEFAULT = ['mo-props-card', 'mo-log-card'];

    function storeGet(key) {
        try { return window.localStorage.getItem(key); } catch (e) { return null; }
    }
    function storeSet(key, value) {
        try { window.localStorage.setItem(key, value); } catch (e) { /* quota */ }
    }
    function loadFolds() {
        try {
            const raw = JSON.parse(storeGet(FOLD_STORE) || '{}');
            return (raw && typeof raw === 'object') ? raw : {};
        } catch (e) { return {}; }
    }

    function applyFold(card, folded) {
        if (!card) return;
        card.classList.toggle('mo-card-collapsed', !!folded);
        const btn = card.querySelector('.mo-card-fold');
        if (btn) {
            btn.setAttribute('aria-expanded', folded ? 'false' : 'true');
            btn.title = folded ? 'Déplier la carte' : 'Replier la carte';
        }
    }
    function persistFold(card, folded) {
        if (!card || !card.id) return;
        const folds = loadFolds();
        folds[card.id] = !!folded;
        storeSet(FOLD_STORE, JSON.stringify(folds));
    }

    function wireCards() {
        const folds = loadFolds();
        document.querySelectorAll('.mo-card').forEach(card => {
            if (card.id === 'mo-plan-card') return;
            const title = card.querySelector('.mo-card-title');
            if (!title || title.querySelector('.mo-card-fold')) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mo-tbtn mo-card-fold';
            btn.setAttribute('aria-expanded', 'true');
            btn.innerHTML = '<span class="ms">unfold_more</span>';
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const next = !card.classList.contains('mo-card-collapsed');
                applyFold(card, next);
                persistFold(card, next);
            });
            const right = title.querySelector('.mo-card-title-right');
            (right || title).appendChild(btn);
            /* État initial : choix enregistré > défaut (secondaires repliés). */
            const folded = (card.id && folds[card.id] != null)
                ? !!folds[card.id]
                : FOLD_DEFAULT.indexOf(card.id) >= 0;
            applyFold(card, folded);
        });
    }

    function applyTopbar(open) {
        const extra = document.getElementById('mo-topbar-extra');
        const toggle = document.getElementById('mo-topbar-toggle');
        if (!extra || !toggle) return;
        if (open) extra.removeAttribute('hidden');
        else extra.setAttribute('hidden', '');
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        toggle.title = open ? 'Masquer les actions' : 'Afficher les actions';
        const icon = toggle.querySelector('.ms');
        if (icon) icon.textContent = open ? 'unfold_less' : 'unfold_more';
    }

    function wireTopbarExtra() {
        const toggle = document.getElementById('mo-topbar-toggle');
        if (!toggle) return;
        applyTopbar(storeGet(TOPBAR_STORE) === '1'); /* défaut : fermé */
        toggle.addEventListener('click', () => {
            const extra = document.getElementById('mo-topbar-extra');
            const open = !!extra && extra.hasAttribute('hidden');
            applyTopbar(open);
            storeSet(TOPBAR_STORE, open ? '1' : '0');
        });
        /* Menu en surimpression : un clic à l'extérieur le referme. */
        document.addEventListener('click', e => {
            const extra = document.getElementById('mo-topbar-extra');
            if (!extra || extra.hasAttribute('hidden')) return;
            const tgt = e && e.target;
            if (!tgt) return;
            if (extra.contains(tgt) || toggle.contains(tgt)) return;
            applyTopbar(false);
            storeSet(TOPBAR_STORE, '0');
        });
    }

    function init() {
        const gen = document.getElementById('mo-generate');
        if (gen) gen.addEventListener('click', generate);
        wireTransport();
        wireHistoryButtons();
        wireSceneTools();
        wireTopbar();
        wireCards();
        wireTopbarExtra();
        wireVoice();
        wireCreation();
        wireTheater();
        wireGenerateVideo();
        wireFilmClose();
        const ideaEl = document.getElementById('mo-idea');
        if (ideaEl) ideaEl.addEventListener('input', renderStepper);
        document.addEventListener('motion_export_done', () => {
            state.exportDone = true;
            renderStepper();
        });
        const stage = document.getElementById('mo-stage');
        if (stage) stage.addEventListener('click', selectLayerFromEvent);
        /* Aucun plan auto-chargé et aucune démonstration : le stage reste
           vide tant que l'utilisateur ne génère pas ou n'importe pas (v3.31). */
        syncUndoButtons();
        log('Moteur SVG prêt : ' + M.Components.keys().length + ' composants, ' +
            M.Decorators.keys().length + ' décors, ' +
            M.Schema.EXPRESSIONS.length + ' expressions, ' +
            (window.gsap ? 'GSAP ' + window.gsap.version : 'GSAP absent'));
    }

    M.App = {
        state, init, setPlan, renderScene, renderSceneList, buildSlots, showSlot,
        directionFromForm, log, setError, generate, syncTransport,
        mutate, undo, redo, ctx, selectScene, selectLayerFromEvent,
        saveProject, openProject, exportProject, refreshProjectsSelect, syncUndoButtons,
        renderVoice, trackLabel, generateVoiceScene, generateVoiceAll, videoExport, track,
        generateVideo, wireGenerateVideo, applyVoicePick,
        activeTl, destroyFilm, wireFilm,
        refreshFilmsSelect, openFilm, setLoading
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

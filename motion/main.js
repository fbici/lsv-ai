/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — amorçage (Sprint 3 : plan → scènes SVG → lecture)
   ───────────────────────────────────────────────────────────────────────────
   Charge un plan (IA via passerelle, ou démonstration hors ligne), le
   normalise/valide, construit les couches des scènes, les rend en emplacements
   empilés et pilote la lecture (timeline, transitions, gestes, transport).
   Modèle exposé : window.LSVMotion.App.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    /* ── Plan de démonstration (réel : même schéma que l'IA) ───────────── */
    const DEMO_RAW = {
        title: 'Kofi lance son entreprise',
        logline: 'Un jeune entrepreneur béninois transforme une idée en premier projet, malgré les doutes.',
        characters: [
            {
                name: 'Kofi',
                description: 'Jeune entrepreneur déterminé, 28 ans.',
                palette: { skin: '#8d5524', hair: '#141414', primary: '#0d9488', secondary: '#0f172a' },
                outfit: { type: 'casual', colors: { shirt: '#0d9488', pants: '#0f172a' } },
                voiceGender: 'male'
            },
            {
                name: 'Awa',
                description: 'Amie entrepreneure, conseille et encourage.',
                palette: { skin: '#c68642', hair: '#1f1235', primary: '#7c3aed', secondary: '#1e1b4b' },
                outfit: { type: 'casual', colors: { shirt: '#a78bfa', pants: '#1e1b4b' } },
                voiceGender: 'female'
            }
        ],
        scenes: [
            {
                title: "L'étincelle",
                durationHint: 6,
                background: { decor: 'city-day', params: {} },
                narration: 'Kofi arpente les rues de Cotonou, plein d idées en tête.',
                dialogue: [],
                direction: 'Kofi marche dans la ville au soleil levant.',
                elements: [
                    { kind: 'object', key: 'building-tall', x: 0.16, y: 0.4, scale: 0.7 },
                    { kind: 'object', key: 'building-shop', x: 0.8, y: 0.55, scale: 0.6 },
                    { kind: 'character', key: 'Kofi', x: 0.4, y: 0.86, scale: 1 },
                    { kind: 'object', key: 'phone', x: 0.62, y: 0.7, scale: 1 }
                ],
                animation: [{ element: 'Kofi', kind: 'enter', at: 0.3, effect: 'fade-up' }],
                sound: [{ kind: 'ambience', name: 'city', at: 0 }],
                transition: { in: 'fade', out: 'slide-left' }
            },
            {
                title: 'Le doute',
                durationHint: 6,
                background: { decor: 'market', params: {} },
                narration: '',
                dialogue: [
                    { character: 'Awa', text: 'Tu es sûr de toi ? Le marché est difficile.', expression: 'reflection', gesture: 'talk' },
                    { character: 'Kofi', text: "J'y crois. Je vais commencer petit.", expression: 'determination', gesture: 'point' }
                ],
                direction: 'Awa et Kofi se parlent devant les étals du marché.',
                elements: [
                    { kind: 'character', key: 'Awa', x: 0.3, y: 0.88, scale: 1 },
                    { kind: 'character', key: 'Kofi', x: 0.68, y: 0.88, scale: 1 },
                    { kind: 'object', key: 'box', x: 0.5, y: 0.72, scale: 0.8 }
                ],
                animation: [
                    { element: 'Awa', kind: 'gesture', at: 1, effect: 'talk' },
                    { element: 'Kofi', kind: 'gesture', at: 3, effect: 'talk' }
                ],
                sound: [{ kind: 'ambience', name: 'market', at: 0 }],
                transition: { in: 'slide-left', out: 'fade' }
            },
            {
                title: 'Le lancement',
                durationHint: 6,
                background: { decor: 'abstract', params: {} },
                narration: "Le premier client signe. L'aventure commence vraiment.",
                dialogue: [],
                direction: 'Symbole de réussite : argent et éclats de joie.',
                elements: [
                    { kind: 'object', key: 'money', x: 0.5, y: 0.5, scale: 1.4 },
                    { kind: 'shape', key: 'star', x: 0.26, y: 0.3, scale: 1 },
                    { kind: 'shape', key: 'star', x: 0.76, y: 0.34, scale: 0.8 },
                    { kind: 'character', key: 'Kofi', x: 0.5, y: 0.9, scale: 1.1 }
                ],
                animation: [
                    { element: 'money', kind: 'enter', at: 0.4, effect: 'bounce' },
                    { element: 'star', kind: 'enter', at: 0.8, effect: 'fade-up' }
                ],
                sound: [{ kind: 'sfx', name: 'success', at: 0.5 }],
                transition: { in: 'zoom', out: 'fade' }
            }
        ]
    };

    const state = {
        plan: null, sceneIndex: 0, tl: null, slots: [], scrubbing: false,
        selectedLayerId: null, history: null
    };

    /* ── Journal ────────────────────────────────────────────────────────── */
    function log(msg, kind) {
        const box = document.getElementById('mo-log');
        if (!box) return;
        const line = document.createElement('div');
        line.className = 'mo-log-line' + (kind ? ' ' + kind : '');
        line.textContent = msg;
        if (box.querySelector('.mo-empty')) box.innerHTML = '';
        box.prepend(line);
        while (box.children.length > 30) box.removeChild(box.lastChild);
    }

    function setError(err) {
        const msg = (err && err.message) ? err.message : String(err);
        log(msg, 'error');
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
        d.resolution = M.Schema.FORMATS[d.format];
        return d;
    }

    function setPlan(plan, sourceLabel) {
        const v = M.Schema.validatePlan(plan);
        if (!v.ok) {
            log('Plan refusé : ' + v.errors[0], 'error');
            return false;
        }
        M.SVGEngine.buildLayers(plan);
        if (state.tl) state.tl.destroy();
        state.plan = plan;
        state.sceneIndex = 0;
        state.selectedLayerId = null;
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
        syncUndoButtons();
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
       scène active et la sélection quand elles existent encore). */
    function refreshAll() {
        const plan = state.plan;
        if (!plan) return;
        if (state.sceneIndex >= plan.scenes.length) state.sceneIndex = plan.scenes.length - 1;
        state.slots = buildSlots(plan);
        /* Recrée la timeline sur la nouvelle durée (sans perdre la position). */
        const keep = state.tl ? state.tl.time : 0;
        if (state.tl) state.tl.destroy();
        state.tl = M.Timeline.create(plan);
        wireTimeline(state.tl);
        state.tl.seek(Math.min(keep, state.tl.duration));
        renderPlanCard(plan);
        renderSceneList(plan);
        showSlot(state.sceneIndex, { force: true, instant: true });
        renderPanels();
        syncTransport();
        syncUndoButtons();
    }

    function renderPanels() {
        M.PropertiesPanel.render(ctx());
        M.CharactersPanel.render(ctx());
        M.TimelineView.render(ctx());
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

    function wireTopbar() {
        const save = document.getElementById('mo-save');
        const sel = document.getElementById('mo-projects');
        const exp = document.getElementById('mo-export');
        const imp = document.getElementById('mo-import');
        if (save) save.addEventListener('click', saveProject);
        if (sel) sel.addEventListener('change', () => {
            if (sel.value) openProject(sel.value);
        });
        if (exp) exp.addEventListener('click', exportProject);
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
    }

    /* Rend TOUTES les scènes en emplacements empilés (une seule visible). */
    function buildSlots(plan) {
        const stage = document.getElementById('mo-stage');
        const empty = document.getElementById('mo-stage-empty');
        if (empty) empty.classList.add('hidden');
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
        return slots;
    }

    /* Affiche un emplacement de scène (transition à l'entrée, gestes). */
    function showSlot(index, opts) {
        const plan = state.plan;
        if (!plan || !state.slots.length) return;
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
        if (!state.plan) return;
        try {
            if (!state.slots.length) state.slots = buildSlots(state.plan);
            showSlot(index, opts);
        } catch (e) {
            setError(e);
        }
    }

    /* ── Transport & timeline (Sprint 3) ────────────────────────────────── */
    function syncTransport() {
        const tl = state.tl;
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
        if (play) play.addEventListener('click', () => {
            if (!state.tl) return;
            state.tl.toggle();
            syncTransport();
        });
        if (stop) stop.addEventListener('click', () => {
            if (!state.tl) return;
            state.tl.stop();
            showSlot(0, { force: true });
            syncTransport();
        });
        if (seek) {
            seek.addEventListener('input', () => {
                if (!state.tl) return;
                state.scrubbing = true;
                state.tl.seek(Number(seek.value));
                syncTransport();
            });
            seek.addEventListener('change', () => {
                state.scrubbing = false;
                syncTransport();
            });
        }
        if (loop) loop.addEventListener('change', () => {
            if (state.tl) state.tl.loop = loop.checked;
        });
    }

    /* ── Actions ────────────────────────────────────────────────────────── */
    function loadDemo() {
        try {
            const plan = M.Director.normalize(JSON.parse(JSON.stringify(DEMO_RAW)), directionFromForm());
            setPlan(plan, 'démonstration hors ligne');
        } catch (e) {
            setError(e);
        }
    }

    async function generate() {
        const idea = (document.getElementById('mo-idea') || {}).value || '';
        const btn = document.getElementById('mo-generate');
        btn.disabled = true;
        btn.innerHTML = '<span class="ms">progress_activity</span> Génération du plan…';
        log('Appel du Directeur IA (passerelle, quota chat)…');
        try {
            const plan = await M.Director.generate(idea, directionFromForm());
            setPlan(plan, 'généré par l\'IA');
        } catch (e) {
            setError(e);
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<span class="ms">auto_awesome</span> Générer le plan (IA)';
        }
    }

    function init() {
        const demo = document.getElementById('mo-demo');
        const gen = document.getElementById('mo-generate');
        if (demo) demo.addEventListener('click', loadDemo);
        if (gen) gen.addEventListener('click', generate);
        wireTransport();
        wireHistoryButtons();
        wireSceneTools();
        wireTopbar();
        M.CharactersPanel.wireAdd(() => ctx());
        const stage = document.getElementById('mo-stage');
        if (stage) stage.addEventListener('click', selectLayerFromEvent);
        /* Rendu immédiat du plan de démonstration : le moteur est visible
           dès l'ouverture (aucune attente réseau). */
        loadDemo();
        syncUndoButtons();
        log('Moteur SVG prêt : ' + M.Components.keys().length + ' composants, ' +
            M.Decorators.keys().length + ' décors, ' +
            M.Schema.EXPRESSIONS.length + ' expressions, ' +
            (window.gsap ? 'GSAP ' + window.gsap.version : 'GSAP absent'));
    }

    M.App = {
        state, DEMO_RAW, init, setPlan, renderScene, renderSceneList, buildSlots, showSlot,
        directionFromForm, log, setError, loadDemo, generate, syncTransport,
        mutate, undo, redo, ctx, selectScene, selectLayerFromEvent,
        saveProject, openProject, exportProject, refreshProjectsSelect, syncUndoButtons
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

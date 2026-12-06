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

    const state = { plan: null, sceneIndex: 0, tl: null, slots: [], scrubbing: false };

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
        state.slots = buildSlots(plan);
        state.tl = M.Timeline.create(plan);
        wireTimeline(state.tl);
        syncTransport();
        renderPlanCard(plan);
        renderSceneList(plan);
        renderScene(0, { instant: true });
        log('Plan « ' + plan.name + ' » chargé (' + plan.scenes.length +
            ' scènes, ' + plan.characters.length + ' personnages) — ' + sourceLabel, 'ok');
        return true;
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
        const list = document.getElementById('mo-scene-list');
        document.getElementById('mo-scene-count').textContent = String(plan.scenes.length);
        list.innerHTML = '';
        plan.scenes.forEach((s, i) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mo-scene-item' + (i === state.sceneIndex ? ' active' : '');
            btn.setAttribute('data-scene-index', String(i));

            const num = document.createElement('span');
            num.className = 'mo-scene-num';
            num.textContent = String(i + 1);

            const body = document.createElement('div');
            body.className = 'mo-scene-body';
            const name = document.createElement('div');
            name.className = 'mo-scene-name';
            name.textContent = s.title;
            const sub = document.createElement('div');
            sub.className = 'mo-scene-sub';
            const bits = [s.background.decor, Math.round(M.Schema.sceneDuration(s)) + ' s'];
            if (s.dialogue.length) bits.push(s.dialogue.length + ' réplique' + (s.dialogue.length > 1 ? 's' : ''));
            else if (s.narration) bits.push('narration');
            sub.textContent = bits.join(' · ');
            body.appendChild(name);
            body.appendChild(sub);

            btn.appendChild(num);
            btn.appendChild(body);
            btn.addEventListener('click', () => {
                const tl = state.tl;
                if (tl) {
                    const seg = tl.segments[i];
                    if (seg) tl.seek(seg.start);
                }
                showSlot(i, { force: true });
            });
            list.appendChild(btn);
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
        /* Rendu immédiat du plan de démonstration : le moteur est visible
           dès l'ouverture (aucune attente réseau). */
        loadDemo();
        log('Moteur SVG prêt : ' + M.Components.keys().length + ' composants, ' +
            M.Decorators.keys().length + ' décors, ' +
            M.Schema.EXPRESSIONS.length + ' expressions, ' +
            (window.gsap ? 'GSAP ' + window.gsap.version : 'GSAP absent'));
    }

    M.App = {
        state, DEMO_RAW, init, setPlan, renderScene, renderSceneList, buildSlots, showSlot,
        directionFromForm, log, setError, loadDemo, generate, syncTransport
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

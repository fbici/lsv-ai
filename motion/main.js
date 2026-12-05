/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — amorçage (Sprint 2 : plan → scènes SVG)
   ───────────────────────────────────────────────────────────────────────────
   Charge un plan (IA via passerelle, ou démonstration hors ligne), le
   normalise/valide, construit les couches des scènes et les rend dans la
   zone de prévisualisation. Les scènes sont indépendantes et modifiables
   (modèle exposé : window.LSVMotion.App).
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

    const state = { plan: null, sceneIndex: 0 };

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
        state.plan = plan;
        state.sceneIndex = 0;
        renderPlanCard(plan);
        renderSceneList(plan);
        renderScene(0);
        log('Plan « ' + plan.name + ' » chargé (' + plan.scenes.length +
            ' scènes, ' + plan.characters.length + ' personnages) — ' + sourceLabel, 'ok');
        return true;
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
                state.sceneIndex = i;
                renderSceneList(state.plan);
                renderScene(i);
            });
            list.appendChild(btn);
        });
    }

    function renderScene(index) {
        const stage = document.getElementById('mo-stage');
        const empty = document.getElementById('mo-stage-empty');
        if (!state.plan) return;
        try {
            const svg = M.SVGEngine.renderScene(state.plan, index);
            if (empty) empty.classList.add('hidden');
            stage.innerHTML = '';
            stage.appendChild(svg);
            const s = state.plan.scenes[index];
            document.getElementById('mo-stage-label').textContent =
                'Scène ' + (index + 1) + ' · ' + s.title;
            const size = M.SVGEngine.frame(state.plan);
            document.getElementById('mo-stage-dims').textContent =
                size.w + '×' + size.h + ' · ' + s.background.decor +
                ' · ' + s.layers.length + ' couche' + (s.layers.length > 1 ? 's' : '');
        } catch (e) {
            setError(e);
        }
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
        /* Rendu immédiat du plan de démonstration : le moteur est visible
           dès l'ouverture (aucune attente réseau). */
        loadDemo();
        log('Moteur SVG prêt : ' + M.Components.keys().length + ' composants, ' +
            M.Decorators.keys().length + ' décors, ' +
            M.Schema.EXPRESSIONS.length + ' expressions.');
    }

    M.App = {
        state, DEMO_RAW, init, setPlan, renderScene, renderSceneList,
        directionFromForm, log, setError, loadDemo, generate
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

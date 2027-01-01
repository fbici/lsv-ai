/* Tests LSV Motion Studio (Sprints 2-3) — schéma, Directeur IA, moteur SVG,
   personnages, décors, composants, timeline/transitions/gestes, intégration
   sidebar + page motion/. Convention : check(label, cond, extra) — aucun
   réseau, fixtures JSON. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const PROJECT = path.resolve(__dirname, '..');
const MOTION_DIR = path.join(PROJECT, 'motion');
const MOTION_HTML = path.join(MOTION_DIR, 'index.html');

/* ── Harness (patron studio.test.js) ─────────────────────────────────────── */
function prepare(html) {
    return html.replace(/<link[^>]*fonts\.(googleapis|gstatic)[^>]*>/g, '')
        .replace(/<link[^>]*Material\+Symbols[^>]*>/g, '')
        .replace(/<link rel="stylesheet"[^>]*>/g, '')
        .replace(/<link rel="icon"[^>]*>/g, '')
        .replace(/<link rel="apple-touch-icon"[^>]*>/g, '')
        .replace(/<link rel="preconnect"[^>]*>/g, '')
        .replace(/<script src="\.\.\/([^"]+)"[^>]*><\/script>/g, (m, rel) => {
            const p = path.join(PROJECT, rel);
            return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : '';
        })
        .replace(/<script src="\.\/([^"]+)"[^>]*><\/script>/g, (m, rel) => {
            const p = path.join(MOTION_DIR, rel);
            return fs.existsSync(p) ? '<script>' + fs.readFileSync(p, 'utf8') + '</script>' : '';
        });
}

async function load(html, url) {
    const vc = new VirtualConsole();
    const errors = [];
    vc.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) errors.push('jsdomError: ' + e.message); });
    vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
    vc.on('warn', () => {});
    const dom = new JSDOM(html, {
        url: url || 'https://lsv.test/motion/',
        runScripts: 'dangerously',
        pretendToBeVisual: true,
        virtualConsole: vc
    });
    await new Promise(r => { if (dom.window.document.readyState === 'complete') return r(); dom.window.addEventListener('load', r); setTimeout(r, 4000); });
    await new Promise(r => setTimeout(r, 250));
    return { dom, errors };
}

const results = [];
function check(label, cond, extra) {
    results.push({ label, ok: !!cond });
    console.log((cond ? '  OK   ' : '  FAIL ') + label + (extra !== undefined ? '  [' + extra + ']' : ''));
}

/* Plan de démonstration minimal pour les tests unitaires (hors page). */
function fixtureRaw() {
    return {
        title: 'Plan test',
        logline: 'Une ligne.',
        characters: [
            { name: 'Kofi', description: 'test', palette: { skin: '#8d5524', hair: '#111111', primary: '#0d9488', secondary: '#0f172a' }, outfit: { type: 'casual', colors: { shirt: '#0d9488', pants: '#0f172a' } }, voiceGender: 'male' },
            { name: 'Awa', description: 'test', palette: { skin: '#c68642', hair: '#222222', primary: '#7c3aed', secondary: '#1e1b4b' }, outfit: { type: 'casual', colors: { shirt: '#a78bfa', pants: '#1e1b4b' } }, voiceGender: 'female' }
        ],
        scenes: [
            {
                title: 'Scène 1', durationHint: 6,
                background: { decor: 'city-day', params: {} },
                narration: 'Bonjour le monde.',
                dialogue: [{ character: 'Kofi', text: 'Je commence.', expression: 'determination', gesture: 'point' }],
                direction: 'rue',
                elements: [
                    { kind: 'character', key: 'Kofi', x: 0.5, y: 0.8, scale: 1 },
                    { kind: 'object', key: 'phone', x: 0.7, y: 0.6, scale: 1 },
                    { kind: 'shape', key: 'star', x: 0.3, y: 0.3, scale: 1 }
                ],
                animation: [], sound: [],
                transition: { in: 'fade', out: 'fade' }
            },
            {
                title: 'Scène 2', durationHint: 5,
                background: { decor: 'abstract', params: {} },
                narration: 'Fin.',
                dialogue: [],
                direction: 'abstract',
                elements: [{ kind: 'object', key: 'money', x: 0.5, y: 0.5, scale: 1 }],
                animation: [], sound: [],
                transition: { in: 'zoom', out: 'fade' }
            }
        ]
    };
}

/* Plan complet 3 scènes / 2 personnages pour charger dans la PAGE (studio réel).
   Remplace l'ancien bouton démonstration supprimé en v3.31 : les mêmes
   contrats (narration sc0 & sc2, 2 répliques sc1) sont gardés. */
function pagePlanRaw() {
    return {
        title: 'Noah lance son studio',
        logline: 'Un jeune créateur transforme une idée en premier projet, malgré les doutes.',
        characters: [
            {
                name: 'Noah',
                description: 'Jeune créateur déterminé, 28 ans.',
                palette: { skin: '#8d5524', hair: '#141414', primary: '#0d9488', secondary: '#0f172a' },
                outfit: { type: 'casual', colors: { shirt: '#0d9488', pants: '#0f172a' } },
                voiceGender: 'male'
            },
            {
                name: 'Léa',
                description: 'Amie créatrice, conseille et encourage.',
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
                narration: 'Noah arpente les rues de la ville, plein d idées en tête.',
                dialogue: [],
                direction: 'Noah marche dans la ville au soleil levant.',
                elements: [
                    { kind: 'object', key: 'building-tall', x: 0.16, y: 0.4, scale: 0.7 },
                    { kind: 'object', key: 'building-shop', x: 0.8, y: 0.55, scale: 0.6 },
                    { kind: 'character', key: 'Noah', x: 0.4, y: 0.86, scale: 1 },
                    { kind: 'object', key: 'phone', x: 0.62, y: 0.7, scale: 1 }
                ],
                animation: [{ element: 'Noah', kind: 'enter', at: 0.3, effect: 'fade-up' }],
                sound: [{ kind: 'ambience', name: 'city', at: 0 }],
                transition: { in: 'fade', out: 'slide-left' }
            },
            {
                title: 'Le doute',
                durationHint: 6,
                background: { decor: 'market', params: {} },
                narration: '',
                dialogue: [
                    { character: 'Léa', text: 'Tu es sûr de toi ? Le marché est difficile.', expression: 'reflection', gesture: 'talk' },
                    { character: 'Noah', text: "J'y crois. Je vais commencer petit.", expression: 'determination', gesture: 'point' }
                ],
                direction: 'Léa et Noah se parlent devant les étals du marché.',
                elements: [
                    { kind: 'character', key: 'Léa', x: 0.3, y: 0.88, scale: 1 },
                    { kind: 'character', key: 'Noah', x: 0.68, y: 0.88, scale: 1 },
                    { kind: 'object', key: 'box', x: 0.5, y: 0.72, scale: 0.8 }
                ],
                animation: [
                    { element: 'Léa', kind: 'gesture', at: 1, effect: 'talk' },
                    { element: 'Noah', kind: 'gesture', at: 3, effect: 'talk' }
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
                    { kind: 'character', key: 'Noah', x: 0.5, y: 0.9, scale: 1.1 }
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
}

/* ── Suite ──────────────────────────────────────────────────────────────── */
(async () => {
    /* jsdom local pour appeler les modules comme le ferait le navigateur. */
    const src = fs.readFileSync(MOTION_HTML, 'utf8');
    const page = await load(prepare(src));
    const w = page.dom.window;
    const M = w.LSVMotion;

    /* Charge un plan de test dans le studio (remplace l'ancien bouton de
       démonstration supprimé en v3.31 : direction + voix du formulaire). */
    function loadPagePlan(dir) {
        const plan = M.Director.normalize(JSON.parse(JSON.stringify(pagePlanRaw())),
            dir || M.App.directionFromForm());
        return M.App.setPlan(M.App.applyVoicePick(plan), 'plan de test');
    }

    console.log('\n=== 1. INTÉGRATION LSV.ai ===');
    const appHtml = fs.readFileSync(path.join(PROJECT, 'index.html'), 'utf8');
    check('lien « Motion Studio » présent dans la sidebar', /href="\.\/motion\/"/.test(appHtml));
    check('le lien est une balise <a> (pas un onglet)', /<a[^>]*href="\.\/motion\/"/.test(appHtml));
    check('le lien porte la classe nav-ext', /class="nav-item nav-ext"[^>]*href="\.\/motion\/"/.test(appHtml));
    check('charge la config partagée', /<script src="\.\.\/shared\/config\.js">/.test(src));
    check('scripts motion dans l\'ordre déclaré',
        src.indexOf('./core/schema.js') < src.indexOf('./core/director.js') &&
        src.indexOf('./core/director.js') < src.indexOf('./svg/engine.js') &&
        src.indexOf('./svg/engine.js') < src.indexOf('./svg/components.js') &&
        src.indexOf('./svg/components.js') < src.indexOf('./svg/characters.js') &&
        src.indexOf('./svg/characters.js') < src.indexOf('./svg/decorators.js') &&
        src.indexOf('./svg/decorators.js') < src.indexOf('./main.js'));
    const motionFiles = [];
    (function walk(d) {
        fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else motionFiles.push(p);
        });
    })(MOTION_DIR);
    check('aucun secret dans motion/', !motionFiles.some(f =>
        /sk-[a-zA-Z0-9]{10,}|eyJhbGciOi|Bearer [a-zA-Z0-9]{10,}/.test(fs.readFileSync(f, 'utf8'))));
    check('zéro erreur au chargement de la page motion/', page.errors.length === 0,
        page.errors.join(' | '));

    console.log('\n=== 2. SCHÉMA ===');
    const Sch = M.Schema;
    check('constantes présentes', Sch.FORMATS['9:16'] && Sch.EXPRESSIONS.length === 7 &&
        Sch.DECORS.length === 8 && Sch.GESTURES.length === 8);
    check('limites conformes au contrat', Sch.LIMITS.SCENES_MAX === 40 &&
        Sch.LIMITS.SCENE_MIN === 2 && Sch.LIMITS.SCENE_MAX === 30 &&
        Sch.LIMITS.DIALOGUE_MAX === 500);

    const planOk = M.Director.normalize(fixtureRaw(), null);
    const v1 = Sch.validatePlan(planOk);
    check('plan valide après normalisation', v1.ok, v1.errors.join(' | '));
    check('direction résolution 9:16 par défaut', planOk.direction.resolution.w === 1080 &&
        planOk.direction.resolution.h === 1920);
    check('ids générés', /^mo_prj_/.test(planOk.id) && planOk.scenes.every(s => /^mo_scn_/.test(s.id)));

    const vNoScene = Sch.validatePlan(Object.assign({}, planOk, { scenes: [] }));
    check('plan sans scène refusé', !vNoScene.ok && vNoScene.errors.some(e => /aucune scène/.test(e)));

    const longScene = JSON.parse(JSON.stringify(planOk));
    longScene.scenes[0].duration = 99;
    const vDur = Sch.validatePlan(longScene);
    check('durée hors limites refusée', !vDur.ok && vDur.errors.some(e => /durée/.test(e)));

    const dup = JSON.parse(JSON.stringify(planOk));
    dup.scenes[1].id = dup.scenes[0].id;
    check('id de scène dupliqué refusé', !Sch.validatePlan(dup).ok);

    const badChar = JSON.parse(JSON.stringify(planOk));
    badChar.scenes[0].dialogue[0].characterId = 'mo_chr_999';
    check('réplique vers personnage inconnu refusée', !Sch.validatePlan(badChar).ok);

    const badDecor = JSON.parse(JSON.stringify(planOk));
    badDecor.scenes[0].background.decor = 'montagne-inconnue';
    check('décor inconnu refusé', !Sch.validatePlan(badDecor).ok);

    const badExpr = JSON.parse(JSON.stringify(planOk));
    badExpr.scenes[0].dialogue[0].expression = 'heureux';
    check('expression hors enum refusée', !Sch.validatePlan(badExpr).ok);

    const emptyText = JSON.parse(JSON.stringify(planOk));
    emptyText.scenes[0].layers = [{ id: 'l1', type: 'text', transform: {} }];
    check('couche texte sans contenu refusée', !Sch.validatePlan(emptyText).ok);

    check('totalDuration = somme des scènes',
        Math.abs(Sch.totalDuration(planOk) - 11) < 0.001, Sch.totalDuration(planOk));

    console.log('\n=== 3. DIRECTEUR IA (normalisation, sans réseau) ===');
    const Dir = M.Director;
    const fenced = '```json\n' + JSON.stringify(fixtureRaw()) + '\n```';
    const parsed = Dir.extractJson(fenced);
    check('extraction JSON depuis un bloc markdown', parsed && parsed.title === 'Plan test');
    check('extraction JSON accolade manquante',
        Dir.extractJson('{"title":"x","scenes":[{"title":"s"}]') != null);

    const norm = Dir.normalize(fixtureRaw(), { format: '16:9', narration: 'narrator' });
    check('direction appliquée (16:9 + voix off)',
        norm.direction.format === '16:9' && norm.direction.narration === 'narrator' &&
        norm.direction.resolution.w === 1920);

    const messy = {
        title: 'X'.repeat(300),
        characters: [
            { name: 'Kofi' },                       /* sans palette → replis */
            { name: 'Kofi' },                       /* doublon de nom → ids distincts */
            { name: '  ' },                          /* sans nom → écarté */
            null
        ],
        scenes: [
            {
                title: 'S', durationHint: 999,       /* tronqué à SCENE_MAX */
                background: { decor: 'plage-inconnue' }, /* → abstract */
                dialogue: [{ character: 'Inconnu', text: 'Y', expression: 'zorglub', gesture: 'danser' }],
                elements: [{ kind: 'object', key: 'phone' }]
            },
            null, { title: '' }
        ]
    };
    const norm2 = Dir.normalize(messy, null);
    check('titre tronqué à la limite', norm2.name.length === Sch.LIMITS.TITLE_MAX);
    check('personnages sans nom écartés, ids uniques', norm2.characters.length === 2 &&
        norm2.characters[0].id !== norm2.characters[1].id);
    check('personnages sans palette → couleurs de repli', /^#/.test(norm2.characters[0].palette.skin));
    check('décor inconnu → abstract', norm2.scenes[0].background.decor === 'abstract');
    check('durationHint tronqué à 30 s', norm2.scenes[0].duration === 30);
    check('réplique sans personnage → characterId null, expression ramenée',
        norm2.scenes[0].dialogue[0].characterId === null &&
        norm2.scenes[0].dialogue[0].expression === 'determination' &&
        norm2.scenes[0].dialogue[0].gesture === 'idle');
    check('scène vide écartée (1 scène sur 3)', norm2.scenes.length === 1);

    let threw = null;
    try { Dir.normalize({ title: 'vide' }, null); } catch (e) { threw = e; }
    check('plan sans scène → exception explicite', threw && /Aucune scène/.test(threw.message));

    let threw2 = null;
    try { Dir.normalize(null, null); } catch (e) { threw2 = e; }
    check('réponse nulle → exception « illisible »', threw2 && /illisible/.test(threw2.message));

    w.localStorage.removeItem('lsv4_account');
    const genNoSession = await Dir.generate('une idée suffisamment longue pour passer', null)
        .then(() => null).catch(e => e);
    check('generate sans compte → erreur « Connexion requise »',
        genNoSession && /Connexion requise/.test(genNoSession.message), genNoSession && genNoSession.message);

    let shortErr = null;
    w.localStorage.setItem('lsv4_account', JSON.stringify({ access_token: 'jwt-test' }));
    await Dir.generate('court', null).catch(e => { shortErr = e; });
    w.localStorage.removeItem('lsv4_account');
    check('generate idée trop courte → erreur avant tout appel',
        shortErr && /8 caractères/.test(shortErr.message), shortErr && shortErr.message);

    console.log('\n=== 4. DEPUIS UN SCÉNARIO EXISTANT ===');
    const scen = {
        title: 'Scénario test',
        logline: 'Un libraire.',
        scenes: [
            { title: 'Découverte', description: 'Le libraire ouvre le livre magique.', prompt: 'librairie, lumière' },
            { title: 'Suite', description: 'Il montre le livre à son ami.', prompt: 'ami, étonnement' }
        ]
    };
    const fromScen = Dir.fromScenario(scen, { format: '1:1' });
    const vFs = Sch.validatePlan(fromScen);
    check('fromScenario → plan valide', vFs.ok, vFs.errors.join(' | '));
    check('fromScenario : 2 scènes, format 1:1, décor abstract',
        fromScen.scenes.length === 2 && fromScen.direction.format === '1:1' &&
        fromScen.scenes[0].background.decor === 'abstract');
    check('fromScenario : narration = description de scène',
        fromScen.scenes[0].narration === 'Le libraire ouvre le livre magique.');
    let fsErr = null;
    try { Dir.fromScenario({ title: 'x', scenes: [] }, null); } catch (e) { fsErr = e; }
    check('fromScenario vide → exception', fsErr && /Scénario vide/.test(fsErr.message));

    console.log('\n=== 5. MOTEUR SVG ===');
    const Eng = M.SVGEngine;
    Eng.buildLayers(planOk);
    const svg1 = Eng.renderScene(planOk, 0);
    check('renderScene renvoie un SVG', svg1 && svg1.namespaceURI === Eng.NS);
    check('viewBox = résolution du projet', svg1.getAttribute('viewBox') === '0 0 1080 1920',
        svg1.getAttribute('viewBox'));
    check('aria-label = titre de scène', svg1.getAttribute('aria-label') === 'Scène 1');
    check('classe lsv-motion-scene', svg1.classList.contains('lsv-motion-scene'));
    check('décor de fond présent', !!svg1.querySelector('[data-decor]'));
    check('couches du plan présentes (3)', svg1.querySelectorAll('[data-layer]').length >= 3,
        svg1.querySelectorAll('[data-layer]').length);

    const ids = Array.from(svg1.querySelectorAll('[id]')).map(n => n.id);
    check('ids uniques dans le SVG', new Set(ids).size === ids.length, ids.length + ' ids');

    const kofiLayer = svg1.querySelector('[data-character]');
    check('personnage rendu avec data-character', !!kofiLayer &&
        kofiLayer.getAttribute('data-character') === planOk.characters[0].id);
    check('personnage : expression et pose exposées',
        kofiLayer && kofiLayer.getAttribute('data-expression') === 'determination' &&
        kofiLayer.getAttribute('data-pose') === 'point');

    const phone = svg1.querySelector('[data-comp="phone"]');
    check('objet phone rendu via composant', !!phone);

    const star = svg1.querySelector('[data-comp="star"]');
    check('forme star rendue', !!star);

    /* Couches : visibilité, zIndex, transform. */
    const withHidden = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(withHidden);
    withHidden.scenes[0].layers[0].visible = false;
    const svgH = Eng.renderScene(withHidden, 0);
    check('couche invisible → display:none',
        svgH.querySelector('[data-layer="' + withHidden.scenes[0].layers[0].id + '"]')
            .getAttribute('display') === 'none');

    const reordered = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(reordered);
    reordered.scenes[0].layers.forEach((l, i) => { l.zIndex = 100 - i * 10; });
    const svgZ = Eng.renderScene(reordered, 0);
    const layerEls = Array.from(svgZ.querySelectorAll('[data-layer]'))
        .filter(n => n.getAttribute('data-layer') !== 'background');
    const zVals = layerEls.map(n => {
        const id = n.getAttribute('data-layer');
        return reordered.scenes[0].layers.find(l => l.id === id).zIndex;
    });
    check('couches triées par zIndex croissant',
        zVals.every((v, i) => i === 0 || zVals[i - 1] <= v), zVals.join(','));

    const moved = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(moved);
    moved.scenes[0].layers[0].transform.x = 123;
    moved.scenes[0].layers[0].transform.y = 456;
    const svgT = Eng.renderScene(moved, 0);
    check('transform de couche appliquée (translate 123,456)',
        /translate\(123,456\)/.test(svgT.querySelector('[data-layer="' +
            moved.scenes[0].layers[0].id + '"]').getAttribute('transform')));

    const txt = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(txt);
    txt.scenes[0].layers.push({
        id: 'txt1', type: 'text', visible: true, zIndex: 99,
        transform: { x: 540, y: 300, scale: 1, rotation: 0, opacity: 1, anchor: 'center' },
        text: { content: 'Bonjour !', fontSize: 80, align: 'middle' },
        style: { fill: '#ffffff' }, size: { w: 600, h: 100 }
    });
    const svgTxt = Eng.renderScene(txt, 0);
    const textNode = svgTxt.querySelector('text');
    check('couche texte rendue avec son contenu',
        !!textNode && textNode.textContent === 'Bonjour !');

    const missing = JSON.parse(JSON.stringify(planOk));
    Eng.buildLayers(missing);
    missing.scenes[0].layers[0].refId = 'mo_chr_404';
    const svgMiss = Eng.renderScene(missing, 0);
    check('personnage absent → silhouette de repli visible',
        !!svgMiss.querySelector('[data-comp="generic"]'));

    check('buildLayers : dialogues → couches personnages',
        planOk.scenes[0].layers.some(l => l.type === 'character' && l.refId === 'mo_chr_1'));
    check('buildLayers idempotent (2e appel sans écrasement)',
        (() => {
            const before = planOk.scenes[0].layers.length;
            Eng.buildLayers(planOk);
            return planOk.scenes[0].layers.length === before;
        })());

    let sceneErr = null;
    try { Eng.renderScene(planOk, 42); } catch (e) { sceneErr = e; }
    check('scène inconnue → exception explicite', sceneErr && /introuvable/.test(sceneErr.message));

    console.log('\n=== 6. PERSONNAGES ===');
    const Ch = M.Characters;
    const kofi = planOk.characters[0];
    const gA = Ch.render(kofi, null);
    const gB = Ch.render(kofi, { expression: 'joy', pose: 'walk' });
    check('rendu stable : mêmes couleurs deux fois',
        gA.outerHTML === Ch.render(kofi, null).outerHTML);
    check('couleurs du modèle appliquées (peau, tenue)',
        gA.outerHTML.indexOf('#8d5524') >= 0 && gA.outerHTML.indexOf('#0d9488') >= 0);
    check('expression différente → visage différent',
        gA.getAttribute('data-expression') === 'determination' &&
        gB.getAttribute('data-expression') === 'joy' &&
        gA.querySelector('[data-face]').outerHTML !== gB.querySelector('[data-face]').outerHTML);
    check('pose walk appliquée (data-pose)', gB.getAttribute('data-pose') === 'walk');
    check('pose inconnue → ramenée à idle',
        Ch.render(kofi, { pose: 'danser' }).getAttribute('data-pose') === 'idle');
    check('pose inconnue ramenée à idle (membres identiques)',
        Ch.limbPose('danser').legL === Ch.limbPose('idle').legL);
    check('expressions enum toutes rendables',
        Sch.EXPRESSIONS.every(e => !!Ch.render(kofi, { expression: e }).querySelector('[data-face="' + e + '"]')));
    check('coiffure stable pour un même id (hash)',
        Ch.hairStyleFor('mo_chr_1') === Ch.hairStyleFor('mo_chr_1'));
    check('personnages différents → coiffures possibles différentes (fonction totale)',
        [0, 1, 2, 3].indexOf(Ch.hairStyleFor('mo_chr_2')) >= 0);
    const gAwa = Ch.render(planOk.characters[1], null);
    check('Awa : palette distincte de Kofi',
        gAwa.outerHTML.indexOf('#a78bfa') >= 0 && gAwa.outerHTML.indexOf('#c68642') >= 0 &&
        gAwa.outerHTML.indexOf('#8d5524') < 0);

    console.log('\n=== 7. DÉCORS ===');
    const Dec = M.Decorators;
    check('8 décors du contrat', Dec.keys().length === 8 &&
        Sch.DECORS.every(d => Dec.keys().indexOf(d) >= 0));
    Sch.DECORS.forEach(d => {
        const node = Dec.render(d, {}, 1080, 1920, 'uid-test');
        const kids = node.querySelectorAll('*').length;
        check('décor ' + d + ' non vide (' + kids + ' nœuds)', kids >= 6);
    });
    const d1 = Dec.render('city-day', {}, 1080, 1920, 'scene-a');
    const d2 = Dec.render('city-day', {}, 1080, 1920, 'scene-b');
    check('ids de dégradés préfixés par uid (pas de collision)',
        d1.querySelector('[id]').id !== d2.querySelector('[id]').id &&
        d1.querySelector('[id]').id.indexOf('scene-a') === 0);
    check('décor inconnu → repli abstract',
        Dec.render('plage', {}, 1080, 1920, 'u').getAttribute('data-decor') === 'abstract');

    console.log('\n=== 8. COMPOSANTS ===');
    const Comp = M.Components;
    ['phone', 'laptop', 'cup', 'book', 'bulb', 'clock', 'chair', 'table', 'box',
        'bag', 'car', 'door', 'sign', 'plant', 'money', 'ball',
        'building-shop', 'building-tall', 'rect-soft', 'circle', 'star', 'arrow'
    ].forEach(k => check('composant connu : ' + k, Comp.has(k)));
    const unknown = Comp.render({ svgKey: 'teleporteur', name: 'inconnu' });
    check('clé inconnue → repli generic avec libellé',
        unknown.getAttribute('data-comp') === 'generic' &&
        unknown.textContent.indexOf('inconnu') >= 0);
    check('tailles naturelles positives',
        Comp.sizeOf('phone').w > 0 && Comp.sizeOf('unknown-key').h > 0);
    check('fallback lisible', Comp.fallback('x').querySelector('text').textContent === 'x');

    console.log('\n=== 9. PAGE MOTION (rendu réel) ===');
    /* Sprint 9 : rien par défaut — stage vide, pas de plan auto-chargé. */
    check('au chargement : stage vide (aucune scène)',
        !w.document.querySelector('#mo-stage svg.lsv-motion-scene') &&
        !w.document.querySelector('#mo-stage .mo-scene-slot'));
    check('au chargement : plan card masquée',
        w.document.getElementById('mo-plan-card').classList.contains('mo-card-hidden'));
    check('au chargement : topbar secondaire fermée',
        w.document.getElementById('mo-topbar-extra').hasAttribute('hidden') &&
        w.document.getElementById('mo-topbar-toggle').getAttribute('aria-expanded') === 'false');
    check('au chargement : stage-empty absent (rien par défaut)',
        !w.document.getElementById('mo-stage-empty'));
    check('au chargement : carte Personnages absente',
        !w.document.getElementById('mo-chars-card') &&
        !w.document.getElementById('mo-char-add'));
    check('placeholder idée sans référence Bénin',
        !/béninois|benin|Bénin/i.test(
            w.document.getElementById('mo-idea').getAttribute('placeholder') || ''));
    check('bouton « Générer la vidéo » présent',
        !!w.document.getElementById('mo-generate-video'));

    /* ── Suppression complète du plan de démonstration (v3.31) ── */
    check('page : aucun bouton de démonstration', !w.document.getElementById('mo-demo'));
    check('main.js : aucune trace de démo (DEMO_RAW / loadDemo / mo-demo)',
        !/DEMO_RAW|loadDemo|mo-demo/.test(
            fs.readFileSync(path.join(MOTION_DIR, 'main.js'), 'utf8')));
    check('index.html : aucune trace de démo',
        !/mo-demo|démonstration/i.test(fs.readFileSync(MOTION_HTML, 'utf8')));
    check('accueil sans plan : aide au générateur sans mention de démo',
        !/démonstration/i.test(w.document.getElementById('mo-hint').textContent));

    /* Charger un plan de test pour le reste de la suite. */
    loadPagePlan();
    await new Promise(r => setTimeout(r, 50));
    check('plan de test chargé → scène SVG présente',
        !!w.document.querySelector('#mo-stage svg.lsv-motion-scene'));
    check('titre du plan visible', w.document.getElementById('mo-plan-title').textContent.length > 0);
    check('plan de test sans Kofi/Cotonou/Bénin',
        !/Kofi|Cotonou|béninois/i.test(w.document.getElementById('mo-plan-title').textContent) &&
        /Noah/.test(w.document.getElementById('mo-plan-title').textContent));
    check('3 scènes listées', w.document.querySelectorAll('.mo-scene-item').length === 3,
        w.document.querySelectorAll('.mo-scene-item').length);
    check('personnages en chips', w.document.querySelectorAll('.mo-char-chip').length === 2);
    check('compteur de scènes à jour', w.document.getElementById('mo-scene-count').textContent === '3');
    check('scène active = scène 1', w.document.querySelector('.mo-scene-item.active') &&
        w.document.querySelector('.mo-scene-item.active').getAttribute('data-scene-index') === '0');
    check('barre de scène renseignée', /Scène 1/.test(w.document.getElementById('mo-stage-label').textContent));
    check('journal : moteur prêt', /Moteur SVG prêt/.test(w.document.getElementById('mo-log').textContent));
    check('journal : plan chargé (ok)', !!w.document.querySelector('.mo-log-line.ok'));

    /* Clic scène 2 → l'emplacement actif bascule */
    const btn2 = w.document.querySelector('.mo-scene-item[data-scene-index="1"]');
    btn2.dispatchEvent(new w.Event('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 50));
    check('clic scène 2 → emplacement actif = scène 2',
        w.document.querySelector('#mo-stage .mo-scene-slot.active svg').getAttribute('data-scene') === 'mo_scn_2');
    check('scène 2 : décor market',
        !!w.document.querySelector('#mo-stage svg [data-decor="market"]'));
    check('active basculée sur scène 2',
        w.document.querySelector('.mo-scene-item.active').getAttribute('data-scene-index') === '1');

    /* Recharger le plan de test proprement */
    loadPagePlan();
    await new Promise(r => setTimeout(r, 50));
    check('recharge plan de test → scène 1 de nouveau',
        w.document.querySelector('#mo-stage .mo-scene-slot.active svg').getAttribute('data-scene') === 'mo_scn_1');

    check('toujours zéro erreur console sur la page', page.errors.length === 0,
        page.errors.join(' | '));

    /* ════════════════════════════════════════════════════════════════════ */
    console.log('\n=== 10. TIMELINE & ANIMATION (Sprint 3) ===');

    /* GSAP vendorisé (fichier local, jamais de CDN) */
    check('GSAP vendorisé et chargé', typeof w.gsap !== 'undefined' &&
        /^3\./.test(String(w.gsap.version)), w.gsap && w.gsap.version);

    /* ── Timeline (logique pure) ── */
    const Tl = M.Timeline;
    const tl = Tl.create(planOk);
    check('segments = une par scène (2)', tl.segments.length === 2, tl.segments.length);
    check('durée = totalDuration du plan',
        Math.abs(tl.duration - Sch.totalDuration(planOk)) < 1e-9, tl.duration);
    check('sceneAt aux bornes',
        tl.sceneAt(0) === 0 &&
        tl.sceneAt(tl.segments[1].start) === 1 &&
        tl.sceneAt(tl.duration) === 1 &&
        tl.sceneAt(-4) === 0 && tl.sceneAt(9999) === 1);
    tl.seek(tl.duration / 2);
    check('progress à mi-parcours', Math.abs(tl.progress() - 0.5) < 1e-9, tl.progress());
    check('seek borné [0 · durée]',
        (tl.seek(-5), tl.time === 0) && (tl.seek(999), tl.time === tl.duration));
    tl.seek(0);
    check('tick n\'avance pas en pause', (tl.tick(2), tl.time === 0));
    tl.play();
    check('lecture → playing', tl.playing === true);
    check('tick(dt) avance le temps', (tl.tick(1.5), Math.abs(tl.time - 1.5) < 1e-9), tl.time);
    const sceneEvents = [];
    tl.on('scene', i => sceneEvents.push(i));
    tl.seek(tl.segments[1].start + 0.5);
    check('événement scene au franchissement', sceneEvents.indexOf(1) >= 0,
        JSON.stringify(sceneEvents));
    tl.pause();
    check('pause → playing false', tl.playing === false);
    tl.loop = true;
    tl.play();
    tl.seek(tl.duration - 0.05);
    tl.tick(0.2);
    check('boucle replie le temps sans arrêter',
        tl.playing === true && tl.time < tl.duration && tl.time >= 0, tl.time);
    tl.pause();
    tl.loop = false;
    tl.play();
    tl.seek(tl.duration - 0.01);
    tl.tick(0.5);
    check('fin de course → arrêt en fin + playing false',
        tl.playing === false && tl.time === tl.duration, tl.time);
    check('formatTime mm:ss', Tl.formatTime(0) === '0:00' && Tl.formatTime(65) === '1:05' &&
        Tl.formatTime(599) === '9:59');
    tl.destroy();
    check('destroy en arrêt', tl.playing === false);

    /* ── Transitions ── */
    const Tr = M.Transitions;
    ['fade', 'slide-left', 'slide-right', 'zoom', 'cut'].forEach(n =>
        check('transition déclarée : ' + n, Tr.has(n)));
    check('transition inconnue refusée', !Tr.has('dissolve-3d'));
    check('cut → aucun tween', Tr.describe('cut', 'in') === null);
    const fadeSpec = Tr.describe('fade', 'in');
    check('fondu d\'entrée : opacité 0 → 1',
        !!fadeSpec && fadeSpec.from.opacity === 0 && fadeSpec.to.opacity === 1);
    const fadeOut = Tr.describe('fade', 'out');
    check('fondu de sortie : opacité → 0', !!fadeOut && fadeOut.to.opacity === 0);
    const slotDiv = w.document.createElement('div');
    check('apply cut = instantané (null + visible)',
        Tr.apply('cut', slotDiv, 'in') === null && slotDiv.style.opacity === '1');
    const fadeTw = Tr.apply('fade', slotDiv, 'in', { paused: true });
    check('apply fade crée un tween GSAP (0,6 s)',
        !!fadeTw && typeof fadeTw.duration === 'function' &&
        Math.abs(fadeTw.duration() - 0.6) < 0.01);
    if (fadeTw) fadeTw.kill();
    slotDiv.style.opacity = '';
    check('apply sans cible → null', Tr.apply('fade', null, 'in') === null);

    /* ── Gestes & entrées ── */
    const Gest = M.Gestures;
    ['fade-up', 'fade-in', 'pop', 'bounce', 'slide-left', 'slide-right', 'spin',
        'talk', 'point', 'react', 'idle'
    ].forEach(n => check('preset de geste : ' + n, Gest.has(n)));
    check('presetFor : effets explicites du plan',
        Gest.presetFor({ kind: 'enter', effect: 'bounce' }) === 'bounce' &&
        Gest.presetFor({ kind: 'gesture', effect: 'talk' }) === 'talk');
    check('presetFor : replis par type',
        Gest.presetFor({ kind: 'enter', effect: 'zzz' }) === 'fade-up' &&
        Gest.presetFor({ kind: 'gesture' }) === 'talk' &&
        Gest.presetFor(null) === 'fade-in');
    const svgSlot0 = w.document.querySelector('.mo-scene-slot[data-scene-slot="0"] svg');
    const scene0 = M.App.state.plan.scenes[0];
    check('ancre .mo-anim dans les couches',
        svgSlot0.querySelectorAll('[data-layer] .mo-anim').length >= 3,
        svgSlot0.querySelectorAll('[data-layer] .mo-anim').length);
    const kofiTarget = Gest.resolveTarget(svgSlot0, scene0, 'Noah');
    check('cible Noah résolue (ancre .mo-anim)',
        !!kofiTarget && kofiTarget.classList.contains('mo-anim'));
    check('cible absente → null', Gest.resolveTarget(svgSlot0, scene0, 'Ghost') === null);
    const gTw = Gest.apply(kofiTarget, 'fade-up', { paused: true });
    check('apply geste → tween GSAP', !!gTw && typeof gTw.duration === 'function');
    if (gTw) gTw.kill();
    const sceneTweens = Gest.playScene(svgSlot0, scene0, { paused: true });
    check('playScene joue les entrées de la scène',
        sceneTweens.length === scene0.animation.length && sceneTweens.length >= 1,
        sceneTweens.length + '/' + scene0.animation.length);
    sceneTweens.forEach(t => t.kill());

    /* ── Transport (page réelle) ── */
    const App = M.App;
    check('contrôles de transport présents',
        ['mo-play', 'mo-stop', 'mo-seek', 'mo-time', 'mo-loop'].every(id =>
            !!w.document.getElementById(id)));
    const seekEl = w.document.getElementById('mo-seek');
    check('scrubber borné à la durée du plan',
        Math.abs(Number(seekEl.getAttribute('max')) - App.state.tl.duration) < 0.01,
        seekEl.getAttribute('max'));
    check('compteur au format mm:ss / mm:ss',
        /^\d+:\d{2} \/ \d+:\d{2}$/.test(w.document.getElementById('mo-time').textContent),
        w.document.getElementById('mo-time').textContent);
    check('un seul emplacement de scène actif',
        w.document.querySelectorAll('.mo-scene-slot.active').length === 1);
    check('trois emplacements rendus (scènes empilées)',
        w.document.querySelectorAll('.mo-scene-slot').length === 3,
        w.document.querySelectorAll('.mo-scene-slot').length);
    const playBtn = w.document.getElementById('mo-play');
    playBtn.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('bouton lecture → playing', App.state.tl.playing === true);
    check('icône bascule sur pause',
        w.document.getElementById('mo-play-icon').textContent === 'pause');
    playBtn.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('bouton pause → playing false', App.state.tl.playing === false);
    seekEl.value = String(App.state.tl.segments[1].start + 0.5);
    seekEl.dispatchEvent(new w.Event('input', { bubbles: true }));
    check('scrub → scène 2 active',
        App.state.sceneIndex === 1 &&
        w.document.querySelector('.mo-scene-slot.active').getAttribute('data-scene-slot') === '1',
        App.state.sceneIndex);
    w.document.getElementById('mo-stop').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('stop → temps 0 et scène 1', App.state.tl.time === 0 && App.state.sceneIndex === 0);
    check('zéro erreur console après la section animation', page.errors.length === 0,
        page.errors.join(' | '));

    /* ════════════════════════════════════════════════════════════════════ */
    console.log('\n=== 11. ÉDITION & SAUVEGARDE (Sprint 4) ===');
    const App4 = M.App;

    /* Modules chargés */
    check('modules d\'édition exposés',
        ['HistoryManager', 'ProjectStorage', 'ScenesPanel', 'PropertiesPanel',
            'CharactersPanel', 'TimelineView'
        ].every(k => !!M[k]));

    /* ── History Manager (unit) ── */
    const Hist = M.HistoryManager;
    const hm = Hist.create(3);
    hm.seed({ v: 1 });
    check('seed : ni annuler ni rétablir', !hm.canUndo && !hm.canRedo);
    hm.record({ v: 2 });
    hm.record({ v: 3 });
    check('record : annuler disponible, rétablir non', hm.canUndo && !hm.canRedo);
    const u1 = hm.undo();
    check('undo revient à l\'état précédent', !!u1 && u1.v === 2 && hm.canRedo);
    const u2 = hm.undo();
    check('undo jusqu\'à la racine', !!u2 && u2.v === 1 && !hm.canUndo);
    check('undo à vide → null', hm.undo() === null);
    const r1 = hm.redo();
    check('redo rétablit', !!r1 && r1.v === 2 && hm.canUndo);
    const hm2 = Hist.create(2);
    hm2.seed({ v: 0 });
    [1, 2, 3, 4].forEach(v => hm2.record({ v }));
    check('pile d\'annulation bornée', hm2.depth === 2, hm2.depth);
    hm2.undo();
    hm2.undo();
    const rr = [hm2.redo(), hm2.redo(), hm2.redo()];
    check('redo aboutit puis rend null à vide',
        !!rr[0] && rr[0].v === 3 && !!rr[1] && rr[1].v === 4 && rr[2] === null);

    /* ── Project Storage (unit) ── */
    const St = M.ProjectStorage;
    const basePlan = App4.state.plan;
    St.remove(basePlan.id);
    const saved = St.save(basePlan);
    check('save renvoie une entrée', !!saved.id && saved.scenes === 3,
        JSON.stringify(saved));
    check('list contient le projet', St.list().some(e => e.id === saved.id));
    const roundtrip = St.load(saved.id);
    check('aller-retour JSON sans perte de champs',
        !!roundtrip && JSON.stringify(roundtrip) === JSON.stringify(basePlan));
    check('load inexistant → null', St.load('mo_prj_inexistant') === null);
    const json = St.exportJson(basePlan);
    check('exportJson réimportable', St.importJson(json).id === basePlan.id);
    check('importJson refuse du JSON cassé', (() => {
        try { St.importJson('{oops'); return false; }
        catch (e) { return /illisible/.test(e.message); }
    })());
    check('importJson refuse un plan invalide', (() => {
        try { St.importJson('{"title":"x"}'); return false; }
        catch (e) { return /invalide/.test(e.message); }
    })());
    check('remove supprime l\'entrée',
        St.remove(saved.id) && !St.list().some(e => e.id === saved.id));

    /* ── ScenesPanel (unit) ── */
    const Sp = M.ScenesPanel;
    const p2 = JSON.parse(JSON.stringify(basePlan));
    const added = Sp.addAfter(p2, 0);
    check('addAfter insère après l\'index',
        p2.scenes.length === 4 && p2.scenes[1].id === added.id);
    const vp2 = M.Schema.validatePlan(p2);
    check('plan avec nouvelle scène toujours valide', vp2.ok, vp2.errors.join(' | '));
    check('removeAt refuse la dernière scène', (() => {
        const p3 = JSON.parse(JSON.stringify(p2));
        while (p3.scenes.length > 1) Sp.removeAt(p3, 0);
        return Sp.removeAt(p3, 0) === false && p3.scenes.length === 1;
    })());
    check('move réordonne', (() => {
        const p4 = JSON.parse(JSON.stringify(p2));
        const first = p4.scenes[0].id;
        const ok = Sp.move(p4, 0, 2);
        return ok && p4.scenes[2].id === first && p4.scenes[0].id !== first;
    })());
    check('move hors limites refusé', !Sp.move(JSON.parse(JSON.stringify(p2)), 0, 99));

    /* ── rebuildScene : la réplique pilote la couche ── */
    planOk.scenes[0].dialogue[0].gesture = 'talk';
    M.SVGEngine.rebuildScene(planOk, 0);
    check('rebuildScene applique le geste de la réplique',
        planOk.scenes[0].layers.some(l => l.pose === 'talk'));

    /* ── Structure de la page ── */
    check('panneaux d\'édition présents',
        ['mo-props-body', 'mo-tl-track',
            'mo-tl-playhead', 'mo-save', 'mo-projects', 'mo-films',
            'mo-undo', 'mo-redo', 'mo-scene-add', 'mo-scene-up', 'mo-scene-down',
            'mo-scene-del'
        ].every(id => !!w.document.getElementById(id)));
    check('sécurité : export/import JSON du plan absents de l\'UI (v3.34.1)',
        !w.document.getElementById('mo-export') &&
        !w.document.getElementById('mo-import') &&
        !w.document.getElementById('mo-import-label'));
    check('panneau Personnages retiré de l\'UI (Sprint 9)',
        !w.document.getElementById('mo-chars-list') &&
        !w.document.getElementById('mo-char-add') &&
        !w.document.getElementById('mo-chars-card'));
    check('badge de sprint retiré (aucune info dev en tête)',
        !w.document.querySelector('.mo-badge'));
    check('scripts d\'édition chargés avant main.js',
        src.indexOf('./core/history-manager.js') < src.indexOf('./main.js') &&
        src.indexOf('./storage/project-storage.js') < src.indexOf('./main.js') &&
        src.indexOf('./ui/scenes-panel.js') < src.indexOf('./main.js') &&
        src.indexOf('./ui/timeline-view.js') < src.indexOf('./main.js'));

    /* ── Timeline (vue) ── */
    check('trois segments de timeline',
        w.document.querySelectorAll('.mo-tl-seg').length === 3,
        w.document.querySelectorAll('.mo-tl-seg').length);
    check('segment actif unique',
        w.document.querySelectorAll('.mo-tl-seg.active').length === 1);
    const segEls = Array.from(w.document.querySelectorAll('.mo-tl-seg'));
    const segSum = segEls.reduce((a, s) => a + parseFloat(s.style.flexBasis || '0'), 0);
    check('segments proportionnels (somme = 100 %)',
        Math.abs(segSum - 100) < 0.5, segSum.toFixed(2));

    /* ── Sélection de couche + édition ── */
    const layerEl = w.document.querySelector(
        '.mo-scene-slot.active svg [data-layer]:not([data-layer="background"])');
    check('couche cliquable présente', !!layerEl);
    layerEl.dispatchEvent(new w.Event('click', { bubbles: true }));
    const propsBody = w.document.getElementById('mo-props-body');
    check('clic couche → section Couche affichée',
        !!propsBody.querySelector('.pr-layer-name') &&
        /Couche/.test(propsBody.textContent));
    const selId = App4.state.selectedLayerId;
    check('sélection mémorisée', !!selId);
    const origX = M.PropertiesPanel.findLayer(App4.state.plan, selId).transform.x;
    const xInput = w.document.getElementById('pr-x');
    check('champ X présent et renseigné', !!xInput && Number(xInput.value) === origX,
        xInput && xInput.value);
    xInput.value = '321';
    xInput.dispatchEvent(new w.Event('change', { bubbles: true }));
    const layerAfter = M.PropertiesPanel.findLayer(App4.state.plan, selId);
    check('position X modifiée dans le plan', layerAfter && layerAfter.transform.x === 321,
        layerAfter && layerAfter.transform.x);
    check('annuler disponible après édition',
        !w.document.getElementById('mo-undo').disabled);
    w.document.getElementById('mo-undo').dispatchEvent(new w.Event('click', { bubbles: true }));
    const layerUndo = M.PropertiesPanel.findLayer(App4.state.plan, selId);
    check('undo restaure la position d\'origine',
        !!layerUndo && layerUndo.transform.x === origX, layerUndo && layerUndo.transform.x);
    w.document.getElementById('mo-redo').dispatchEvent(new w.Event('click', { bubbles: true }));
    const layerRedo = M.PropertiesPanel.findLayer(App4.state.plan, selId);
    check('redo réapplique la modification',
        !!layerRedo && layerRedo.transform.x === 321, layerRedo && layerRedo.transform.x);

    /* ── Édition d'une réplique (scène 2) ── */
    w.document.querySelector('.mo-scene-item[data-scene-index="1"]')
        .dispatchEvent(new w.Event('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 30));
    const dlgTexts = propsBody.querySelectorAll('.pr-dlg-text');
    check('répliques de la scène 2 affichées', dlgTexts.length === 2, dlgTexts.length);
    const originalText = App4.state.plan.scenes[1].dialogue[0].text;
    if (dlgTexts[0]) {
        dlgTexts[0].value = 'Texte modifié par le test.';
        dlgTexts[0].dispatchEvent(new w.Event('change', { bubbles: true }));
    }
    check('réplique éditée dans le plan',
        App4.state.plan.scenes[1].dialogue[0].text === 'Texte modifié par le test.',
        App4.state.plan.scenes[1].dialogue[0].text);
    w.document.getElementById('mo-undo').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('undo restaure le texte de la réplique',
        App4.state.plan.scenes[1].dialogue[0].text === originalText,
        App4.state.plan.scenes[1].dialogue[0].text);

    /* ── Outils scènes ── */
    w.document.getElementById('mo-scene-add').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('ajout → 4 scènes et liste à jour',
        App4.state.plan.scenes.length === 4 &&
        w.document.querySelectorAll('.mo-scene-item').length === 4);
    check('scène insérée après l\'active et sélectionnée',
        App4.state.plan.scenes[App4.state.sceneIndex].title === 'Nouvelle scène' &&
        App4.state.sceneIndex === 2, App4.state.sceneIndex);
    w.document.getElementById('mo-scene-up').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('montée → la nouvelle scène est en index 1',
        App4.state.plan.scenes[1].title === 'Nouvelle scène' &&
        App4.state.sceneIndex === 1, App4.state.sceneIndex);
    w.document.getElementById('mo-scene-down').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('descente → retour en index 2',
        App4.state.plan.scenes[2].title === 'Nouvelle scène' &&
        App4.state.sceneIndex === 2, App4.state.sceneIndex);
    w.document.getElementById('mo-scene-del').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('suppression → 3 scènes', App4.state.plan.scenes.length === 3,
        App4.state.plan.scenes.length);

    /* ── Personnages (modèle conservé, UI carte retirée) ── */
    check('modèle personnages intact (2 pers.)',
        App4.state.plan.characters.length === 2);
    check('chips du plan toujours affichées',
        w.document.querySelectorAll('.mo-char-chip').length === 2);
    App4.mutate('renommage personnage test', p => {
        p.characters[0].name = 'Noah Édité';
    });
    check('renommage appliqué au plan',
        App4.state.plan.characters[0].name === 'Noah Édité');
    check('chips du plan mise à jour',
        /Noah Édité/.test(w.document.getElementById('mo-chars').textContent));
    w.document.getElementById('mo-undo').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('undo restaure le nom du personnage',
        App4.state.plan.characters[0].name === 'Noah');
    check('aucun bouton d\'ajout personnage dans l\'UI',
        !w.document.getElementById('mo-char-add'));

    /* ── Sauvegarde bouton ── */
    St.remove(App4.state.plan.id);
    w.document.getElementById('mo-save').dispatchEvent(new w.Event('click', { bubbles: true }));
    check('bouton Enregistrer → entrée en liste',
        St.list().some(e => e.id === App4.state.plan.id));
    check('selecteur de projets renseigné',
        w.document.getElementById('mo-projects').options.length >= 2);
    check('journal signale la sauvegarde', /enregistré/.test(
        w.document.getElementById('mo-log').textContent));
    St.remove(App4.state.plan.id);

    /* Retour au plan de test pour état propre */
    loadPagePlan();
    await new Promise(r => setTimeout(r, 30));
    check('recharge plan de test après édition → 3 scènes',
        App4.state.plan.scenes.length === 3);
    check('annuler/rétablir réinitialisés au chargement',
        w.document.getElementById('mo-undo').disabled &&
        w.document.getElementById('mo-redo').disabled);

    check('zéro erreur console après la section édition', page.errors.length === 0,
        page.errors.join(' | '));

    /* ═══════════════════ 12. VOIX, AUDIO & SOUS-TITRES (Sprint 5) ═════════ */
    console.log('\n=== 12. VOIX, AUDIO & SOUS-TITRES (Sprint 5) ===');
    const VS = M.VoiceService;

    /* WAV silencieux RIFF réel : la durée se mesure à l'entête (sans décodeur). */
    function makeWav(seconds, rate) {
        rate = rate || 8000;
        const frames = Math.max(1, Math.round(seconds * rate));
        const dataSize = frames * 2;
        const buf = new ArrayBuffer(44 + dataSize);
        const dv = new DataView(buf);
        const wstr = (o, s) => {
            for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
        };
        wstr(0, 'RIFF');
        dv.setUint32(4, 36 + dataSize, true);
        wstr(8, 'WAVE');
        wstr(12, 'fmt ');
        dv.setUint32(16, 16, true);
        dv.setUint16(20, 1, true);
        dv.setUint16(22, 1, true);
        dv.setUint32(24, rate, true);
        dv.setUint32(28, rate * 2, true);
        dv.setUint16(32, 2, true);
        dv.setUint16(34, 16, true);
        wstr(36, 'data');
        dv.setUint32(40, dataSize, true);
        return new w.Blob([new Uint8Array(buf)], { type: 'audio/x-wav' });
    }

    /* ── VoiceService : contrat & mesure ── */
    const defInfo = VS.available();
    check('available() : forme du contrat {ok, provider, voices, message}',
        defInfo && typeof defInfo.ok === 'boolean' && defInfo.provider === 'piper' &&
        Array.isArray(defInfo.voices) && typeof defInfo.message === 'string');
    check('fournisseur par défaut = piper (pas de simulation)', defInfo.provider === 'piper');
    check('sous jsdom : ok=false + message honnête (pas de Worker)',
        defInfo.ok === false && defInfo.message.length > 0, defInfo.message);
    check('voix françaises proposées (siwis/tom)',
        VS.VOICES.some(v => v.voiceId === 'fr_FR-siwis-medium') &&
        VS.VOICES.some(v => v.voiceId === 'fr_FR-tom-medium'));
    check('resolveVoice : genre → voix Piper',
        VS.resolveVoice({ gender: 'male' }) === 'fr_FR-tom-medium' &&
        VS.resolveVoice({ gender: 'female' }) === 'fr_FR-siwis-medium');
    check('resolveVoice : voiceId explicite respecté',
        VS.resolveVoice({ voiceId: 'fr_FR-gilles-low' }) === 'fr_FR-gilles-low');

    const wav125 = makeWav(1.25);
    check('mesure WAV : durée exacte depuis l’entête RIFF (1,25 s)',
        Math.abs(await VS.measureDuration(wav125) - 1.25) < 0.01);
    const wav5 = makeWav(0.5, 16000);
    check('mesure WAV : fréquence 16 kHz prise en compte (0,5 s)',
        Math.abs(await VS.measureDuration(wav5) - 0.5) < 0.01);
    check('wavDurationSeconds : hors RIFF → null',
        VS.wavDurationSeconds(new ArrayBuffer(64)) === null);
    let msgNoCodec = '';
    try {
        await VS.measureDuration(new w.Blob(['mp3-fake'], { type: 'audio/mpeg' }));
    } catch (e) { msgNoCodec = e.message; }
    check('non-WAV sans décodeur → erreur honnête (jamais une durée inventée)',
        /mesurée impossible/.test(msgNoCodec), msgNoCodec);

    /* ── Fournisseur mock (double de test, enregistré uniquement ici) ── */
    VS.register('mock', {
        label: 'Mock de test',
        available: () => ({ ok: true, provider: 'mock', voices: VS.VOICES, message: '' }),
        generate: async opts => {
            if (String(opts.text).indexOf('erreur') >= 0) {
                throw new Error('panne simulée du fournisseur');
            }
            const dur = Math.max(0.5, String(opts.text).length * 0.05);
            return { blob: makeWav(dur), words: null };
        }
    });
    VS.useProvider('mock');
    check('register/useProvider : fournisseur mock actif',
        VS.listProviders().some(p => p.name === 'mock' && p.active));
    const genOk = await VS.generate({ text: 'Bonjour', voice: { gender: 'male' } });
    check('generate mock → {blob, duration} mesurés sur le WAV',
        genOk && genOk.blob && Math.abs(genOk.duration - 0.5) < 0.01 &&
        genOk.provider === 'mock', genOk && genOk.duration);
    let msgEmpty = '';
    try { await VS.generate({ text: '   ' }); } catch (e) { msgEmpty = e.message; }
    check('texte vide refusé (message français)', /Texte vide/.test(msgEmpty), msgEmpty);
    let msgFail = '';
    try { await VS.generate({ text: 'une erreur test' }); } catch (e) { msgFail = e.message; }
    check('échec fournisseur propagé (statut error côté piste)',
        /panne simulée/.test(msgFail), msgFail);
    check('play() jsdom → false honnête (pas de createObjectURL)',
        VS.play(genOk.blob) === false);

    /* ── Secours HORS LIGNE espeak-ng (v3.34.9) ───────────────────────────
       Piper en panne → fournisseur espeak (WAV réel = export sonore), SIGNALÉ.
       Le vrai module est un import https indisponible en jsdom : on
       enregistre un double de test. La voix navigateur reste opt-in. */
    VS.useProvider('piper');
    check('secours : fournisseur piper rétabli avant le test',
        VS.listProviders().some(p => p.name === 'piper' && p.active));
    check('secours : fournisseur espeak déclaré dans la liste',
        VS.listProviders().some(p => p.name === 'espeak'));
    w.SpeechSynthesisUtterance = function (t) { this.text = t; this.lang = ''; };
    w.speechSynthesis = { speak() {}, cancel() {}, speaking: false };
    const fbTxt = 'Bonjour, ceci teste le repli automatique sur la voix du navigateur.';
    const espeakFail = {
        label: 'espeak simulé (KO)',
        available: () => ({ ok: true, provider: 'espeak', voices: VS.VOICES, message: '' }),
        async generate() { throw new Error('espeak simulé KO'); }
    };
    const espeakWav = {
        label: 'espeak simulé (WAV)',
        available: () => ({ ok: true, provider: 'espeak', voices: VS.VOICES, message: '' }),
        async generate() {
            /* WAV valide : 0,5 s, 22050 Hz, mono, 16 bits (format espeak-ng). */
            const n = 22050 / 2, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
            const put = (o, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
            put(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); put(8, 'WAVE');
            put(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
            dv.setUint16(22, 1, true); dv.setUint32(24, 22050, true); dv.setUint32(28, 44100, true);
            dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
            put(36, 'data'); dv.setUint32(40, n * 2, true);
            return { blob: new w.Blob([buf], { type: 'audio/wav' }), words: null };
        }
    };
    /* Piper ET espeak en panne : l'erreur REMONTE (aucune voix prise en silence). */
    VS.register('espeak', espeakFail);
    let silentFallback = true;
    try { await VS.generate({ text: fbTxt }); } catch (e) { silentFallback = false; }
    check('pas de repli silencieux : piper + espeak en panne → erreur levée', silentFallback === false);
    /* Piper en panne, espeak OK : fichier réel, fournisseur espeak, cause signalée. */
    VS.register('espeak', espeakWav);
    const esp = await VS.generate({ text: fbTxt });
    check('secours espeak : blob WAV produit (export sonore)',
        esp && esp.blob && esp.provider === 'espeak' && esp.browser === false,
        esp && esp.provider);
    check('secours espeak : cause signalée (jamais silencieux)',
        esp && typeof esp.fallback === 'string' && /Piper indisponible/.test(esp.fallback));
    /* Narrateur : la piste garde le fichier et signale le secours. */
    const planEsp = M.Director.normalize(fixtureRaw(), null);
    const trackEsp = await M.Narrator.generateScene(planEsp, 0);
    check('secours narrateur : piste prête avec blob, tts espeak, cause conservée',
        trackEsp.status === 'ready' && trackEsp.tts === 'espeak' &&
        !!trackEsp.blobKey && M.AudioCache.has(trackEsp.blobKey) &&
        typeof trackEsp.ttsFallback === 'string' && trackEsp.ttsFallback.length > 0,
        trackEsp.status + '/' + trackEsp.tts);
    /* Retour à l'échec espeak : la suite (repli navigateur opt-in) reste testable. */
    VS.register('espeak', espeakFail);
    let defaultThrows = false;
    try { await VS.generate({ text: fbTxt }); } catch (e) { defaultThrows = true; }
    check('chemin par défaut : piper + espeak KO → erreur (aucun repli navigateur)', defaultThrows);
    const fb = await VS.generate({ text: fbTxt, allowBrowserFallback: true });
    check('repli navigateur explicite : piper + espeak KO + demande → voix navigateur, aucun blob',
        fb && fb.provider === 'browser' && fb.browser === true && !fb.blob &&
        fb.duration > 0 && typeof fb.fallback === 'string' && fb.fallback.length > 0,
        fb && fb.provider + '/' + fb.duration);
    check('repli : durée ESTIMÉE au texte (0,6–120 s, jamais « mesurée »)',
        Math.abs(fb.duration - VS.estimateBrowserDuration(fbTxt)) < 1e-9 &&
        fb.duration >= 0.6 && fb.duration <= 120, fb && fb.duration);
    check('estimateBrowserDuration : bornes respectées',
        VS.estimateBrowserDuration('') >= 0.6 &&
        VS.estimateBrowserDuration('x'.repeat(4000)) === 120);
    check('speak() : Web Speech présent → true', VS.speak('bonjour tout le monde') === true);
    VS.stopSpeak();
    check('stopSpeak() sans Web Speech → aucune exception', (() => {
        delete w.speechSynthesis;
        delete w.SpeechSynthesisUtterance;
        VS.stopSpeak();
        return true;
    })());
    check('speak() : Web Speech absent → false (jsdom honnête)',
        VS.speak('bonjour tout le monde') === false);

    /* trackText : texte d'une piste relu dans le plan. */
    const narrT = { kind: 'narration', sceneId: planOk.scenes[0].id };
    check('trackText : narration de la scène',
        VS.trackText(planOk, narrT) === 'Bonjour le monde.');
    const dlgT = { kind: 'dialogue', sceneId: planOk.scenes[0].id, dialogueIndex: 0 };
    check('trackText : réplique indexée',
        VS.trackText(planOk, dlgT) === 'Je commence.');
    check('trackText : piste hors plan / plan nul → vide',
        VS.trackText(planOk, { kind: 'narration', sceneId: 'mo_aud_zzz' }) === '' &&
        VS.trackText(null, narrT) === '' && VS.trackText(planOk, null) === '');

    /* Narrateur en repli : piste prête, sans blob, durée estimée. */
    w.SpeechSynthesisUtterance = function (t) { this.text = t; };
    w.speechSynthesis = { speak() {}, cancel() {}, speaking: false };
    const planFB = M.Director.normalize(fixtureRaw(), null);
    /* v3.34.8 : Piper en panne → la piste passe en ERREUR (cause affichée,
       régénérable), jamais une voix navigateur prise par défaut. */
    const trackFB = await M.Narrator.generateScene(planFB, 0);
    check('pas de repli narrateur : piste en erreur (pas de voix navigateur par défaut)',
        trackFB.status === 'error' && trackFB.tts !== 'browser' && !!trackFB.error,
        trackFB.status + '/' + trackFB.tts);
    check('pas de repli narrateur : aucune piste audio fantôme dans le cache',
        !M.AudioCache.has(trackFB.id));
    /* Sans Web Speech : échec piper propagé honnêtement (pas de simulation). */
    delete w.speechSynthesis;
    delete w.SpeechSynthesisUtterance;
    let msgNoWeb = '';
    try { await VS.generate({ text: 'Test sans voix navigateur.' }); }
    catch (e) { msgNoWeb = e.message; }
    check('sans Web Speech : échec piper propagé (jamais une durée inventée)',
        /Piper|chargé/.test(msgNoWeb), msgNoWeb);
    /* Retour au mock pour le reste de la suite (contrat inchangé). */
    VS.useProvider('mock');
    check('repli : mock rétabli pour la suite',
        VS.listProviders().some(p => p.name === 'mock' && p.active));

    /* ── IndexedDB & cache mémoire ── */
    check('IDB.supported() = false sous jsdom (honnête)', M.IDB.supported() === false);
    const AC = M.AudioCache;
    AC.set('mo_aud_test', genOk.blob);
    check('AudioCache set/get/has',
        AC.has('mo_aud_test') && AC.get('mo_aud_test') === genOk.blob);
    let saveNoThrow = true;
    try { await AC.save('mo_aud_test', genOk.blob); } catch (e) { saveNoThrow = false; }
    check('AudioCache.save best-effort sans IDB (aucune exception)', saveNoThrow);
    check('AudioCache.load sans IDB → 0 (aucune exception)',
        await AC.load({ audio: { tracks: [{ blobKey: 'x' }] } }) === 0);
    AC.remove('mo_aud_test');
    check('AudioCache remove', !AC.has('mo_aud_test'));

    /* ── AudioMixer : niveaux & fondus (logique pure) ── */
    const Mix = M.AudioMixer;
    check('mixer supported() = false sous jsdom (patron Studio)', Mix.supported() === false);
    const tk = {
        status: 'ready', start: 10, duration: 4, volume: 1,
        fadeIn: 1, fadeOut: 1, muted: false
    };
    check('levelFor : hors fenêtre → 0',
        Mix.levelFor(tk, 9.9) === 0 && Mix.levelFor(tk, 14.1) === 0);
    check('levelFor : plein volume au milieu', Math.abs(Mix.levelFor(tk, 12) - 1) < 1e-9);
    check('levelFor : fondu d’entrée à mi-chemin → 0,5',
        Math.abs(Mix.levelFor(tk, 10.5) - 0.5) < 1e-9);
    check('levelFor : fondu de sortie à mi-chemin → 0,5',
        Math.abs(Mix.levelFor(tk, 13.5) - 0.5) < 1e-9);
    check('levelFor : muette → 0', Mix.levelFor(Object.assign({}, tk, { muted: true }), 12) === 0);
    check('levelFor : statut error → 0', Mix.levelFor(Object.assign({}, tk, { status: 'error' }), 12) === 0);
    check('levelFor : masterVolume appliqué',
        Math.abs(Mix.levelFor(tk, 12, { masterVolume: 0.5 }) - 0.5) < 1e-9);
    check('levelFor : volume piste borné [0,2]',
        Math.abs(Mix.levelFor(Object.assign({}, tk, { volume: 3 }), 12) - 2) < 1e-9);

    /* ── layoutScene : ordre, écart, durées mesurées ── */
    const lp = M.Director.normalize(fixtureRaw(), null);
    const sc0 = lp.scenes[0];
    const mkTrack = over => Object.assign({
        id: M.Schema.uid('aud'), kind: 'narration', sceneId: sc0.id,
        dialogueIndex: null, characterId: null, blobKey: null,
        duration: 0, start: 0, volume: 1, fadeIn: 0.1, fadeOut: 0.1,
        status: 'ready', error: null
    }, over);
    const tNarr = mkTrack({ duration: 3 });
    const tRep1 = mkTrack({ kind: 'dialogue', dialogueIndex: 0, characterId: lp.characters[0].id, duration: 2 });
    const tRep2 = mkTrack({ kind: 'dialogue', dialogueIndex: 1, characterId: lp.characters[1].id, duration: 4 });
    lp.audio.tracks.push(tNarr, tRep1, tRep2);
    Mix.layoutScene(lp, 0);
    check('layout : narration en 0, répliques dans l’ordre',
        tNarr.start === 0 && tRep1.start > 0 && tRep2.start > tRep1.start);
    check('layout : aucun recouvrement (écart ≥ 0,25 s)',
        tRep1.start >= tNarr.start + tNarr.duration &&
        tRep2.start >= tRep1.start + tRep1.duration,
        tNarr.start + '/' + tRep1.start + '/' + tRep2.start);
    check('layout : durée de scène = fin audio mesurée',
        Math.abs(sc0.duration - (tRep2.start + tRep2.duration)) < 1e-9 &&
        sc0.durationSource === 'audio', sc0.duration);
    check('layout : scene.dialogue[i].start/duration synchronisés',
        sc0.dialogue[0].start === tRep1.start &&
        sc0.dialogue[0].duration === 2);
    const lp2 = M.Director.normalize(fixtureRaw(), null);
    const longTrack = mkTrack({ sceneId: lp2.scenes[0].id, duration: 40 });
    lp2.audio.tracks.push(longTrack);
    Mix.layoutScene(lp2, 0);
    check('layout : durée bornée à 30 s (limite schéma)',
        lp2.scenes[0].duration === 30, lp2.scenes[0].duration);
    const lp3 = M.Director.normalize(fixtureRaw(), null);
    const sc3 = lp3.scenes[0];
    const dur3 = sc3.duration;
    const ok3 = mkTrack({ sceneId: sc3.id, duration: 3 });
    const err3 = mkTrack({ sceneId: sc3.id, kind: 'dialogue', dialogueIndex: 0, status: 'error', duration: 2 });
    lp3.audio.tracks.push(ok3, err3);
    Mix.layoutScene(lp3, 0);
    check('layout : piste en erreur ne décale pas les autres',
        err3.start >= ok3.start + ok3.duration &&
        Math.abs(sc3.duration - 3) < 1e-9, sc3.duration);
    const lp4 = M.Director.normalize(fixtureRaw(), null);
    const dur4 = lp4.scenes[0].duration;
    lp4.audio.tracks.push(mkTrack({ sceneId: lp4.scenes[0].id, status: 'pending', duration: 5 }));
    Mix.layoutScene(lp4, 0);
    check('layout : aucune piste prête → durée éditoriale conservée',
        lp4.scenes[0].duration === dur4 &&
        lp4.scenes[0].durationSource === 'manual', lp4.scenes[0].duration);

    /* ── Narrator : génération par scène ── */
    const np = M.Director.normalize(fixtureRaw(), null);
    const narrTrack = await M.Narrator.generateScene(np, 0);
    check('narrator : piste prête après génération (mock)',
        narrTrack.status === 'ready' && narrTrack.duration > 0, narrTrack.status);
    check('narrator : blobKey en cache mémoire',
        narrTrack.blobKey && AC.has(narrTrack.blobKey));
    check('narrator : durée réelle mesurée (≈ 0,05 s × caractères)',
        Math.abs(narrTrack.duration - Math.max(0.5, np.scenes[0].narration.length * 0.05)) < 0.01,
        narrTrack.duration);
    check('narrator : durée de scène recalée sur l’audio',
        np.scenes[0].durationSource === 'audio' &&
        np.scenes[0].duration >= narrTrack.duration,
        np.scenes[0].duration);
    check('narrator : sous-titres rebâtis sur les bornes réelles',
        np.scenes[0].subtitleCues.length > 0 &&
        np.scenes[0].subtitleCues[0].start >= 0 &&
        Math.abs(np.scenes[0].subtitleCues[np.scenes[0].subtitleCues.length - 1].end -
            (narrTrack.start + narrTrack.duration)) < 0.01);
    const again = await M.Narrator.generateScene(np, 0);
    check('narrator : régénération = même piste remplacée (indépendante)',
        again.id === narrTrack.id &&
        np.audio.tracks.filter(t => t.kind === 'narration').length === 1);
    let msgNoNarr = '';
    try {
        const tmp = M.Director.normalize(fixtureRaw(), null);
        tmp.scenes[0].narration = '';
        await M.Narrator.generateScene(tmp, 0);
    } catch (e) { msgNoNarr = e.message; }
    check('narrator : scène sans narration → refus explicite',
        /sans narration/.test(msgNoNarr), msgNoNarr);
    np.scenes[0].narration = 'erreur volontaire';
    const failed = await M.Narrator.generateScene(np, 0);
    check('narrator : échec → statut error + message honnête',
        failed.status === 'error' && /panne simulée/.test(failed.error), failed.error);
    check('narrator : échec → durée précédente conservée (pas de simulation)',
        failed.duration === narrTrack.duration &&
        np.scenes[0].durationSource === 'audio', failed.duration);
    np.scenes[0].narration = 'Nouvelle narration valide.';

    /* ── Dialogue : répliques sans recouvrement ── */
    const dp = M.Director.normalize(fixtureRaw(), null);
    dp.scenes[0].dialogue.push({
        characterId: dp.characters[1].id, text: 'Deuxième réplique du test.',
        expression: 'joy', gesture: 'talk', start: null, duration: null
    });
    const rep1 = await M.Dialogue.generateReplica(dp, 0, 0);
    const rep2 = await M.Dialogue.generateReplica(dp, 0, 1);
    check('dialogue : deux pistes prêtes avec dialogueIndex',
        rep1.status === 'ready' && rep2.status === 'ready' &&
        rep1.dialogueIndex === 0 && rep2.dialogueIndex === 1);
    check('dialogue : personnage rattaché (characterId)',
        rep1.characterId === dp.characters[0].id, rep1.characterId);
    check('dialogue : aucune superposition des répliques',
        rep2.start >= rep1.start + rep1.duration,
        rep1.start + '+' + rep1.duration + ' vs ' + rep2.start);
    check('dialogue : start/duration écrits sur scene.dialogue',
        dp.scenes[0].dialogue[0].start === rep1.start &&
        dp.scenes[0].dialogue[0].duration === rep1.duration);
    const dp2 = M.Director.normalize(fixtureRaw(), null);
    dp2.scenes[0].dialogue[0].text = 'erreur volontaire';
    dp2.scenes[0].dialogue.push({
        characterId: dp2.characters[1].id, text: 'Réplique suivante, valide.',
        expression: 'joy', gesture: 'talk', start: null, duration: null
    });
    const dFail = await M.Dialogue.generateReplica(dp2, 0, 0);
    const dOk = await M.Dialogue.generateReplica(dp2, 0, 1);
    check('dialogue : échec d’une réplique sans bloquer la suivante',
        dFail.status === 'error' && dOk.status === 'ready',
        dFail.status + '/' + dOk.status);

    /* ── Sous-titres : découpage & conservation ── */
    const Sub = M.Subtitles;
    const longText = 'Le jeune entrepreneur traverse les difficultés du marché avec ' +
        'une détermination exemplaire et une envie profonde de réussir malgré tout.';
    const classic = Sub.splitClassic(longText);
    check('classique : toutes les cues ≤ 42 caractères',
        classic.length > 1 && classic.every(c => c.length <= 42),
        Math.max.apply(null, classic.map(c => c.length)));
    check('classique : couverture intégrale du texte',
        classic.join(' ').replace(/\s+/g, ' ').trim() ===
        longText.replace(/\s+/g, ' ').trim());
    const overWord = 'supercalifragilisticexpialidocious et le reste';
    check('classique : mot > 42 caractères découpé dans la limite',
        Sub.splitClassic(overWord).every(c => c.length <= 42));
    const social = Sub.splitSocial(longText);
    check('social : groupes de 3 mots maximum',
        social.every(c => c.split(' ').length <= 3) && social.length ===
        Math.ceil(longText.split(/\s+/).length / 3),
        social.length);
    check('splitText : texte vide → []', Sub.splitText('', 'classic').length === 0);

    const sp = M.Director.normalize(fixtureRaw(), null);
    sp.subtitles.style = 'classic';
    await M.Narrator.generateScene(sp, 0);
    const cuesClassic = sp.scenes[0].subtitleCues.slice();
    check('cues classiques nées des bornes audio réelles',
        cuesClassic.length > 0 &&
        cuesClassic.every(c => c.end > c.start && c.end <= sp.scenes[0].duration + 0.01));
    sp.subtitles.style = 'social';
    Sub.rebuildAll(sp);
    const cuesSocial = sp.scenes[0].subtitleCues;
    check('changement de style → découpage social (3 mots)',
        cuesSocial.length >= cuesClassic.length &&
        cuesSocial.every(c => c.text.split(' ').length <= 3),
        cuesClassic.length + '→' + cuesSocial.length);
    const firstCue = cuesSocial[0];
    Sub.updateText(sp, 0, firstCue.id, 'Sous-titre édité à la main');
    check('updateText : cue marquée manuelle',
        sp.scenes[0].subtitleCues.some(c => c.id === firstCue.id && c.manual));
    Sub.rebuildAll(sp);
    check('édition manuelle conservée après rebâtissage',
        sp.scenes[0].subtitleCues.some(c =>
            c.manual && c.text === 'Sous-titre édité à la main'));
    check('rebuildAll renvoie le total des cues',
        Sub.rebuildAll(sp) === sp.scenes[0].subtitleCues.length);

    /* ── Structure de la page & scripts ── */
    ['mo-voice-scene', 'mo-voice-all', 'mo-voice-status', 'mo-track-list',
        'mo-cue-list', 'mo-sub-style', 'mo-sub-enabled'
    ].forEach(id => check('élément d\'interface présent : ' + id,
        !!w.document.getElementById(id)));
    check('scripts audio chargés avant main.js',
        src.indexOf('./audio/voice-service.js') < src.indexOf('./main.js') &&
        src.indexOf('./audio/narrator.js') < src.indexOf('./main.js') &&
        src.indexOf('./audio/dialogue.js') < src.indexOf('./main.js') &&
        src.indexOf('./audio/audio-mixer.js') < src.indexOf('./main.js') &&
        src.indexOf('./audio/subtitles.js') < src.indexOf('./main.js') &&
        src.indexOf('./storage/idb.js') < src.indexOf('./main.js'));
    check('import map présente pour onnxruntime-web/wasm',
        /type="importmap"/.test(src) && /onnxruntime-web\/wasm/.test(src));
    check('Piper vendorisé (3 modules + licence)',
        fs.existsSync(path.join(MOTION_DIR, 'vendor', 'piper', 'piper-tts-web.js')) &&
        fs.existsSync(path.join(MOTION_DIR, 'vendor', 'piper', 'piper-o91UDS6e.js')) &&
        fs.existsSync(path.join(MOTION_DIR, 'vendor', 'piper', 'voices_static-D_OtJDHM.js')) &&
        fs.existsSync(path.join(MOTION_DIR, 'vendor', 'piper', 'LICENSE')));

    /* ── Génération via l’interface (page réelle) ── */
    const App5 = M.App;
    App5.selectScene(0);
    await new Promise(r => setTimeout(r, 30));
    const voiceRes = await App5.generateVoiceScene();
    check('bouton scène : génération → piste(s) prête(s)',
        Array.isArray(voiceRes) && voiceRes.length >= 1 &&
        voiceRes.every(t => t.status === 'ready'),
        JSON.stringify(voiceRes && voiceRes.map(t => t.status)));
    const trackRows = w.document.querySelectorAll('#mo-track-list .mo-track-row');
    check('liste des pistes rendue (1 piste narrée)',
        trackRows.length === 1 && trackRows[0].classList.contains('mo-status-ready'),
        trackRows.length);
    check('statut affiché : piste prête + fournisseur',
        /prête/.test(w.document.getElementById('mo-voice-status').textContent) ||
        /prête\(s\)/.test(w.document.getElementById('mo-voice-status').textContent),
        w.document.getElementById('mo-voice-status').textContent);
    const cueRows = w.document.querySelectorAll('#mo-cue-list .mo-cue-row');
    check('cues affichées avec temps + saisie',
        cueRows.length >= 1 && cueRows[0].querySelector('.mo-cue-text') &&
        /→/.test(cueRows[0].querySelector('.mo-cue-time').textContent));
    const cueInput = cueRows[0].querySelector('.mo-cue-text');
    cueInput.value = 'Cue modifiée par le test.';
    cueInput.dispatchEvent(new w.Event('change', { bubbles: true }));
    check('édition de cue via l’UI → plan + badge manuel',
        App5.state.plan.scenes[0].subtitleCues.some(c => c.manual &&
            c.text === 'Cue modifiée par le test.') &&
        w.document.querySelectorAll('#mo-cue-list .mo-cue-manual').length >= 1);
    check('annuler disponible après édition de cue',
        !w.document.getElementById('mo-undo').disabled);
    w.document.getElementById('mo-undo').dispatchEvent(new w.Event('click', { bubbles: true }));

    const styleSel = w.document.getElementById('mo-sub-style');
    styleSel.value = 'classic';
    styleSel.dispatchEvent(new w.Event('change', { bubbles: true }));
    check('sélecteur style → plan.subtitles.style = classic',
        App5.state.plan.subtitles.style === 'classic', App5.state.plan.subtitles.style);
    const subChk = w.document.getElementById('mo-sub-enabled');
    subChk.checked = false;
    subChk.dispatchEvent(new w.Event('change', { bubbles: true }));
    check('case à cocher → plan.subtitles.enabled = false',
        App5.state.plan.subtitles.enabled === false);

    /* Régénération puis suppression d’une piste via l’UI. */
    const regenBtn = w.document.querySelector('#mo-track-list button[data-voice-action="regen"]');
    check('bouton régénérer présent', !!regenBtn);
    if (regenBtn) {
        regenBtn.dispatchEvent(new w.Event('click', { bubbles: true }));
        await new Promise(r => setTimeout(r, 120));
        check('régénération via l’UI → piste toujours prête',
            w.document.querySelector('#mo-track-list .mo-status-ready') !== null);
    }
    const delBtn = w.document.querySelector('#mo-track-list button[data-voice-action="delete"]');
    check('bouton supprimer présent', !!delBtn);
    if (delBtn) {
        delBtn.dispatchEvent(new w.Event('click', { bubbles: true }));
        check('suppression → plus de piste ni de cue non manuelle',
            w.document.querySelectorAll('#mo-track-list .mo-track-row').length === 0 &&
            w.document.querySelectorAll('#mo-cue-list .mo-cue-row').length === 0);
    }

    /* Toutes les voix : narration scène 0 + 2 répliques scène 1 + narration
       scène 2… le plan de test a narration sc0 & sc2, 2 répliques sc1. */
    const allRes = await App5.generateVoiceAll();
    check('toutes les voix : 4 segments générés et prêts',
        Array.isArray(allRes) && allRes.length === 4 &&
        allRes.every(t => t.status === 'ready'),
        allRes && allRes.length + ':' + allRes.map(t => t.status).join(','));
    check('scènes suivantes re-layoutées (durées audio)',
        App5.state.plan.scenes.every(s => s.durationSource === 'audio'),
        App5.state.plan.scenes.map(s => s.durationSource).join(','));

    /* Échec visible dans l’UI : narration en erreur. */
    App5.selectScene(0);
    App5.state.plan.scenes[0].narration = 'erreur dans l’interface';
    const uiFail = await App5.generateVoiceScene();
    check('UI : échec affiché (statut error sur la piste)',
        uiFail[0].status === 'error' &&
        w.document.querySelector('#mo-track-list .mo-status-error') !== null);
    check('UI : avertissement « en erreur » dans le statut',
        /erreur/.test(w.document.getElementById('mo-voice-status').textContent),
        w.document.getElementById('mo-voice-status').textContent);
    App5.state.plan.scenes[0].narration = 'Noah arpente les rues de la ville, plein d idées en tête.';

    /* ── Journal propre : jamais de détails techniques (Sprint 7) ── */
    const vsSrc = fs.readFileSync(path.join(MOTION_DIR, 'audio', 'voice-service.js'), 'utf8');
    check('Piper : import résolu depuis document.baseURI',
        /import\(new URL\('\.\/vendor\/piper\/piper-tts-web\.js',\s*document\.baseURI\)\.href\)/.test(vsSrc));
    check('Piper : aucun import relatif audio/vendor',
        vsSrc.indexOf("import('./vendor/piper/") === -1 &&
        vsSrc.indexOf('audio/vendor') === -1);
    check('Piper : messages d\'erreur sans concaténation e.message',
        vsSrc.indexOf('+ e.message') === -1);

    /* URL/chemins/ extensions : jamais dans le journal ni en infobulle. */
    App5.setError(new Error('Failed to fetch dynamically imported module: ' +
        'https://lsv.test/motion/audio/vendor/piper/piper-tts-web.js'));
    const errLine1 = w.document.querySelector('#mo-log .mo-log-line.error');
    check('journal : URL technique masquée (fallback français)',
        errLine1 && !/https?:|\.js|vendor|motion\//.test(errLine1.textContent) &&
        /Erreur technique|console/.test(errLine1.textContent),
        errLine1 && errLine1.textContent);
    App5.setError(new Error('Sauvegarde indisponible (localStorage)'));
    const errLine2 = w.document.querySelector('#mo-log .mo-log-line.error');
    check('journal : message français d\'origine conservé',
        errLine2 && /localStorage/.test(errLine2.textContent),
        errLine2 && errLine2.textContent);

    const badTr = (App5.state.plan.audio.tracks || [])
        .filter(t => t && t.status === 'error')[0];
    check('piste en erreur présente pour l\'infobulle', !!badTr);
    if (badTr) {
        badTr.error = 'Failed to fetch dynamically imported module: ' +
            'https://lsv.test/motion/audio/vendor/piper/piper-tts-web.js';
        App5.renderVoice();
        const durEl = w.document.querySelector('#mo-track-list .mo-track-dur[title]');
        check('infobulle piste : détails techniques masqués',
            durEl && !/https?:|\.js|vendor|motion\//.test(durEl.title),
            durEl && durEl.title);
    }

    check('zéro erreur console après la section 12', page.errors.length === 0,
        page.errors.join(' | '));

    /* ══════════════════════════════════════════════════════════════════════
       13. EXPORT VIDÉO (Sprint 6)
       ═══════════════════════════════════════════════════════════════════ */
    console.log('\n=== 13. EXPORT VIDÉO (Sprint 6) ===');
    const Cap = M.Capability;
    const Exporter = M.Exporter;
    const plan13 = M.Director.normalize(fixtureRaw(), null);
    const stage13 = { slots: () => [], tl: () => null, show: () => {} };

    /* ── Capability : honnête sous jsdom (patron Studio) ── */
    Cap.reset();
    const caps = Cap.detect();
    check('capability : détection sans exception sous jsdom',
        caps && typeof caps === 'object');
    check('capability : capture canvas absente ici', caps.canvasCapture === false);
    check('capability : aucun mime d’enregistrement sous jsdom',
        caps.bestMime === null && caps.bestExt === null && caps.recordingMimes.length === 0);
    check('capability : non exportable sous jsdom', caps.supported === false);
    check('capability : bloquant français sans jargon',
        caps.blockers.length > 0 && /canvas|dessin/.test(caps.blockers[0]) &&
        !/undefined|TypeError|http|Error:/.test(caps.blockers[0]), caps.blockers[0]);
    check('capability : avertissement d’enregistrement honnête',
        caps.warnings.some(x => /enregistrement/.test(x)), caps.warnings.join(' | '));
    check('capability : summary() honnête',
        Cap.summary().exportable === false && Cap.summary().format === 'export indisponible');
    check('capability : candidats MP4 d’abord, extension = conteneur réel',
        Cap.MIME_CANDIDATES[0].ext === 'mp4' &&
        Cap.MIME_CANDIDATES.every(c => c.ext === c.mime.split(';')[0].split('/')[1]));

    /* ── Faux navigateur capable : stubs MediaRecorder + captureStream ── */
    const origMR = w.MediaRecorder;
    function FakeMR() {}
    FakeMR.isTypeSupported = m => /mp4/.test(m);
    w.MediaRecorder = FakeMR;
    w.HTMLCanvasElement.prototype.captureStream = function () {
        return { getVideoTracks: () => [], getAudioTracks: () => [], getTracks: () => [] };
    };
    Cap.reset();
    const caps2 = Cap.detect();
    check('capability : exportable dès que le navigateur le sait (MP4)',
        caps2.canvasCapture === true && caps2.bestExt === 'mp4' &&
        caps2.supported === true, caps2.bestLabel);
    check('capability : aucun avertissement WebM quand le MP4 est là',
        !caps2.warnings.some(x => /WebM/.test(x)));
    check('preflight : OK sur navigateur capable + plan valide',
        Exporter.preflight(plan13, stage13) === null,
        Exporter.preflight(plan13, stage13));
    FakeMR.isTypeSupported = m => /webm/.test(m);
    Cap.reset();
    const caps3 = Cap.detect();
    check('capability : repli WebM assumé (jamais de faux renommage)',
        caps3.bestExt === 'webm' && caps3.warnings.some(x => /WebM/.test(x)));
    FakeMR.isTypeSupported = () => false;
    Cap.reset();
    const caps4 = Cap.detect();
    check('capability : aucun mime → export désactivé, message honnête',
        caps4.bestMime === null && caps4.supported === false &&
        caps4.warnings.some(x => /enregistrement/.test(x)));

    /* ── preflight sous jsdom réel (après restauration) ── */
    if (origMR === undefined) delete w.MediaRecorder;
    else w.MediaRecorder = origMR;
    delete w.HTMLCanvasElement.prototype.captureStream;
    Cap.reset();
    check('preflight : aucun plan → message français',
        /Aucun plan/.test(Exporter.preflight(null, stage13)));
    check('preflight : plan sans scène refusé',
        /Aucun plan/.test(Exporter.preflight({ name: 'x', scenes: [] }, stage13)));
    check('preflight : aperçu absent → message recharge',
        /aperçu|recharge/i.test(Exporter.preflight(plan13, null)));
    check('preflight : navigateur incapable → message dessin',
        /dessin/.test(Exporter.preflight(plan13, stage13)),
        Exporter.preflight(plan13, stage13));

    /* ── export : refus propre, aucune simulation ── */
    const er13 = await Exporter.export(plan13, null, stage13);
    check('export : refusé proprement sous jsdom (aucune exception)',
        er13 && er13.ok === false && /dessin|enregistrement/.test(er13.error || ''),
        er13 && er13.error);
    check('export : isRunning reste faux après échec', Exporter.isRunning() === false);
    check('export : annulation avant lancement sans effet',
        (Exporter.cancel(), true));
    check('export : durée du plan calculée', Exporter.durationOf(plan13) > 0 &&
        Exporter.durationOf(null) === 0);
    check('export : résolution par défaut du plan',
        Exporter.resolutionOf(plan13).w === 1080 && Exporter.resolutionOf(plan13).h === 1920);
    check('export : résolution bornée au Full HD (3840×2160 → 1920×1080)',
        (() => {
            const r = Exporter.resolutionOf({ direction: { resolution: { w: 3840, h: 2160 } } });
            return r.w === 1920 && r.h === 1080;
        })());
    check('export : débit borné (élevé ≈ 0,12 bit/pixel/image)',
        Exporter.bitrateFor({ w: 1080, h: 1920 }, 30, 'high') === 7464960 &&
        Exporter.bitrateFor({ w: 1080, h: 1920 }, 30, 'low') === 1866240);

    /* Canvas 2D absent (jsdom) avec capacités faussées : échec honnête. */
    FakeMR.isTypeSupported = () => true;
    w.MediaRecorder = FakeMR;
    w.HTMLCanvasElement.prototype.captureStream = function () {
        return { getVideoTracks: () => [], getAudioTracks: () => [], getTracks: () => [] };
    };
    Cap.reset();
    const er13b = await Exporter.export(plan13, null, stage13);
    check('export : canvas 2D absent → échec honnête, jamais d’exception',
        er13b && er13b.ok === false && /Canvas/.test(er13b.error || ''),
        er13b && er13b.error);
    check('export : isRunning faux après échec canvas', Exporter.isRunning() === false);
    if (origMR === undefined) delete w.MediaRecorder;
    else w.MediaRecorder = origMR;
    delete w.HTMLCanvasElement.prototype.captureStream;
    Cap.reset();

    /* ── svg-to-canvas : logique pure ── */
    const SVGC = M.SVGToCanvas;
    const segs13 = [
        { index: 0, start: 0, end: 4, duration: 4 },
        { index: 1, start: 4, end: 9, duration: 5 }
    ];
    check('svg-to-canvas : scène à l’instant t (bornes)',
        SVGC.sceneIndexAt(segs13, 0) === 0 && SVGC.sceneIndexAt(segs13, 3.9) === 0 &&
        SVGC.sceneIndexAt(segs13, 4) === 1 && SVGC.sceneIndexAt(segs13, 9) === 1 &&
        SVGC.sceneIndexAt(segs13, -5) === 0 && SVGC.sceneIndexAt([], 1) === -1);
    check('svg-to-canvas : parseTransform matrice GSAP',
        SVGC.parseTransform('matrix(1, 0, 0, 1, 50, 25)').join(',') === '1,0,0,1,50,25');
    check('svg-to-canvas : parseTransform vide/none/illisible → identité',
        SVGC.parseTransform('').join(',') === '1,0,0,1,0,0' &&
        SVGC.parseTransform('none').join(',') === '1,0,0,1,0,0' &&
        SVGC.parseTransform('rotate(45deg)').join(',') === '1,0,0,1,0,0');
    const boxFull = SVGC.contain(1080, 1920, 1080, 1920);
    check('svg-to-canvas : plein cadre à taille identique',
        boxFull.dx === 0 && boxFull.dy === 0 && boxFull.dw === 1080 && boxFull.dh === 1920);
    const boxWide = SVGC.contain(1920, 1080, 1080, 1920);
    check('svg-to-canvas : letterbox (16:9 dans 9:16)',
        Math.abs(boxWide.dw - 1080) < 0.01 && boxWide.dy > 0 && Math.abs(boxWide.dx) < 0.01,
        JSON.stringify(boxWide));
    const calls13 = [];
    const mockCtx = {
        save() { calls13.push('save'); },
        setTransform() { calls13.push(['setTransform'].concat([].slice.call(arguments))); },
        drawImage() { calls13.push(['drawImage'].concat([].slice.call(arguments).slice(1))); },
        restore() { calls13.push('restore'); }
    };
    check('svg-to-canvas : drawFrame appelle le ctx (mock, pas de canvas réel)',
        SVGC.drawFrame(mockCtx, { fake: true }, boxFull, [1, 0, 0, 1, 10, 20]) === true &&
        calls13[0] === 'save' &&
        calls13[1].join(',') === 'setTransform,1,0,0,1,10,20' &&
        calls13[2][0] === 'drawImage' &&
        calls13[calls13.length - 1] === 'restore');
    const sceneCue = { subtitleCues: [{ id: 'c1', start: 1, end: 3, text: 'Bonjour' }] };
    check('svg-to-canvas : cueAt dans la fenêtre',
        SVGC.cueAt(sceneCue, 2) && SVGC.cueAt(sceneCue, 2).text === 'Bonjour');
    check('svg-to-canvas : cueAt hors fenêtre / bornes',
        SVGC.cueAt(sceneCue, 0.5) === null && SVGC.cueAt(sceneCue, 3) === null &&
        SVGC.cueAt(sceneCue, 4) === null && SVGC.cueAt(null, 1) === null);

    /* ── Mixeur : bus d'export honnête sous jsdom ── */
    check('mixer : connectExport sans AudioContext → null (aucune exception)',
        M.AudioMixer.connectExport() === null);
    check('mixer : disconnectExport sans effet sous jsdom',
        (M.AudioMixer.disconnectExport(), true));

    /* v3.34.9 : un nœud par élément. Régénération = nouvel <audio> : il doit
       être branché (sinon export silencieux) et l'ancien retiré du graphe. */
    {
        const made = [];
        function FakeCtx() { this.state = 'running'; this.destination = {}; }
        FakeCtx.prototype.createMediaElementSource = function (el) {
            const n = { el: el, disconnected: false, connect() {}, disconnect() { this.disconnected = true; } };
            made.push(n);
            return n;
        };
        FakeCtx.prototype.createGain = function () {
            return { gain: { value: 1, setTargetAtTime() {} }, connect() {}, disconnect() {} };
        };
        const saved = { AC: w.AudioContext, ctx: M.AudioMixer.ctx, sup: M.AudioMixer._supported, dest: M.AudioMixer._dest };
        w.AudioContext = FakeCtx;
        M.AudioMixer.ctx = null; M.AudioMixer._supported = null; M.AudioMixer._dest = null;
        M.AudioMixer._nodes.clear();
        const elA = { tagName: 'AUDIO' }, elB = { tagName: 'AUDIO' };
        const gA = M.AudioMixer.attach(elA, 'mx_t1');
        const gA2 = M.AudioMixer.attach(elA, 'mx_t1');
        check('mixer : même élément → nœud réutilisé (une seule source)',
            gA && gA === gA2 && made.length === 1, made.length);
        const gB = M.AudioMixer.attach(elB, 'mx_t1');
        check('mixer : nouvel élément pour la même piste → nouvelle source branchée',
            !!gB && gB !== gA && made.length === 2 && made[1].el === elB);
        check('mixer : ancien nœud retiré du graphe', made[0].disconnected === true);
        M.AudioMixer.detachAll();
        w.AudioContext = saved.AC; M.AudioMixer.ctx = saved.ctx;
        M.AudioMixer._supported = saved.sup; M.AudioMixer._dest = saved.dest;
    }
    const exSrc32 = fs.readFileSync(path.join(MOTION_DIR, 'render', 'exporter.js'), 'utf8');
    const piperSrc34_10 = fs.readFileSync(path.join(MOTION_DIR, 'vendor', 'piper', 'piper-tts-web.js'), 'utf8');
    const motionHtml34_10 = fs.readFileSync(path.join(MOTION_DIR, 'index.html'), 'utf8');
    check('piper : miroir public lu en premier, Hugging Face en repli',
        /for \(const base of \[MODEL_MIRROR, HF_BASE\]\)/.test(piperSrc34_10));
    check('piper : CSP motion autorise le miroir r2.dev',
        /connect-src[^"]*https:\/\/\*\.r2\.dev/.test(motionHtml34_10));
    /* v3.34.10 : jeton à jour pour la passerelle (401 = session expirée). */
    const sessSrc34_10 = fs.readFileSync(path.join(MOTION_DIR, 'core', 'session.js'), 'utf8');
    const imgSrc34_10 = fs.readFileSync(path.join(MOTION_DIR, 'core', 'image-service.js'), 'utf8');
    const idxSrc34_10 = fs.readFileSync(path.join(MOTION_DIR, 'index.html'), 'utf8');
    check('session : module chargé avant director.js',
        idxSrc34_10.indexOf('./core/session.js') !== -1 &&
        idxSrc34_10.indexOf('./core/session.js') < idxSrc34_10.indexOf('./core/director.js'));
    check('session : renouvellement via refresh_token avant expiration (marge 60 s)',
        /grant_type=refresh_token/.test(sessSrc34_10) && /expires_at - now > MARGIN_S/.test(sessSrc34_10));
    check('session : écrit dans la clé lsv4_account sans effacer les autres champs',
        /Object\.assign\(\{\}, a, \{/.test(sessSrc34_10) && /lsv4_account/.test(sessSrc34_10));
    check('images : jeton à jour avant la requête média',
        /let token = await sessionReady\(\)/.test(imgSrc34_10));
    check('images : 401 → renouvellement puis UN nouvel essai',
        /res\.status === 401/.test(imgSrc34_10) && /M\.Session\.refresh\(\)/.test(imgSrc34_10) &&
        /res = await get\(fresh\)/.test(imgSrc34_10));
    /* v3.34.11 : nouvel essai unique sur 500/502/503 pour le plan. */
    const dirSrc34_11 = fs.readFileSync(path.join(MOTION_DIR, 'core', 'director.js'), 'utf8');
    const fpSrc34_11 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-plan.js'), 'utf8');
    check('plan : nouvel essai sur 500/502/503 (director + film-plan)',
        /RETRY_STATUS_34_11 = \[500, 502, 503\]/.test(dirSrc34_11) &&
        /fetchWithRetry\(\(\) => fetch\(base \+ '\/v1\/chat\/completions'/.test(dirSrc34_11) &&
        /RETRY_STATUS_34_11 = \[500, 502, 503\]/.test(fpSrc34_11) &&
        /fetchWithRetry\(\(\) => fetch\(base \+ '\/v1\/motion'/.test(fpSrc34_11));
    check('plan : un seul nouvel essai (pas de boucle)',
        /await doFetch\(\);\s*if \(res && RETRY_STATUS_34_11/.test(dirSrc34_11) &&
        !/while \(/.test(dirSrc34_11.slice(dirSrc34_11.indexOf('fetchWithRetry(doFetch)'), dirSrc34_11.indexOf('fetchWithRetry(doFetch)') + 400)));
    const vsSrc34_10 = fs.readFileSync(path.join(MOTION_DIR, 'audio', 'voice-service.js'), 'utf8');
    check('piper : une seule création de session par voix (pas de téléchargement en double)',
        /pendingSessions\.get\(voiceId\)/.test(vsSrc34_10));
    check('piper : délai global couvre chargement + synthèse',
        /VOICE_INIT_TIMEOUT_MS \+ VOICE_TIMEOUT_MS, 'La synthèse vocale/.test(fs.readFileSync(path.join(MOTION_DIR, 'audio', 'voice-service.js'), 'utf8')));
    check('export : élément recréé quand le BLOB change (régénération, même clé)',
        /entry\.blob !== blob/.test(exSrc32) && /AudioMixer\.detach\(track\.id\)/.test(exSrc32));

    /* ── Intégration : index.html + modules ── */
    const html6 = fs.readFileSync(MOTION_HTML, 'utf8');
    check('index : bouton « Exporter la vidéo » présent', /id="mo-export-video"/.test(html6));
    check('index : aucun badge de sprint', !/class="mo-badge"/.test(html6));
    const order6 = ['render/capability.js', 'render/svg-to-canvas.js',
        'render/exporter.js', 'ui/export-dialog.js', 'main.js']
        .map(s => html6.indexOf(s));
    check('index : scripts export chargés dans l’ordre avant main.js',
        order6.every(i => i >= 0) && order6.every((v, i) => i === 0 || v > order6[i - 1]),
        order6.join(','));
    check('export-dialog : module exposé et fermé',
        !!M.ExportDialog && typeof M.ExportDialog.open === 'function' &&
        M.ExportDialog.isOpen() === false);

    /* ── Boîte d'export dans l'UI (jsdom : preflight bloque, honnêtement) ── */
    const vidBtn = w.document.getElementById('mo-export-video');
    check('index : bouton export vidéo câblé', !!vidBtn);
    const opened13 = App5.videoExport();
    const dlg13 = w.document.getElementById('mo-export-dialog');
    check('dialog : ouverture depuis le bouton (plan de test)',
        opened13 === true && !!dlg13);
    check('dialog : résumé honnête « indisponible » sous jsdom',
        dlg13 && /indisponible/i.test(
            dlg13.querySelector('#mo-export-summary').textContent),
        dlg13 && dlg13.querySelector('#mo-export-summary').textContent);
    check('dialog : message de préflight français (aucun jargon)',
        dlg13 && /dessin/.test(dlg13.querySelector('#mo-export-message').textContent) &&
        !/undefined|TypeError/.test(dlg13.querySelector('#mo-export-message').textContent));
    check('dialog : démarrage désactivé tant que le navigateur ne peut pas exporter',
        dlg13 && dlg13.querySelector('#mo-export-start').disabled === true);
    check('dialog : double ouverture refusée', App5.videoExport() === false);
    if (dlg13) dlg13.querySelector('#mo-export-close').click();
    check('dialog : fermeture propre',
        w.document.getElementById('mo-export-dialog') === null &&
        M.ExportDialog.isOpen() === false);
    check('dialog : réouverture possible après fermeture',
        App5.videoExport() === true &&
        !!w.document.getElementById('mo-export-dialog'));
    if (M.ExportDialog.isOpen()) M.ExportDialog.close();

    /* ── Robustesse de l'export (v3.31) : jamais de refus silencieux ── */
    const expSrc = fs.readFileSync(path.join(MOTION_DIR, 'render', 'exporter.js'), 'utf8');
    check('export : démarrage enregistreur protégé (try/catch)',
        /try\s*\{\s*recorder\.start\(250\)/.test(expSrc) &&
        /démarrage enregistreur impossible/.test(expSrc));
    check('export : boucle de rendu rattrapée (fatal → arrêt propre)',
        /let fatal = null/.test(expSrc) && /Export interrompu \(erreur de rendu\)/.test(expSrc) &&
        /this\._running = false/.test(expSrc));
    const dlgSrc13 = fs.readFileSync(path.join(MOTION_DIR, 'ui', 'export-dialog.js'), 'utf8');
    check('export-dialog : appel Exporter.export encapsulé (try/catch)',
        /await M\.Exporter\.export/.test(dlgSrc13) &&
        /erreur inattendue/.test(dlgSrc13) &&
        /silencieuses dans le fichier/.test(dlgSrc13));
    const origRunning = M.Exporter.isRunning;
    M.Exporter.isRunning = () => true;
    const blocked13 = App5.videoExport();
    M.Exporter.isRunning = origRunning;
    check('export : en cours déjà actif → refus visible (pas un clic muet)',
        blocked13 === false &&
        /déjà en cours/.test(w.document.getElementById('mo-log').textContent),
        w.document.getElementById('mo-log').textContent.slice(-160));

    check('zéro erreur console après la section 13', page.errors.length === 0,
        page.errors.join(' | '));

    /* ══════════════════════════════════════════════════════════════════════
       14. ATELIER DE CRÉATION (Sprint 7a)
       ═════════════════════════════════════════════════════════════════════ */
    console.log('\n=== 14. ATELIER DE CRÉATION (Sprint 7a) ===');

    ['mo-tone', 'mo-scenes', 'mo-voice-pick'].forEach(id =>
        check('atelier : champ présent : ' + id, !!w.document.getElementById(id)));

    const vp14 = w.document.getElementById('mo-voice-pick');
    check('atelier : voix = auto + les 3 voix Piper (source VoiceService)',
        vp14 && vp14.options.length === 1 + VS.VOICES.length &&
        vp14.options[0].value === 'auto' &&
        VS.VOICES.every(v => Array.prototype.some.call(vp14.options,
            o => o.value === v.voiceId)),
        vp14 && vp14.options.length);

    /* directionFromForm → ton + nombre de scènes. */
    w.document.getElementById('mo-tone').value = 'comique';
    w.document.getElementById('mo-scenes').value = '8';
    const dir14 = App5.directionFromForm();
    check('atelier : directionFromForm lit ton + scènes',
        dir14.tone === 'comique' && dir14.scenesTarget === 8,
        dir14.tone + '/' + dir14.scenesTarget);

    /* Prompt du Directeur : ton et cible transmis à l'IA. */
    const pr14 = M.Director.promptFor('test atelier', dir14);
    check('atelier : prompt IA contient ton et nombre de scènes',
        /- ton : comique/.test(pr14) && /- nombre de scènes : 8/.test(pr14),
        pr14.split('\n').filter(l => /ton|scènes/.test(l)).join(' | '));

    /* normalize : cible propagée et bornée, défaut 0 (libre). */
    const np14 = M.Director.normalize(fixtureRaw(), { scenesTarget: 6, tone: 'serieux' });
    check('atelier : normalize propage scenesTarget + tone',
        np14.direction.scenesTarget === 6 && np14.direction.tone === 'serieux');
    check('atelier : scenesTarget défaut = 0 (libre) + audio.defaultAudio',
        M.Director.normalize(fixtureRaw(), null).direction.scenesTarget === 0 &&
        np14.audio.voiceDefault === 'auto');

    /* Rétrocompatibilité : anciens plans sans voiceDefault. */
    check('atelier : ensureProject ajoute voiceDefault auto',
        M.Schema.ensureProject({ name: 'x', audio: { tracks: [] } })
            .audio.voiceDefault === 'auto');

    /* Voix : résolution narrateur / répliques. */
    const plan14 = M.Director.normalize(fixtureRaw(), null);
    check('atelier : narrateur auto → voix féminine',
        M.Narrator.narratorVoice(plan14).gender === 'female');
    plan14.audio.voiceDefault = 'fr_FR-tom-medium';
    check('atelier : narrateur avec voix choisie → voiceId',
        M.Narrator.narratorVoice(plan14).voiceId === 'fr_FR-tom-medium');
    const char14 = plan14.characters[0];
    check('atelier : réplique avec voix choisie → voiceId global',
        M.Dialogue.voiceOfCharacter(plan14, char14.id).voiceId === 'fr_FR-tom-medium');
    char14.voice.voiceId = 'fr_FR-gilles-low';
    check('atelier : voix explicite du personnage prioritaire',
        M.Dialogue.voiceOfCharacter(plan14, char14.id).voiceId === 'fr_FR-gilles-low');
    char14.voice.voiceId = '';
    plan14.audio.voiceDefault = 'auto';
    const vAuto14 = M.Dialogue.voiceOfCharacter(plan14, char14.id);
    check('atelier : retour auto → genre du personnage',
        vAuto14.gender === 'male' && !vAuto14.voiceId, JSON.stringify(vAuto14));

    /* UI : changement de voix → plan, puis rechargement cohérent. */
    vp14.value = 'fr_FR-siwis-medium';
    vp14.dispatchEvent(new w.Event('change', { bubbles: true }));
    check('atelier : sélecteur de voix → plan.audio.voiceDefault',
        App5.state.plan.audio.voiceDefault === 'fr_FR-siwis-medium',
        App5.state.plan.audio.voiceDefault);
    loadPagePlan();
    check('atelier : plan rechargé conserve la voix choisie',
        App5.state.plan.audio.voiceDefault === 'fr_FR-siwis-medium' &&
        vp14.value === 'fr_FR-siwis-medium',
        App5.state.plan.audio.voiceDefault + '/' + vp14.value);
    check('atelier : plan reprend ton + scènes du formulaire',
        App5.state.plan.direction.tone === 'comique' &&
        App5.state.plan.direction.scenesTarget === 8,
        App5.state.plan.direction.tone + '/' + App5.state.plan.direction.scenesTarget);

    /* Retour à l'état neutre (sélecteur + plan) pour la suite. */
    vp14.value = 'auto';
    vp14.dispatchEvent(new w.Event('change', { bubbles: true }));
    w.document.getElementById('mo-tone').value = '';
    w.document.getElementById('mo-scenes').value = '0';

    check('zéro erreur console après la section 14', page.errors.length === 0,
        page.errors.join(' | '));

    /* ══════════════════════════════════════════════════════════════════════
       15. RENDU (Sprint 7b) : stepper, théâtre, compte à rebours
       ═════════════════════════════════════════════════════════════════════ */
    console.log('\n=== 15. RENDU (Sprint 7b) ===');

    const html15 = fs.readFileSync(MOTION_HTML, 'utf8');
    check('rendu : stepper + théâtre + rebours dans la page',
        /id="mo-stepper"/.test(html15) && /id="mo-theater"/.test(html15) &&
        /id="mo-countdown-toggle"/.test(html15));

    /* ── Stepper Idée → Plan → Voix → Export ── */
    const st15 = w.document.getElementById('mo-stepper');
    check('rendu : stepper présent (4 étapes)',
        !!st15 && st15.querySelectorAll('.mo-step').length === 4);
    const stepIdee15 = st15.querySelector('[data-step="idee"]');
    const stepPlan15 = st15.querySelector('[data-step="plan"]');
    check('rendu : Plan faite (plan chargé) + Idée active au démarrage',
        stepPlan15.classList.contains('is-done') &&
        stepIdee15.classList.contains('is-active'));
    const idea15 = w.document.getElementById('mo-idea');
    idea15.value = 'Une idée de test pour le stepper.';
    idea15.dispatchEvent(new w.Event('input', { bubbles: true }));
    check('rendu : saisie de l\'idée → étape Idée faite',
        stepIdee15.classList.contains('is-done'));
    const vr15 = await App5.generateVoiceScene();
    check('rendu : voix prête → étape Voix faite',
        Array.isArray(vr15) && vr15.length >= 1 &&
        vr15.every(t => t.status === 'ready') &&
        st15.querySelector('[data-step="voix"]').classList.contains('is-done'),
        vr15 && vr15.map(t => t.status).join(','));
    w.document.dispatchEvent(new w.CustomEvent('motion_export_done'));
    check('rendu : événement export → étape Export faite',
        st15.querySelector('[data-step="export"]').classList.contains('is-done'));

    /* ── Mode théâtre : honnête sous jsdom ── */
    const th15 = w.document.getElementById('mo-theater');
    check('rendu : bouton théâtre présent', !!th15);
    if (th15) th15.dispatchEvent(new w.Event('click', { bubbles: true }));
    const errLines15 = Array.from(w.document.querySelectorAll('#mo-log .mo-log-line'))
        .filter(l => l.classList.contains('error'));
    check('rendu : plein écran refusé proprement (message français)',
        errLines15.some(l => /Plein écran indisponible/.test(l.textContent)),
        errLines15[0] && errLines15[0].textContent);

    /* ── Compte à rebours 3-2-1 ── */
    const cd15 = w.document.getElementById('mo-countdown-toggle');
    check('rendu : case Rebours présente et hors par défaut',
        !!cd15 && cd15.checked === false);
    cd15.checked = true;
    const play15 = w.document.getElementById('mo-play');
    const stop15 = w.document.getElementById('mo-stop');
    play15.dispatchEvent(new w.Event('click', { bubbles: true }));
    const ov15 = w.document.getElementById('mo-countdown-overlay');
    check('rendu : lecture avec rebours → 3 affiché, lecture retenue',
        !!ov15 && ov15.textContent === '3' && App5.state.tl.playing === false);
    stop15.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('rendu : stop pendant le rebours → overlay supprimé, pas de lecture',
        !w.document.getElementById('mo-countdown-overlay') &&
        App5.state.tl.playing === false);
    play15.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('rendu : rebours relancé au clic lecture',
        !!w.document.getElementById('mo-countdown-overlay'));
    await new Promise(r => setTimeout(r, 3600));
    check('rendu : après 3-2-1 la lecture démarre vraiment',
        App5.state.tl.playing === true &&
        !w.document.getElementById('mo-countdown-overlay'),
        'playing=' + App5.state.tl.playing);
    stop15.dispatchEvent(new w.Event('click', { bubbles: true }));
    cd15.checked = false;

    /* ── Habillage ── */
    const css15 = fs.readFileSync(path.join(MOTION_DIR, 'motion.css'), 'utf8');
    check('rendu : styles théâtre, rebours et stepper présents',
        /\.mo-countdown\s*\{/.test(css15) && /\.mo-stepper\s*\{/.test(css15) &&
        /\.mo-stage:fullscreen/.test(css15));
    check('rendu : mouvement réduit respecté',
        /prefers-reduced-motion/.test(css15));
    check('zéro erreur console après la section 15', page.errors.length === 0,
        page.errors.join(' | '));

    /* ══════════════════════════════════════════════════════════════════════
       16. VOIX OFF EN APERÇU + SOUS-TITRES (Sprint 8)
       ═════════════════════════════════════════════════════════════════════ */
    console.log('\n=== 16. VOIX OFF EN APERÇU + SOUS-TITRES (Sprint 8) ===');

    const html16 = fs.readFileSync(MOTION_HTML, 'utf8');
    const css16 = fs.readFileSync(path.join(MOTION_DIR, 'motion.css'), 'utf8');
    const subTag16 = (html16.match(/<div class="mo-sub-overlay"[^>]*>/) || [''])[0];
    check('aperçu : overlay sous-titres présent et masqué au démarrage',
        /id="mo-sub-overlay"/.test(subTag16) && /\shidden/.test(subTag16), subTag16);
    check('aperçu : script preview-player après subtitles.js, avant main.js',
        src.indexOf('./audio/preview-player.js') > src.indexOf('./audio/subtitles.js') &&
        src.indexOf('./audio/preview-player.js') < src.indexOf('./main.js'));
    check('aperçu : habillage overlay, mot à mot et mouvement réduit',
        /\.mo-sub-overlay\s*\{/.test(css16) && /\.mo-sub-word\.is-on/.test(css16) &&
        /prefers-reduced-motion/.test(css16));
    check('aperçu : module M.PreviewAudio exposé (bind/sync/entries)',
        !!(M.PreviewAudio && typeof M.PreviewAudio.bind === 'function' &&
            typeof M.PreviewAudio.sync === 'function' &&
            typeof M.PreviewAudio.entries === 'function'));

    const ov16 = w.document.getElementById('mo-sub-overlay');
    check('aperçu : overlay monté dans le stage',
        !!ov16 && ov16.parentNode === w.document.getElementById('mo-stage'));

    /* Scène voilée : la génération de la section 15 a nourri la scène 0. */
    const PA16 = M.PreviewAudio;
    const tl16 = App5.state.tl;
    const plan16 = App5.state.plan;
    const segs16 = tl16.segments;
    const idx16 = plan16.scenes.findIndex(s =>
        Array.isArray(s.subtitleCues) && s.subtitleCues.length > 0 &&
        plan16.audio.tracks.some(t => t.sceneId === s.id && t.status === 'ready'));
    const scene16 = idx16 >= 0 ? plan16.scenes[idx16] : null;
    const tracks16 = scene16 ? plan16.audio.tracks.filter(t =>
        t.sceneId === scene16.id && t.status === 'ready' && t.blobKey) : [];
    const cue16 = scene16 && scene16.subtitleCues.length ?
        scene16.subtitleCues[0] : null;
    check('aperçu : scène voilée repérée (cues + piste prête en cache)',
        !!scene16 && !!cue16 && tracks16.length >= 1 &&
        tracks16.every(t => !!M.AudioCache.get(t.blobKey)),
        'scène=' + (idx16 + 1) + ' pistes=' + tracks16.length +
        ' cues=' + (scene16 ? scene16.subtitleCues.length : 0));

    if (scene16 && cue16 && tracks16.length) {
        /* ── Sous-titres : cue active + surlignage mot à mot ── */
        tl16.seek(segs16[idx16].start + cue16.start + 0.02);
        const words16 = cue16.text.trim().split(/\s+/);
        check('aperçu : cue active affichée sur le stage (sans lecture)',
            ov16.hidden === false &&
            ov16.querySelectorAll('.mo-sub-word').length === words16.length,
            ov16.textContent);
        check('aperçu : exactement un mot surligné',
            ov16.querySelectorAll('.mo-sub-word.is-on').length === 1);
        tl16.seek(segs16[idx16].start + cue16.start + 0.001);
        const idxA16 = Array.from(ov16.querySelectorAll('.mo-sub-word'))
            .findIndex(s => s.classList.contains('is-on'));
        tl16.seek(segs16[idx16].start + cue16.end - 0.001);
        const idxB16 = Array.from(ov16.querySelectorAll('.mo-sub-word'))
            .findIndex(s => s.classList.contains('is-on'));
        check('aperçu : surlignage progressif (début → fin de la cue)',
            idxA16 === 0 && idxB16 === words16.length - 1,
            'A=' + idxA16 + ' B=' + idxB16 + '/' + words16.length);
        tl16.seek(segs16[idx16].end + 0.01);
        check('aperçu : hors cue → overlay masqué', ov16.hidden === true);
        plan16.subtitles.enabled = false;
        tl16.seek(segs16[idx16].start + cue16.start + 0.02);
        check('aperçu : sous-titres désactivés → overlay masqué',
            ov16.hidden === true);
        plan16.subtitles.enabled = true;
        tl16.seek(segs16[idx16].start + cue16.start + 0.03);
        check('aperçu : sous-titres réactivés → overlay revenu',
            ov16.hidden === false);

        /* ── Voix off : double d'élément <audio> (jsdom n'a ni play ni
            createObjectURL — même garde que voice-service) ── */
        const origAudio16 = w.Audio;
        const origCreate16 = w.URL.createObjectURL;
        const origRevoke16 = w.URL.revokeObjectURL;
        function FakeAudio16(url) {
            this.url = url;
            this.src = url || '';
            this.preload = '';
            this.paused = true;
            this.currentTime = 0;
            this.volume = 1;
        }
        FakeAudio16.prototype.play = function () {
            this.paused = false;
            return Promise.resolve();
        };
        FakeAudio16.prototype.pause = function () { this.paused = true; };
        w.Audio = FakeAudio16;
        w.URL.createObjectURL = function () { return 'blob:preview-16'; };
        w.URL.revokeObjectURL = function () {};

        tl16.seek(segs16[idx16].start);
        tl16.play();
        const act16 = PA16.entries().filter(e => !e.paused)[0];
        check('aperçu : lecture → piste de la scène poolée et en lecture',
            !!act16 && tracks16.some(t => t.id === act16.id),
            JSON.stringify(PA16.entries()));
        const trackAct16 = act16 ? tracks16.filter(t => t.id === act16.id)[0] : null;
        const expVol16 = trackAct16 ? M.AudioMixer.levelFor(trackAct16, 0,
            { masterVolume: plan16.audio.masterVolume }) : -1;
        check('aperçu : volume = levelFor (master inclus), borné 0..1',
            !!trackAct16 && act16.volume >= 0 && act16.volume <= 1 &&
            Math.abs(act16.volume - Math.max(0, Math.min(1, expVol16))) < 0.0001,
            'vol=' + act16.volume + ' exp=' + expVol16);

        /* Scène suivante sans voix : tout s'arrête ; retour : reprise. */
        const other16 = idx16 === 0 ? 1 : 0;
        tl16.seek(segs16[other16].start + 0.05);
        check('aperçu : scène sans voix → plus aucun élément en lecture',
            PA16.entries().length > 0 &&
            PA16.entries().every(e => e.paused),
            JSON.stringify(PA16.entries()));
        tl16.seek(segs16[idx16].start + 0.001);
        check('aperçu : retour scène voilée → reprise en lecture',
            PA16.entries().some(e => !e.paused));

        /* ── Export en cours : l'aperçu reste muet ── */
        const origBusy16 = M.Exporter.isRunning;
        M.Exporter.isRunning = function () { return true; };
        tl16.seek(segs16[idx16].start + cue16.start + 0.02);
        check('aperçu : export en cours → voix coupée + sous-titres masqués',
            PA16.entries().every(e => e.paused) && ov16.hidden === true);
        M.Exporter.isRunning = origBusy16;
        tl16.seek(segs16[idx16].start + cue16.start + 0.04);
        check('aperçu : export terminé → voix et sous-titres revenus',
            PA16.entries().some(e => !e.paused) && ov16.hidden === false);

        /* ── Édition : buildSlots réinsère l'overlay, rebind auto ── */
        const okMut16 = App5.mutate('test réinsertion sous-titres', function () {});
        const tl16b = App5.state.tl;
        tl16b.seek(segs16[idx16].start + cue16.start + 0.05);
        check('aperçu : après édition → timeline liée + overlay réinséré',
            okMut16 && tl16b !== tl16 && ov16.hidden === false &&
            ov16 === w.document.getElementById('mo-stage').lastElementChild,
            'ok=' + okMut16 + ' nouveauTl=' + (tl16b !== tl16));
        tl16b.stop();
        check('aperçu : stop → temps 0 et aucun élément en lecture',
            tl16b.time === 0 && PA16.entries().every(e => e.paused));

        PA16.destroy();
        w.Audio = origAudio16;
        if (origCreate16) w.URL.createObjectURL = origCreate16;
        else delete w.URL.createObjectURL;
        if (origRevoke16) w.URL.revokeObjectURL = origRevoke16;
        else delete w.URL.revokeObjectURL;
    } else {
        check('aperçu : scène voilée repérée (comportement)', false,
            'idx=' + idx16);
    }

    check('zéro erreur console après la section 16', page.errors.length === 0,
        page.errors.join(' | '));

    /* ══════════════════════════════════════════════════════════════════════
       17. INTERFACE REPLIABLE (Sprint 8) : topbar + cartes
       ═════════════════════════════════════════════════════════════════════ */
    console.log('\n=== 17. INTERFACE REPLIABLE (Sprint 8) ===');

    const html17 = fs.readFileSync(MOTION_HTML, 'utf8');
    check('repli : topbar extra + bascule présents dans la page',
        /id="mo-topbar-extra"/.test(html17) && /id="mo-topbar-toggle"/.test(html17));
    const extra17 = w.document.getElementById('mo-topbar-extra');
    const tog17 = w.document.getElementById('mo-topbar-toggle');
    const vid17 = w.document.getElementById('mo-export-video');
    check('repli : « Exporter la vidéo » hors du groupe repliable',
        !!vid17 && !!extra17 && !extra17.contains(vid17));
    const th17 = w.document.getElementById('mo-theater');
    check('topbar : ordre maquette Exporter → plein écran → bascule → menu',
        !!vid17 && !!th17 && !!tog17 && !!extra17 &&
        (vid17.compareDocumentPosition(th17) & w.Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
        (th17.compareDocumentPosition(tog17) & w.Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
        (tog17.compareDocumentPosition(extra17) & w.Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    check('topbar : théâtre dans le groupe de droite, plus dans la barre de scène',
        !!th17 && !!th17.closest('.mo-topbar-right') &&
        !w.document.querySelector('.mo-stage-bar #mo-theater'));
    check('repli : bascule AVANT le groupe extra (menu en surimpression)',
        !!tog17 && !!extra17 &&
        (tog17.compareDocumentPosition(extra17) & w.Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    check('repli : actions secondaires regroupées (sauvegarde/projets/vidéos)',
        !!extra17 && ['mo-save', 'mo-projects', 'mo-films']
            .every(id => !!extra17.querySelector('#' + id)));
    check('repli : groupe FERMÉ par défaut, bascule cohérente',
        !!tog17 && extra17.hasAttribute('hidden') &&
        tog17.getAttribute('aria-expanded') === 'false');
    tog17.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('repli : clic bascule → actions affichées + état enregistré',
        !extra17.hasAttribute('hidden') &&
        tog17.getAttribute('aria-expanded') === 'true' &&
        w.localStorage.getItem('lsv-motion-topbar') === '1');
    tog17.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('repli : second clic → actions masquées',
        extra17.hasAttribute('hidden') &&
        w.localStorage.getItem('lsv-motion-topbar') === '0');

    /* ── Menu en surimpression : clic extérieur → refermé (v3.31) ── */
    tog17.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('repli : menu ouvert avant le test d’ouverture extérieure',
        !extra17.hasAttribute('hidden'));
    w.document.body.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('repli : clic à l’extérieur → menu refermé + état mémorisé',
        extra17.hasAttribute('hidden') &&
        tog17.getAttribute('aria-expanded') === 'false' &&
        w.localStorage.getItem('lsv-motion-topbar') === '0');

    /* ── Cartes : un repli par titre, secondaires repliés par défaut ── */
    const cards17 = Array.from(w.document.querySelectorAll('.mo-card'))
        .filter(c => c.id !== 'mo-plan-card');
    const folds17 = w.document.querySelectorAll('.mo-card-fold');
    check('repli : un bouton de repli par carte (sauf Plan de production)',
        folds17.length === cards17.length && folds17.length >= 5,
        folds17.length + '/' + cards17.length);
    const byId17 = id => w.document.getElementById(id);
    check('repli : ids des cartes (idées/scènes/journal) sans Personnages',
        !!byId17('mo-idea-card') && !!byId17('mo-scenes-card') &&
        !!byId17('mo-log-card') && !byId17('mo-chars-card'));
    /* Propriétés peut déjà avoir été auto-ouverte par un clic couche plus
       tôt (§ sélection) : comportement voulu — le défaut est vérifié sur la
       source, l'ouverture live dans le test d'auto-ouverture plus bas. */
    const mainSrc17 = fs.readFileSync(path.join(MOTION_DIR, 'main.js'), 'utf8');
    check('repli : défauts secondaires déclarés (Propriétés/Journal)',
        /FOLD_DEFAULT = \['mo-props-card', 'mo-log-card'\]/.test(mainSrc17) &&
        byId17('mo-log-card').classList.contains('mo-card-collapsed'));
    check('repli : cartes essentielles dépliées (idée/scènes/voix)',
        !byId17('mo-idea-card').classList.contains('mo-card-collapsed') &&
        !byId17('mo-scenes-card').classList.contains('mo-card-collapsed') &&
        !byId17('mo-voice-card').classList.contains('mo-card-collapsed'));

    /* ── Repli manuel + persistance ── */
    const sceneFold17 = byId17('mo-scenes-card').querySelector('.mo-card-fold');
    sceneFold17.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('repli : clic sur Scènes → repliée + mémorisée',
        byId17('mo-scenes-card').classList.contains('mo-card-collapsed') &&
        sceneFold17.getAttribute('aria-expanded') === 'false' &&
        /mo-scenes-card":true/.test(w.localStorage.getItem('lsv-motion-folds') || ''));
    sceneFold17.dispatchEvent(new w.Event('click', { bubbles: true }));
    check('repli : re-clic → dépliée',
        !byId17('mo-scenes-card').classList.contains('mo-card-collapsed') &&
        sceneFold17.getAttribute('aria-expanded') === 'true');

    /* ── Propriétés auto-ouvertes au clic sur une couche ── */
    const props17 = byId17('mo-props-card');
    const propsFold17 = props17.querySelector('.mo-card-fold');
    if (props17.classList.contains('mo-card-collapsed')) {
        check('repli : Propriétés repliée avant le clic couche', true);
    } else {
        /* Repli manuel (l'auto-ouverture live est testée juste après). */
        propsFold17.dispatchEvent(new w.Event('click', { bubbles: true }));
        check('repli : Propriétés repliée avant le clic couche',
            props17.classList.contains('mo-card-collapsed') &&
            propsFold17.getAttribute('aria-expanded') === 'false');
    }
    const layer17 = w.document.querySelector(
        '#mo-stage [data-layer]:not([data-layer="background"])');
    check('repli : couche cliquable présente sur le stage', !!layer17);
    if (layer17) {
        layer17.dispatchEvent(new w.Event('click', { bubbles: true }));
        check('repli : clic couche → Propriétés auto-ouverte',
            !props17.classList.contains('mo-card-collapsed') &&
            propsFold17.getAttribute('aria-expanded') === 'true');
    } else {
        check('repli : clic couche → Propriétés auto-ouverte', false, 'aucune couche');
    }

    /* ── Habillage ── */
    const css17 = fs.readFileSync(path.join(MOTION_DIR, 'motion.css'), 'utf8');
    check('repli : styles repli carte + groupe topbar présents',
        /\.mo-card-collapsed/.test(css17) && /\.mo-topbar-extra\[hidden\]/.test(css17) &&
        /prefers-reduced-motion/.test(css17));
    check('topbar : menu en surimpression (absolute) + groupe sans wrap (maquette)',
        /\.mo-topbar-extra\s*\{[^}]*position:\s*absolute/.test(css17) &&
        /\.mo-topbar-right\s*\{[^}]*flex-wrap:\s*nowrap/.test(css17));
    check('topbar : « Exporter la vidéo » largeur auto (jamais width:100%)',
        /#mo-export-video\s*\{[^}]*width:\s*auto/.test(css17));
    /* Design system « Obsidienne & Or » (refonte UI) : palette stricte. */
    check('palette : accents verts/teal bannis du CSS',
        !/#14b8a6|#0d9488|#5eead4|#34d399|#6ee7b7|#2dd4bf|#99f6e4|#2563eb/.test(css17));
    check('palette : Obsidienne et Or en place',
        [/#08080D/, /#141414/, /#292938/, /#D4AF37/, /#F4E4BC/, /#B8860B/]
            .every(re => re.test(css17)));
    check('topbar : stepper de progression dans l en-tête',
        !!w.document.querySelector('.mo-topbar .mo-stepper'));
    check('typo : titres serif Playfair Display',
        /Playfair Display/.test(css17));
    check('zéro erreur console après la section 17', page.errors.length === 0,
        page.errors.join(' | '));

    /* ═══════════════════ 18. IMAGES IA & KEN BURNS (Sprint 9) ═════════════ */
    console.log('\n=== 18. IMAGES IA & KEN BURNS (Sprint 9) ===');

    /* Schéma : imagePrompt valide / invalide. */
    const ipPlan = JSON.parse(JSON.stringify(planOk));
    ipPlan.scenes[0].imagePrompt = 'photo d’une rue animée';
    const vIp = Sch.validatePlan(ipPlan);
    check('schéma : imagePrompt string accepté', vIp.ok, vIp.errors.join(' | '));
    ipPlan.scenes[0].imagePrompt = 42;
    const vIpBad = Sch.validatePlan(ipPlan);
    check('schéma : imagePrompt non-string rejeté',
        !vIpBad.ok && vIpBad.errors.some(e => /imagePrompt/.test(e)));

    /* Directeur : imagePrompt normalisé + clampé à 300. */
    const dirRaw = {
        title: 'T', logline: 'L', tone: 'sérieux', format: '16:9',
        characters: [{ name: 'N', description: 'd', palette: { skin: '#8d5524', hair: '#111', primary: '#000', secondary: '#111' }, outfit: { type: 'casual', colors: { shirt: '#000', pants: '#111' } }, voiceGender: 'male' }],
        scenes: [{ title: 'S1', narration: 'N.', dialogue: [], durationHint: 5, background: { decor: 'city', imageSrc: '', imagePrompt: '' }, characters: [], animation: 'fade' }],
        direction: { format: '16:9', tone: 'sérieux', resolution: { w: 1920, h: 1080 }, scenesTarget: 0 }
    };
    dirRaw.scenes[0].imagePrompt = 'x'.repeat(400);
    const dirNorm = M.Director.normalize(JSON.parse(JSON.stringify(dirRaw)), null);
    check('directeur : imagePrompt clampé à 300',
        dirNorm.scenes[0].imagePrompt.length === 300,
        dirNorm.scenes[0].imagePrompt.length);

    /* Fond image → <image> SVG plein cadre (rendu hors page via renderScene). */
    const bgPlan = JSON.parse(JSON.stringify(planOk));
    bgPlan.scenes[0].background.imageSrc = 'https://example.com/bg.jpg';
    M.SVGEngine.buildLayers(bgPlan);
    const bgSvg = M.SVGEngine.renderScene(bgPlan, 0);
    const bgImg = bgSvg.querySelector('.mo-bg-image') ||
        bgSvg.querySelector('[data-bg-image]');
    check('fond image → <image data-bg-image> rendu', !!bgImg &&
        bgImg.tagName.toLowerCase() === 'image' &&
        bgImg.getAttribute('data-bg-image') === '1');
    check('fond image : href conservé',
        !!bgImg && /bg\.jpg/.test(bgImg.getAttribute('href') || ''));

    /* Ken Burns presets + auto au playScene. */
    check('gestures : presets ken-burns-in/out',
        typeof Gest.PRESETS['ken-burns-in'] === 'object' &&
        typeof Gest.PRESETS['ken-burns-out'] === 'object');
    const kbTw = Gest.apply(bgImg, 'ken-burns-in', { paused: true, duration: 4 });
    check('ken-burns-in : durée surchargée (4 s)', !!kbTw &&
        Math.abs(kbTw.duration() - 4) < 0.05, kbTw && kbTw.duration());
    const kbScene = Object.assign({}, bgPlan.scenes[0], {
        animation: [],
        duration: 8
    });
    const kbAuto = Gest.playScene(bgSvg, kbScene, { paused: true });
    check('playScene : Ken Burns auto sur fond image sans animation',
        kbAuto.length === 1 && Math.abs(kbAuto[0].duration() - 8) < 0.05,
        kbAuto.length + '/' + (kbAuto[0] && kbAuto[0].duration()));

    /* image-service : pas de clé côté client, JWT + gateway uniquement. */
    check('image-service exposé', !!M.ImageService &&
        typeof M.ImageService.generateSceneImage === 'function');
    const isrc = fs.readFileSync(path.join(MOTION_DIR, 'core', 'image-service.js'), 'utf8');
    check('image-service : aucune clé API dans le source',
        !/sk-[a-z0-9]{8,}|agnes_api|service_role|Bearer sk-/i.test(isrc));
    check('image-service : JWT de session + passerelle uniquement',
        /lsv4_account/.test(isrc) && /LSV_GATEWAY_URL/.test(isrc) &&
        /\/v1\/images\/generations/.test(isrc) && /agnes-image-2\.1-flash/.test(isrc));
    check('image-service : promptOf → imagePrompt sinon direction',
        M.ImageService.promptOf({ imagePrompt: 'p', direction: 'd' }) === 'p' &&
        M.ImageService.promptOf({ direction: 'd' }) === 'd');
    check('image-service : sizes selon format',
        M.ImageService.sizeFor({ format: '16:9' }) === '1024x576' &&
        M.ImageService.sizeFor({ format: '1:1' }) === '1024x1024' &&
        M.ImageService.sizeFor({ format: '9:16' }) === '576x1024');
    check('image-service : extractUrl url + b64',
        M.ImageService.extractUrl({ data: [{ url: 'https://a/b.png' }] }) === 'https://a/b.png' &&
        M.ImageService.extractUrl({ data: [{ b64_json: 'AAA' }] }) === 'data:image/png;base64,AAA');
    let isNoTok = '';
    try { await M.ImageService.generateSceneImage({ imagePrompt: 'x' }, { format: '16:9' }); }
    catch (e) { isNoTok = e.message; }
    check('image-service : sans session → erreur honnête',
        /connexion requise/i.test(isNoTok), isNoTok);

    /* Bouton « Générer la vidéo » câblé. */
    check('générer vidéo : module exporté',
        typeof App.generateVideo === 'function' && typeof App.wireGenerateVideo === 'function');

    check('zéro erreur console après la section 18', page.errors.length === 0,
        page.errors.join(' | '));

    /* ══════════════════════════════════════════════════════════════════════
       19. MOTEUR VIDÉO FILM (v3.32) — plan, médias, construction, GSAP,
       lecteur, rendu canvas, intégration page. Aucun réseau : stubs local.
       ═══════════════════════════════════════════════════════════════════ */
    console.log('\n=== 19. MOTEUR VIDÉO FILM (v3.32) ===');
    const FP = M.FilmPlan;
    const FA = M.FilmAssets;
    const FB = M.FilmBuild;
    const FAn = M.FilmAnim;
    const FC = M.FilmCanvas;
    const FPl = M.FilmPlayer;
    const G19 = w.gsap;

    /* ── Modules & intégration HTML ── */
    check('film : les 6 modules sont exposés',
        !!FP && !!FA && !!FB && !!FAn && !!FC && !!FPl &&
        typeof FP.generate === 'function' && typeof FA.prepare === 'function' &&
        typeof FB.buildFilm === 'function' && typeof FAn.buildMaster === 'function' &&
        typeof FC.draw === 'function' && typeof FPl.create === 'function');
    check('film : scripts après export-dialog, avant main.js',
        src.indexOf('./ui/export-dialog.js') < src.indexOf('./film/film-plan.js') &&
        src.indexOf('./film/film-plan.js') < src.indexOf('./film/film-assets.js') &&
        src.indexOf('./film/film-assets.js') < src.indexOf('./film/film-build.js') &&
        src.indexOf('./film/film-build.js') < src.indexOf('./film/film-anim.js') &&
        src.indexOf('./film/film-anim.js') < src.indexOf('./film/film-canvas.js') &&
        src.indexOf('./film/film-canvas.js') < src.indexOf('./film/film-player.js') &&
        src.indexOf('./film/film-player.js') < src.indexOf('./main.js'));
    const genBtn19 = w.document.getElementById('mo-generate-video');
    const ideaCard19 = w.document.getElementById('mo-idea-card');
    check('film : bouton « Générer la vidéo » dans la carte Idée',
        !!genBtn19 && !!ideaCard19 && ideaCard19.contains(genBtn19) &&
        !w.document.getElementById('mo-plan-card').contains(genBtn19));
    const closeBtn19 = w.document.getElementById('mo-film-close');
    check('film : bouton fermer présent et masqué au chargement',
        !!closeBtn19 && closeBtn19.hidden === true);

    /* ── FilmPlan : sanitisation & extraction ── */
    check('film-plan : enums de layouts',
        FP.LAYOUTS.join(',') === 'hero,chiffre,citation,list,versus,icone'.replace('list', 'liste'));
    const san19 = FP.sanitizeJSON('```json\n{"titre":"Salut","scenes":[{"layout":"hero",},]}\n```');
    check('film-plan : sanitizeJSON → bloc markdown + virgules finales',
        (() => { try { const o = JSON.parse(san19); return o.titre === 'Salut' && o.scenes.length === 1; } catch (e) { return false; } })(),
        san19);
    const curly19 = FP.sanitizeJSON('{\u201Ctitre\u201D:\u201CBonjour\u201D}');
    check('film-plan : guillemets intelligents → droits',
        (() => { try { return JSON.parse(curly19).titre === 'Bonjour'; } catch (e) { return false; } })(),
        curly19);
    const quote19 = FP.sanitizeJSON("{'titre':'Au revoir',}");
    check('film-plan : quotes simples ciblées + virgule finale',
        (() => { try { return JSON.parse(quote19).titre === 'Au revoir'; } catch (e) { return false; } })(),
        quote19);
    const bal19 = FP.balanceJSON('{"titre":"Sa');
    check('film-plan : balanceJSON ferme chaîne + accolade',
        (() => { try { return JSON.parse(bal19).titre === 'Sa'; } catch (e) { return false; } })(),
        bal19);
    const bal19b = FP.balanceJSON('{"scenes":[{"layout":"hero"},{"layout":"chiffre"');
    check('film-plan : balanceJSON ferme les paires ouvertes',
        (() => { try { const o = JSON.parse(bal19b); return o.scenes.length === 2; } catch (e) { return false; } })(),
        bal19b);
    const man19 = FP.extractScenesManually(
        'du texte { "layout": "liste", "titre": "Étapes", "items": ["a", "b"] } suite ' +
        'et { "layout": "versus", "gauche": "Avant", "droite": "Après" } fin');
    check('film-plan : extractScenesManually → 2 scènes champs lisibles',
        man19.length === 2 && man19[0].layout === 'liste' &&
        man19[0].items.length === 2 && man19[1].gauche === 'Avant',
        JSON.stringify(man19));
    const ext19 = FP.extractFilmJSON(
        'Voici le JSON :\n```json\n{"titre":"Film X","scenes":[{"layout":"hero","titre":"T",},]}\n```');
    check('film-plan : extractFilmJSON pipeline complet',
        !!ext19 && ext19.titre === 'Film X' && ext19.scenes.length === 1,
        JSON.stringify(ext19));

    /* ── FilmPlan : normalisation ── */
    const norm19 = FP.normalizeFilm({
        titre: 'X'.repeat(200),
        scenes: [
            { layout: 'zorglub', titre: 'T'.repeat(200), dialogue: 'D'.repeat(900), chiffre: '42.5' },
            { layout: 'chiffre', chiffre: 1234567, titre: 'grand' },
            { layout: 'liste', items: ['1', '2', '3', '4', '5', '6', '7', '8'] },
            null, { titre: '' }
        ]
    });
    check('film-plan : titre clampé à 80', norm19.titre.length === 80);
    check('film-plan : layout inconnu → hero, chiffre arrondi',
        norm19.scenes[0].layout === 'hero' && norm19.scenes[0].chiffre === 43,
        norm19.scenes[0].chiffre);
    check('film-plan : dialogue clampé à 600, items à 6',
        norm19.scenes[0].dialogue.length === 600 && norm19.scenes[2].items.length === 6);
    check('film-plan : ids mo_film_N + dur 6 par défaut',
        norm19.scenes.every((s, i) => s.id === 'mo_film_' + (i + 1) && s.dur === 6));
    check('film-plan : scènes vides écartées (3 conservées sur 5)',
        norm19.scenes.length === 3, norm19.scenes.length);
    let errNorm19 = '';
    try { FP.normalizeFilm(null); } catch (e) { errNorm19 = e.message; }
    check('film-plan : réponse nulle → erreur française',
        /illisible/.test(errNorm19), errNorm19);
    errNorm19 = '';
    try { FP.normalizeFilm({ scenes: [{ layout: 'hero' }] }); } catch (e) { errNorm19 = e.message; }
    check('film-plan : aucune scène exploitable → erreur française',
        /Aucune scène/.test(errNorm19), errNorm19);

    const pr19 = FP.promptFor('une idée de vidéo', { scenes: 5 });
    check('film-plan : prompt décrit les 6 layouts + champs stricts',
        /hero\|chiffre\|citation\|liste\|versus\|icone/.test(pr19) &&
        /"dialogue"/.test(pr19) && /"imagePrompt"/.test(pr19) &&
        /5 scènes \(exactement\)/.test(pr19));
    let errGen19 = '';
    try { await FP.generate('une idée suffisamment longue', {}); }
    catch (e) { errGen19 = e.message; }
    check('film-plan : sans session → « Connexion requise » (pas de requête)',
        /Connexion requise/.test(errGen19), errGen19);

    /* ── FilmAssets ── */
    check('assets : repli icône = étoile dorée data-URI',
        /^data:image\/svg\+xml/.test(FA.FALLBACK_ICON) &&
        /D4AF37/.test(decodeURIComponent(FA.FALLBACK_ICON)));
    check('assets : clampDur(0)=6, clampDur(4.5)=6, clampDur(10)=11.2, clampDur(99)=40',
        FA.clampDur(0) === 6 && FA.clampDur(4.5) === 6 &&
        Math.abs(FA.clampDur(10) - 11.2) < 0.001 && FA.clampDur(99) === 40);
    const ad19 = await FA.audioDuration(null);
    check('assets : audioDuration(null) → 0 (honnête)', ad19 === 0);
    const ic19 = await FA.resolveIcon('ph:rocket-launch');
    check('assets : resolveIcon hors ligne → repli (aucun réseau sous jsdom)',
        /^data:image\/svg\+xml/.test(ic19));
    check('assets : cache d’icônes partagé',
        (await FA.resolveIcon('ph:rocket-launch')) === ic19);

    const origImgGen = M.ImageService.generateSceneImage;
    const origVoiceGen = M.VoiceService.generate;
    M.ImageService.generateSceneImage = async () => null;
    M.VoiceService.generate = async () => ({
        blob: null, browser: true, provider: 'browser', duration: 7, words: null
    });
    const filmA = FP.normalizeFilm({
        titre: 'Préparation',
        scenes: [
            { layout: 'hero', titre: 'Alpha', dialogue: 'Une phrase dite à voix haute.', imagePrompt: 'dark studio' },
            { layout: 'icone', icone: 'ph:rocket', titre: 'Icône' }
        ]
    });
    const logsA = [];
    await FA.prepare(filmA, { log: m => logsA.push(m) });
    M.ImageService.generateSceneImage = origImgGen;
    M.VoiceService.generate = origVoiceGen;
    check('assets : dur = clamp(audio + 1.2, 6, 40) → 8.2 s',
        Math.abs(filmA.scenes[0].dur - 8.2) < 0.001, filmA.scenes[0].dur);
    check('assets : scène sans voix → 6 s', filmA.scenes[1].dur === 6);
    check('assets : voix navigateur sans blob, tts browser',
        filmA.scenes[0].tts === 'browser' && !filmA.scenes[0].blobKey &&
        filmA.scenes[0].audioDuration === 7);
    check('assets : icône préchargée en data-URI',
        /^data:image\/svg\+xml/.test(filmA.scenes[1].iconData || ''));
    check('assets : journal de préparation (2 scènes)', logsA.length >= 2, logsA.length);

    /* ── FilmBuild ── */
    check('build : thème Obsidienne & Or strict',
        FB.THEME.bg === '#08080D' && FB.THEME.gold === '#D4AF37' &&
        FB.THEME.goldLight === '#F4E4BC' && FB.THEME.panel === '#141414');
    check('build : fitSize sans contexte borné [16, start]',
        (() => {
            const s = FB.fitSize(null, 'un titre assez long pour réduire', 'Inter', '700', 400, 96);
            return s >= 16 && s <= 96;
        })());
    const filmB = FP.normalizeFilm({
        titre: 'Construction',
        scenes: [
            { layout: 'hero', kicker: 'Ouverture', titre: 'Bonjour le monde', sousTitre: 'Un sous-titre', dialogue: 'Une phrase dite.' },
            { layout: 'chiffre', chiffre: 42, titre: 'clients' },
            { layout: 'citation', titre: 'Seul on va vite, ensemble on va loin.', auteur: 'Proverbe' },
            { layout: 'liste', titre: 'Étapes', items: ['Un', 'Deux', 'Trois'] },
            { layout: 'versus', gauche: 'Avant', droite: 'Après', titre: 'Comparaison' },
            { layout: 'icone', icone: 'ph:rocket', titre: 'Décollage', sousTitre: 'Prêt ?' }
        ]
    });
    const root19 = FB.buildFilm(filmB);
    check('build : conteneur 1080×1920 id mo-film',
        root19.id === 'mo-film' && root19.style.width === '1080px' &&
        root19.style.height === '1920px');
    const layers19 = root19.querySelectorAll('.mo-film-layer');
    check('build : une couche par scène avec data-layout',
        layers19.length === 6 &&
        layers19[0].getAttribute('data-layout') === 'hero' &&
        layers19[4].getAttribute('data-layout') === 'versus');
    check('build : hero → kicker + mots du titre + sous-titre',
        !!layers19[0].querySelector('.mkicker') &&
        layers19[0].querySelectorAll('.mtitle .mw').length === 3 &&
        !!layers19[0].querySelector('.msub'));
    check('build : chiffre → compteur + anneau stroke',
        !!layers19[1].querySelector('.mnum') &&
        !!layers19[1].querySelector('.mring-fill') &&
        !!layers19[1].querySelector('.mnum-label'));
    check('build : citation → blockquote mots + auteur',
        !!layers19[2].querySelector('.mquote .mw') &&
        /Proverbe/.test(layers19[2].querySelector('.mauteur').textContent));
    check('build : liste → 3 items numérotés',
        layers19[3].querySelectorAll('.mitem').length === 3);
    check('build : versus → gauche / VS / droite',
        !!layers19[4].querySelector('.mvs-left') &&
        layers19[4].querySelector('.mvs-vs').textContent === 'VS' &&
        !!layers19[4].querySelector('.mvs-right'));
    check('build : icone → img + titre',
        !!layers19[5].querySelector('.micon') &&
        !!layers19[5].querySelector('.mtitle'));
    check('build : sous-titres .cw un par mot du dialogue',
        layers19[0].querySelectorAll('.mo-film-subs .cw').length === 3,
        layers19[0].querySelectorAll('.mo-film-subs .cw').length);
    check('build : HUD barre + numéro de scène',
        !!root19.querySelector('.mo-film-hud .mbar') &&
        /1 \/ 6/.test(root19.querySelector('.mhud-num').textContent));
    const segsB = FB.segmentsOf(filmB);
    check('build : segments cumulés (6×6 s = 36 s)',
        segsB.length === 6 && Math.abs(FB.durationOf(filmB) - 36) < 0.001 &&
        segsB[2].start === 12);
    check('build : sceneAt aux bornes',
        FB.sceneAt(filmB, 0) === 0 && FB.sceneAt(filmB, 11.9) === 1 &&
        FB.sceneAt(filmB, 12) === 2 && FB.sceneAt(filmB, 99) === 5);

    /* ── FilmAnim (GSAP) ── */
    check('anim : GSAP vendorisé présent', typeof G19 !== 'undefined' && !!G19);
    check('anim : cycle de transitions fade → slide → zoom → wipe',
        FAn.TRANSITIONS.join(',') === 'fade,slide,zoom,wipe');
    const twFade = FAn.applySceneTransition(G19.timeline({ paused: true }), layers19[0], 0, 0.5);
    const twWipe = FAn.applySceneTransition(G19.timeline({ paused: true }), layers19[3], 3, 0.5);
    check('anim : applySceneTransition renvoie un tween (fade + wipe)',
        !!twFade && !!twWipe);
    const wtl19 = G19.timeline({ paused: true });
    FAn.wordsIn(wtl19, layers19[0].querySelectorAll('.mtitle .mw'), 0.25);
    check('anim : wordsIn décalé à 0.25 s (stagger 0.06)',
        Math.abs(wtl19.duration() - (0.25 + 0.55 + 0.06 * 2)) < 0.02,
        wtl19.duration());
    const scTl19 = FAn.sceneTimeline(filmB, filmB.scenes[1], 1, layers19[1], layers19[0]);
    check('anim : sceneTimeline durée = dur de scène (6 s)',
        !!scTl19 && Math.abs(scTl19.duration() - 6) < 0.02, scTl19 && scTl19.duration());
    const master19 = FAn.buildMaster(filmB, Array.prototype.slice.call(layers19), {});
    check('anim : buildMaster durée totale = 36 s',
        !!master19 && Math.abs(master19.duration() - 36) < 0.02,
        master19 && master19.duration());
    check('anim : master en pause à la construction (aucune lecture fantôme)',
        !!master19 && master19.paused() === true && master19.time() === 0);
    check('anim : callbacks master (onUpdate/onComplete) posés',
        typeof master19.eventCallback('onUpdate') === 'function' &&
        typeof master19.eventCallback('onComplete') === 'function');
    try { master19.kill(); } catch (e) { /* rien */ }

    /* ── FilmCanvas (rendu d’export) ── */
    function fakeCtx19() {
        const calls = [];
        return {
            calls: calls,
            font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
            textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1,
            save() {}, restore() {}, clearRect() {}, beginPath() {},
            closePath() {}, rect() {}, clip() {}, moveTo() {}, lineTo() {},
            arc() {}, stroke() {}, fill() {}, translate() {}, scale() {},
            fillRect() {}, strokeRect() {}, drawImage() {},
            fillText(t) { calls.push(String(t)); },
            measureText(t) { return { width: String(t).length * 12 }; },
            createLinearGradient() { return { addColorStop() {} }; },
            createRadialGradient() { return { addColorStop() {} }; }
        };
    }
    check('canvas : transitionState — entrée 0 → alpha 0, 1 s → alpha 1',
        FC.transitionState(0, 0, 6).alpha === 0 &&
        FC.transitionState(0, 1, 6).alpha === 1);
    check('canvas : wipe → clip partiel en début de scène',
        FC.transitionState(3, 0.1, 6).clip < 1 && FC.transitionState(3, 1, 6).clip === 1);
    check('canvas : wordAlpha — avant/après le décalage du mot',
        FC.wordAlpha(0, 0.1, 0.25, 0.06) === 0 &&
        FC.wordAlpha(0, 1, 0.25, 0.06) === 1);
    const ctx19 = fakeCtx19();
    let drawErr19 = '';
    try {
        FC.draw(ctx19, filmB, 0, { w: 1080, h: 1920 });
        FC.draw(ctx19, filmB, 2, { w: 1080, h: 1920 });
        FC.draw(ctx19, filmB, 13, { w: 1080, h: 1920 });
        FC.draw(ctx19, filmB, 35.9, { w: 1080, h: 1920 });
        FC.draw(ctx19, filmB, 999, { w: 1080, h: 1920 });
    } catch (e) { drawErr19 = e.message; }
    check('canvas : 5 frames dessinées sans exception (titre révélé à t=2)',
        drawErr19 === '' && ctx19.calls.some(c => /Bonjour/.test(c)),
        drawErr19 || ctx19.calls.slice(0, 8).join('|'));
    check('canvas : aucun appel hors des bornes (film vide → no-op)',
        (FC.draw(ctx19, null, 1, { w: 10, h: 10 }), true));

    /* ── FilmPlayer (création hors page, stubs hors jeu) ── */
    const filmP = FP.normalizeFilm({
        titre: 'Lecteur',
        scenes: [
            { layout: 'hero', titre: 'Scène une', dialogue: 'Phrase une.' },
            { layout: 'chiffre', chiffre: 42, titre: 'clients' },
            { layout: 'liste', titre: 'Étapes', items: ['A', 'B'] }
        ]
    });
    filmP.scenes[0].dur = 5;
    filmP.scenes[1].dur = 6;
    filmP.scenes[2].dur = 7;
    const player19 = FPl.create(filmP, {});
    const tl19 = player19.tl;
    check('player : montage dans le stage (classe mo-film-on)',
        !!w.document.getElementById('mo-film') &&
        w.document.getElementById('mo-stage').classList.contains('mo-film-on'));
    check('player : API timeline compatible M.Timeline',
        tl19.duration === 18 && tl19.segments.length === 3 &&
        tl19.playing === false && typeof tl19.on === 'function' &&
        typeof tl19.seek === 'function' && typeof tl19.toggle === 'function');
    check('player : sceneAt aux bornes (5 / 11 / 18)',
        tl19.sceneAt(0) === 0 && tl19.sceneAt(4.9) === 0 &&
        tl19.sceneAt(5) === 1 && tl19.sceneAt(11) === 2 &&
        tl19.sceneAt(18) === 2);
    let tick19 = -1;
    tl19.on('tick', t => { tick19 = t; });
    tl19.seek(7);
    check('player : seek → position + événement tick',
        tl19.time === 7 && tick19 === 7 && tl19.sceneAt(tl19.time) === 1);
    tl19.play();
    check('player : play → playing true + transport synchro',
        tl19.playing === true);
    tl19.pause();
    check('player : pause → playing false', tl19.playing === false);
    tl19.stop();
    check('player : stop → retour au début', tl19.time === 0 && tl19.playing === false);
    const k19 = player19.fit();
    check('player : fit() sans exception (jsdom → 1)', k19 === 1, k19);
    filmP.scenes[0].blobKey = 'film_aud_1';
    filmP.scenes[0].tts = 'piper';
    filmP.scenes[0].audioDuration = 3.5;
    const exp19 = player19.exportPlan();
    check('player : exportPlan — scènes + résolution 1080×1920 + 30 i/s',
        exp19.scenes.length === 3 && exp19.direction.resolution.w === 1080 &&
        exp19.direction.resolution.h === 1920 && exp19.direction.fps === 30 &&
        Math.abs(exp19.scenes[0].duration - 5) < 0.001);
    check('player : exportPlan — piste audio blob réelle + burnIn off',
        exp19.audio.tracks.length === 1 &&
        exp19.audio.tracks[0].blobKey === 'film_aud_1' &&
        exp19.subtitles.burnIn === false && exp19.subtitles.enabled === false);
    check('player : exportPlan — durée totale lisible par l’exporteur',
        M.Exporter.durationOf(exp19) === 18);
    const stg19 = player19.stageAdapter();
    check('player : stageAdapter — tl/slots/show/drawFrame',
        stg19.tl() === tl19 && stg19.slots().length === 0 &&
        typeof stg19.show === 'function' && typeof stg19.drawFrame === 'function');
    let dfErr19 = '';
    try { stg19.drawFrame(fakeCtx19(), 6, { w: 1080, h: 1920 }); }
    catch (e) { dfErr19 = e.message; }
    check('player : drawFrame sans exception (canvas d’export)', dfErr19 === '', dfErr19);
    player19.destroy();
    check('player : destroy → scène propre (aucun mo-film résiduel)',
        !w.document.getElementById('mo-film') &&
        !w.document.getElementById('mo-stage').classList.contains('mo-film-on'));

    /* ── Intégration App : generateVideo de bout en bout (stubs hors réseau) ── */
    const origFpGen = FP.generate;
    const origFaPrep = FA.prepare;
    const stubFilm19 = FP.normalizeFilm({
        titre: 'Film test',
        scenes: [
            { layout: 'hero', titre: 'Bonjour le monde', sousTitre: 'Sous-titre', kicker: 'Film', dialogue: 'Voici la première phrase.' },
            { layout: 'chiffre', chiffre: 42, titre: 'clients' },
            { layout: 'liste', titre: 'Étapes', items: ['Un', 'Deux', 'Trois'] }
        ]
    });
    FP.generate = async () => stubFilm19;
    FA.prepare = async f => f;
    const ideaEl19 = w.document.getElementById('mo-idea');
    const prevIdea19 = ideaEl19.value;
    ideaEl19.value = 'Une idée de vidéo suffisamment longue pour le test.';
    const ok19 = await App.generateVideo();
    FP.generate = origFpGen;
    FA.prepare = origFaPrep;
    ideaEl19.value = prevIdea19;
    check('app : generateVideo → film monté + lecture automatique',
        ok19 === true && !!App.state.film && App.state.film.tl.duration === 18 &&
        App.state.film.tl.playing === true,
        ok19 && App.state.film && App.state.film.tl.duration);
    check('app : journal « Vidéo prête » + bouton fermer visible',
        /Vidéo prête/.test(w.document.getElementById('mo-log').textContent) &&
        w.document.getElementById('mo-film-close').hidden === false);
    check('app : activeTl() = horloge du film, transport synchronisé',
        App.activeTl() === App.state.film.tl &&
        w.document.getElementById('mo-seek').max === '18',
        w.document.getElementById('mo-seek').max);
    const css19 = fs.readFileSync(path.join(MOTION_DIR, 'motion.css'), 'utf8');
    check('app : storyboard SVG masqué en mode film (CSS .mo-film-on)',
        /\.mo-film-on[^{]*\.mo-film[^,{]*\{[^}]*display:\s*none/.test(css19) ||
        /\.mo-film-on\s+\.mo-scene-slot[^{]*\{[^}]*display:\s*none/.test(css19),
        'règle .mo-film-on presente');
    const openedFilm19 = App.videoExport();
    const dlgFilm19 = w.document.getElementById('mo-export-dialog');
    check('app : export vidéo du film → boîte ouverte (MediaRecorder conservé)',
        openedFilm19 === true && !!dlgFilm19 &&
        /indisponible/i.test(dlgFilm19.querySelector('#mo-export-summary').textContent));
    if (M.ExportDialog.isOpen()) M.ExportDialog.close();
    check('app : destroyFilm → retrait complet du stage',
        App.destroyFilm() === true && App.state.film === null &&
        !w.document.getElementById('mo-film') &&
        w.document.getElementById('mo-film-close').hidden === true &&
        !w.document.getElementById('mo-stage').classList.contains('mo-film-on'));
    check('app : après destroyFilm, le transport repart sur le plan',
        App.activeTl() === App.state.tl);

    /* ── Sources : branche drawFrame de l’exportateur ── */
    const expSrc19 = fs.readFileSync(path.join(MOTION_DIR, 'render', 'exporter.js'), 'utf8');
    check('exporter : branche stage.drawFrame avant le raster SVG',
        /typeof stage\.drawFrame === 'function'/.test(expSrc19) &&
        /stage\.drawFrame\(ctx, t, res\)/.test(expSrc19));
    const mainSrc19 = fs.readFileSync(path.join(MOTION_DIR, 'main.js'), 'utf8');
    check('main.js : horloge active + garde mode film',
        /function activeTl\(\)/.test(mainSrc19) &&
        /state\.film \|\| !plan \|\| !state\.slots\.length/.test(mainSrc19) &&
        /destroyFilm\(true\)/.test(mainSrc19));

    check('zéro erreur console après la section 19', page.errors.length === 0,
        page.errors.join(' | '));

    /* ══ §20. v3.33 : scènes 2-12, chargement, bibliothèque films ══ */
    console.log('\n=== 20. QUOTA MOTION, CHARGEMENT & BIBLIOTHÈQUE FILMS (v3.33) ===');

    /* a) Sélecteur de scènes : 0, 2, 4, 6, 8, 10, 12. */
    const scenesSel20 = w.document.getElementById('mo-scenes');
    const opts20 = Array.from(scenesSel20.options).map(o => o.value);
    check('scènes : options 0,2,4,6,8,10,12',
        opts20.join(',') === '0,2,4,6,8,10,12', opts20.join(','));

    /* b) generateVideo transmet la cible de scènes à FilmPlan.generate. */
    let capturedOpts20 = null;
    const origFpGen20 = FP.generate;
    const origFaPrep20 = FA.prepare;
    FP.generate = async (subject, opts) => { capturedOpts20 = opts; return stubFilm19; };
    FA.prepare = async f => f;
    scenesSel20.value = '6';
    const ideaEl20 = w.document.getElementById('mo-idea');
    const prevIdea20 = ideaEl20.value;
    ideaEl20.value = 'Une idée de vidéo pour le test des scènes cibles.';
    const ok20 = await App.generateVideo();
    check('generateVideo : opts.scenes = 6 transmis à FilmPlan',
        ok20 === true && capturedOpts20 && capturedOpts20.scenes === 6,
        JSON.stringify(capturedOpts20));
    scenesSel20.value = '0';
    ideaEl20.value = prevIdea20;

    /* c) État de chargement : overlay visible pendant le réseau, retiré après. */
    let sawLoading20 = false;
    FP.generate = async () => {
        sawLoading20 = w.document.getElementById('mo-stage').classList.contains('mo-loading') &&
            !w.document.getElementById('mo-loading-overlay').hasAttribute('hidden');
        return stubFilm19;
    };
    ideaEl20.value = 'Encore une idée suffisamment longue pour le test du chargement.';
    await App.generateVideo();
    check('chargement : classe mo-loading + overlay pendant FilmPlan.generate',
        sawLoading20 === true, String(sawLoading20));
    check('chargement : retiré après succès (film monté)',
        !w.document.getElementById('mo-stage').classList.contains('mo-loading') &&
        w.document.getElementById('mo-loading-overlay').hasAttribute('hidden'));
    /* Échec → storyboard restauré (chargement retiré). */
    FP.generate = async () => { throw new Error('Quota vidéo atteint : réessaie demain (3 par jour).'); };
    const okFail20 = await App.generateVideo();
    check('chargement : retiré après échec (storyboard restauré)',
        okFail20 === false &&
        !w.document.getElementById('mo-stage').classList.contains('mo-loading') &&
        w.document.getElementById('mo-loading-overlay').hasAttribute('hidden'));
    FP.generate = origFpGen20;
    FA.prepare = origFaPrep20;
    ideaEl20.value = prevIdea20;

    /* d) FilmLibrary : save / list / load roundtrip (strip des champs DOM). */
    const FL = M.FilmLibrary;
    check('FilmLibrary exposé', !!FL && typeof FL.save === 'function' && typeof FL.load === 'function');
    const libFilm20 = FP.normalizeFilm({
        titre: 'Film bibliothèque',
        scenes: [
            { layout: 'hero', titre: 'Titre', dialogue: 'Bonjour.' },
            { layout: 'chiffre', chiffre: 7, titre: 'sept' }
        ]
    });
    libFilm20.scenes[0].img = { fake: 'ImageDOM' };
    libFilm20.scenes[0].iconImg = { fake: 'ImageDOM' };
    const saved20 = FL.save(libFilm20);
    check('FilmLibrary.save → entrée + strip img/iconImg',
        !!saved20.id && FL.list().some(f => f.id === saved20.id) &&
        JSON.stringify(FL.load(saved20.id)).indexOf('ImageDOM') === -1,
        saved20.id);
    check('FilmLibrary.list : titre + nb scènes',
        FL.list().find(f => f.id === saved20.id).scenes === 2);
    const loaded20 = FL.load(saved20.id);
    check('FilmLibrary.load : URL média conservées (imageUrl/iconData)',
        loaded20 && loaded20.scenes.length === 2 &&
        typeof loaded20.scenes[0].titre === 'string');
    check('FilmLibrary.remove', FL.remove(saved20.id) === true && !FL.load(saved20.id));

    /* e) hydrate : zéro appel ImageService (pas de reconsommation de quota). */
    let imgSvcCalls20 = 0;
    const origGenImg20 = M.ImageService && M.ImageService.generateSceneImage;
    if (M.ImageService) {
        M.ImageService.generateSceneImage = async () => { imgSvcCalls20++; return 'data:image/gif;base64,R0lGOD'; };
    }
    const hydFilm20 = FP.normalizeFilm({
        titre: 'Hydrate',
        scenes: [{ layout: 'hero', titre: 'T', imagePrompt: 'prompt', dialogue: 'Salut.' }]
    });
    hydFilm20.scenes[0].imageUrl = 'data:image/gif;base64,R0lGOD';
    hydFilm20.scenes[0].iconData = 'data:image/svg+xml;utf8,<svg/>';
    await FA.hydrate(hydFilm20, { log: () => {} });
    check('hydrate : aucun appel ImageService (zéro quota image)',
        imgSvcCalls20 === 0, String(imgSvcCalls20));
    if (M.ImageService && origGenImg20) M.ImageService.generateSceneImage = origGenImg20;

    /* f) CSS : règles de chargement + selects dark. */
    check('CSS : .mo-loading masque le storyboard',
        /\.mo-loading\s+\.mo-scene-slot[^{]*\{[^}]*display:\s*none/.test(css19));
    check('CSS : overlay de chargement présent',
        /\.mo-loading-overlay\s*\{/.test(css19) && /\.mo-loading-spin\s*\{/.test(css19));
    check('CSS : selects color-scheme dark + option hover doré',
        /color-scheme:\s*dark/.test(css19) && /option:hover[^{]*\{[^}]*rgba\(212,\s*175,\s*55/.test(css19));
    check('CSS : titre carte accepte le wrap (boutons scènes non coupés)',
        /\.mo-card-title\s*\{[^}]*flex-wrap:\s*wrap/.test(css19));

    /* g) FilmPlan : endpoint /v1/motion + message 429 FR. */
    const fpSrc20 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-plan.js'), 'utf8');
    check('FilmPlan : POST /v1/motion (quota motion, pas chat)',
        /fetch\(base \+ '\/v1\/motion'/.test(fpSrc20));
    check('FilmPlan : message 429 FR dédié',
        /Quota vidéo atteint : réessaie demain \(3 par jour\)/.test(fpSrc20));
    check('FilmPlan : trim à la cible de scènes',
        /film\.scenes\.slice\(0, target\)/.test(fpSrc20));

    /* h) Gateway : réécriture amont documentée dans core.mjs. */
    const gwSrc20 = fs.readFileSync(path.join(PROJECT, 'supabase', 'functions',
        'lsv-gateway', 'core.mjs'), 'utf8');
    check('gateway : rewrite /v1/motion → /v1/chat/completions',
        /path\.startsWith\('\/v1\/motion'\)[\s\S]{0,80}\? '\/v1\/chat\/completions'/.test(gwSrc20));

    /* i) Migration SQL : quota_motion_daily = 3 (idempotent, ne touche pas ≠ '0'). */
    const sql20 = fs.readFileSync(path.join(PROJECT, 'supabase',
        'upgrade-quota-motion-3.sql'), 'utf8');
    check('SQL : quota_motion_daily passe à 3',
        /quota_motion_daily'.*,\s*'3'/.test(sql20) || /VALUES \('quota_motion_daily', '3'/.test(sql20));
    check('SQL : idempotent (ne modifie que la valeur défaut 0)',
        /WHERE public\.app_settings\.value = '0'/.test(sql20));

    /* j) Admin : colonne Motion dans la table Limites. */
    const admSrc20 = fs.readFileSync(path.join(PROJECT, 'admin', 'admin.js'), 'utf8');
    check('admin : colonne Motion dans renderUsage',
        /\{ label: 'Motion' \}/.test(admSrc20) && /num\(a\.motion \|\| 0\)/.test(admSrc20));

    /* k) Topbar : select « Mes vidéos… » présent. */
    check('topbar : select #mo-films « Mes vidéos… »',
        !!w.document.getElementById('mo-films') &&
        /Mes vidéos/.test(w.document.getElementById('mo-films').textContent));

    check('zéro erreur console après la section 20', page.errors.length === 0,
        page.errors.join(' | '));

    /* ═══ 21. v3.34.0 : EXPORT HONNÊTE, SCÈNES RESPECTÉES, STORYBOARD
       PROPRE, PROPRIÉTÉS « IDÉES », RENDU LISIBLE, VOIX NAVIGATEUR ═══ */
    console.log('\n=== 21. EXPORT / SCÈNES / STORYBOARD / IDÉES / RENDU / VOIX (v3.34) ===');

    /* ── a) Export : capture fiable + garde-fous ── */
    const expSrc21 = fs.readFileSync(path.join(MOTION_DIR, 'render', 'exporter.js'), 'utf8');
    check('export : capture automatique captureStream(fps) + requestFrame de synchro',
        /captureStream\(fps\)/.test(expSrc21) && /requestFrame/.test(expSrc21) &&
        !/captureStream\(0\)/.test(expSrc21));
    check('export : aucun cadre dessiné → erreur F12 (diagnostic distinct)',
        /aucun cadre n’a été dessiné/.test(expSrc21) &&
        /console, F12/.test(expSrc21));
    check('export : données absentes → erreur honnête avec compteur de cadres',
        /Aucune donnée produite par le navigateur/.test(expSrc21) &&
        /cadres dessinés/.test(expSrc21) &&
        !/format non supporté/.test(expSrc21));
    check('export : échec de rasterisation storyboard journalisé (console)',
        /rasterisation du[\s\S]{0,120}storyboard impossible/.test(expSrc21));
    check('export : sonde d’enregistrement avant l’encodage (conteneur/audio/requestFrame)',
        /_probeConfig/.test(expSrc21) && /sonde — /.test(expSrc21) &&
        /attempts/.test(expSrc21));
    check('export : contexte audio repris avant la sonde (piste muette évitée)',
        /ctx\.state === 'suspended'[\s\S]{0,160}\.resume\(\)/.test(expSrc21));
    check('export : config gagnante appliquée (mime/audio/requestFrame) + avertissement audio',
        /mimeType: outMime/.test(expSrc21) && /audioSkipped/.test(expSrc21) &&
        /out\.warning/.test(expSrc21));

    /* ── Sonde : comportement réel avec enregistreur/canvas fictifs ── */
    const sMR21 = w.MediaRecorder;
    const sMS21 = w.MediaStream;
    const sCap21 = w.HTMLCanvasElement.prototype.captureStream;
    const sCtx21 = w.HTMLCanvasElement.prototype.getContext;
    w.HTMLCanvasElement.prototype.getContext = function () {
        return { fillStyle: '', fillRect() {} };
    };
    w.HTMLCanvasElement.prototype.captureStream = function () {
        return {
            getVideoTracks: () => [{ requestFrame() {} }],
            getAudioTracks: () => [],
            getTracks: () => []
        };
    };
    w.MediaStream = function (tr) { this.tracks = tr; };
    const fakeMR21 = emit => function () {
        this.start = () => {};
        this.stop = () => {
            if (emit && this.ondataavailable) {
                this.ondataavailable({ data: new w.Blob(['x'], { type: 'video/mp4' }) });
            }
            if (this.onstop) this.onstop();
        };
    };
    w.MediaRecorder = fakeMR21(true);
    let probe21 = await M.Exporter._probeConfig(
        'video/mp4;codecs="avc1.42E01E,mp4a.40.2"', true, false, null, 30);
    check('sonde : combinaison qui produit des données → OK',
        !!(probe21 && probe21.ok === true), probe21 && probe21.why);
    w.MediaRecorder = fakeMR21(false);
    probe21 = await M.Exporter._probeConfig('video/mp4', true, false, null, 30);
    check('sonde : enregistreur muet → échec détecté avec la cause',
        !!(probe21 && probe21.ok === false && /donnée/.test(probe21.why)),
        probe21 && probe21.why);
    w.MediaRecorder = function () { throw new Error('mime refusé'); };
    probe21 = await M.Exporter._probeConfig('video/inconnu', true, false, null, 30);
    check('sonde : mime refusé → échec sans exception, cause nommée',
        !!(probe21 && probe21.ok === false && /mime refusé/.test(probe21.why)),
        probe21 && probe21.why);
    w.MediaRecorder = fakeMR21(true);
    probe21 = await M.Exporter._probeConfig('video/mp4', true, true,
        { stream: { getAudioTracks: () => [{}] } }, 30);
    check('sonde : requestFrame + piste audio réels acceptés',
        !!(probe21 && probe21.ok === true), probe21 && probe21.why);
    /* v3.34.3 : options alignées sur la vraie session (résolution/débit). */
    const sCtxOpts21 = w.HTMLCanvasElement.prototype.getContext;
    let seenSize21 = null;
    w.HTMLCanvasElement.prototype.getContext = function () {
        seenSize21 = { w: this.width, h: this.height };
        return { fillStyle: '', fillRect() {} };
    };
    w.MediaRecorder = fakeMR21(true);
    probe21 = await M.Exporter._probeConfig('video/mp4', false, false, null, 30,
        { res: { w: 1080, h: 1920 }, bitrate: 7464960, timeslice: 250 });
    check('sonde : canvas aligné sur la résolution réelle (1080×1920)',
        !!(probe21 && probe21.ok === true) && seenSize21 &&
        seenSize21.w === 1080 && seenSize21.h === 1920, JSON.stringify(seenSize21));
    if (sCtxOpts21 === undefined) delete w.HTMLCanvasElement.prototype.getContext;
    else w.HTMLCanvasElement.prototype.getContext = sCtxOpts21;
    if (sMR21 === undefined) delete w.MediaRecorder;
    else w.MediaRecorder = sMR21;
    if (sMS21 === undefined) delete w.MediaStream;
    else w.MediaStream = sMS21;
    if (sCap21 === undefined) delete w.HTMLCanvasElement.prototype.captureStream;
    else w.HTMLCanvasElement.prototype.captureStream = sCap21;
    if (sCtx21 === undefined) delete w.HTMLCanvasElement.prototype.getContext;
    else w.HTMLCanvasElement.prototype.getContext = sCtx21;
    check('export : onglet masqué refusé au démarrage (visibilityState)',
        /visibilityState === 'hidden'/.test(expSrc21) &&
        /Onglet en arrière-plan/.test(expSrc21));
    check('export : ticks sautés en arrière-plan (pas de fichier vide)',
        /hiddenSkipped/.test(expSrc21));
    check('export : aucun cadre capturé → erreur, jamais un succès muet',
        /framesDrawn === 0/.test(expSrc21) &&
        /aucun cadre n’a été capturé/i.test(expSrc21));
    check('export : fichier dérisoire refusé (le 184 Ko du passé)',
        /fichier trop petit/.test(expSrc21) && /Garde l’onglet visible/.test(expSrc21));
    check('export : recorder.onerror propage une erreur (plus de resolve muet)',
        /recorderFatal/.test(expSrc21));
    check('export : options recorder v3.33 (sans débit audio imposé) + frames en échec',
        !/audioBitsPerSecond/.test(expSrc21) && /framesFailed/.test(expSrc21));
    check('export : durée réellement encodée renvoyée (frames / fps)',
        /realDuration/.test(expSrc21) && /frames: framesDrawn/.test(expSrc21));

    /* ── v3.34.3 : reprise sans sonde, sonde fidèle, diagnostics ── */
    check('export : reprise SANS sonde après un zéro octet (config v3.33)',
        /noProbe/.test(expSrc21) && /nouvelle session SANS sonde/.test(expSrc21) &&
        /session sans sonde/.test(expSrc21));
    check('export : message final porte le résultat de la sonde',
        /cadres dessinés · /.test(expSrc21) && /probeNote/.test(expSrc21));
    check('export : diagnostic zéro octet complet (piste/enregistreur/canvas)',
        /zéro octet malgré/.test(expSrc21) && /canvasPerdu=/.test(expSrc21) &&
        /piste=/.test(expSrc21));
    check('export : contexte 2D perdu détecté pendant la boucle',
        /isContextLost/.test(expSrc21) && /Canvas de rendu perdu/.test(expSrc21));
    check('export : alerte précoce « aucun fragment après 2 s »',
        /aucun fragment après 2 s/.test(expSrc21));
    check('export : sonde alignée sur la vraie session (résolution/débit/découpage)',
        /bitrate: this\.bitrateFor/.test(expSrc21) &&
        /timeslice: 250/.test(expSrc21) && /probeOpts/.test(expSrc21));
    check('export : chaque échec de sonde journalisé avec sa cause',
        /sonde KO — /.test(expSrc21) && /r\.why/.test(expSrc21));

    /* ── v3.34.4 : diagnostic embarqué + reprise sans audio ── */
    check('export : fragments comptés (événements vs octets réels)',
        /dataEvents/.test(expSrc21) && /frag /.test(expSrc21));
    check('export : première peinture du canvas avant la capture',
        /Première peinture AVANT la capture/.test(expSrc21));
    check('export : encodeur muet → reprise SANS AUDIO automatique',
        /restartNoAudio/.test(expSrc21) && /SANS AUDIO/.test(expSrc21) &&
        /noAudio: true/.test(expSrc21));
    check('export : piste de capture morte → arrêt rapide expliqué',
        /Piste de capture vidéo terminée/.test(expSrc21));
    check('export : état enregistreur figé à l’arrêt (avant rec.stop)',
        /st !== \'inactive\'/.test(expSrc21));
    check('export : journal de démarrage (mime/résolution/audio/piste)',
        /Export : session /.test(expSrc21) && /getSettings/.test(expSrc21));
    check('export : erreur enregistreur avec nom (e.error.name)',
        /erreur enregistreur/.test(expSrc21) && /e\.error\.name/.test(expSrc21));

    /* film-canvas : clearRect toujours avant les retours prématurés. */
    const fcSrc21 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-canvas.js'), 'utf8');
    const iDraw21 = fcSrc21.indexOf('function draw(ctx, film, t, res)');
    const iClear21 = fcSrc21.indexOf('clearRect', iDraw21);
    const iNoFilm21 = fcSrc21.indexOf('!film || !Array.isArray(film.scenes)', iDraw21);
    check('film-canvas : clearRect avant tout retour (canvas jamais transparent)',
        iDraw21 >= 0 && iClear21 > iDraw21 && iNoFilm21 > iClear21);

    /* ── v3.34.5 : image cross-origin = canvas verrouillé (cause racine) ──
       Dessiner une URL distante sans CORS « taint » le canvas :
       captureStream() lève SecurityError avant la capture, et un flux déjà
       créé devient immédiatement muet (spec mediacapture-fromelement) →
       « 2353 cadres dessinés, zéro octet ». */
    const pre21 = expSrc21.slice(
        expSrc21.indexOf('Première peinture'),
        expSrc21.indexOf('videoStream = canvas.captureStream(fps)'));
    check('export : peinture initiale SANS image (sinon SecurityError)',
        pre21.length > 0 && !/await stage\.drawFrame\(/.test(pre21) &&
        /fillRect\(0, 0, res\.w, res\.h\)/.test(pre21));
    check('export : captureStream SecurityError expliqué à l’utilisateur',
        /SecurityError/.test(expSrc21) && /verrouillé le/.test(expSrc21) &&
        /captureStream impossible/.test(expSrc21));
    check('export : bus d’export sans piste → vidéo seule (voix navigateur)',
        /if \(audioTracks\.length\)/.test(expSrc21) &&
        /aucune piste audio/.test(expSrc21) && /!audioDest/.test(expSrc21));
    check('export : canvas contaminé détecté au premier cadre (getImageData)',
        /framesDrawn === 1 && ctx\.getImageData/.test(expSrc21));
    check('export : piste muette détectée après capture (canvas tainté)',
        /vtd\.muted/.test(expSrc21) && /Capture muette/.test(expSrc21));
    check('film-canvas : garde d’origine sur fond ET icône (image sale → décor)',
        (fcSrc21.match(/ready && isOriginClean\(img\)/g) || []).length >= 2);
    check('film-canvas : test jetable 1×1 remis à zéro par la largeur',
        /cleanProbe\.width = 1/.test(fcSrc21) && /cleanCache/.test(fcSrc21));
    check('film-canvas : seul SecurityError classe une image non propre',
        /e\.name === 'SecurityError'/.test(fcSrc21));
    check('film-canvas : isOriginClean exposé pour les tests',
        typeof M.FilmCanvas.isOriginClean === 'function');
    check('film-canvas : sans image → rien à dessiner (non propre)',
        M.FilmCanvas.isOriginClean(null) === false);
    check('film-canvas : sans source → propre (rien à contaminer)',
        M.FilmCanvas.isOriginClean({}) === true);
    check('film-canvas : jsdom sans contexte de test → image dessinée',
        M.FilmCanvas.isOriginClean({ src: 'https://x.test/a.png' }) === true);
    const faSrc21 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-assets.js'), 'utf8');
    check('film-assets : images chargées AVEC CORS d’abord, repli sans',
        /crossOrigin = 'anonymous'/.test(faSrc21) &&
        /attempt\(s, true\)/.test(faSrc21) &&
        /attempt\(s, false\)/.test(faSrc21));
    check('film-assets : data:/blob: sans tentative CORS (même origine)',
        /\^\(data:\|blob:\)/.test(faSrc21));

    /* ── b) Scènes : la cible choisie est respectée (Director) ── */
    const raw10 = fixtureRaw();
    raw10.scenes = [];
    for (let i21 = 0; i21 < 10; i21++) {
        raw10.scenes.push({
            title: 'S' + (i21 + 1), durationHint: 4,
            background: { decor: 'abstract', params: {} },
            narration: 'Narration ' + (i21 + 1),
            dialogue: [], elements: [], animation: [], sound: [],
            transition: { in: 'fade', out: 'fade' }
        });
    }
    const trimPlan21 = M.Director.normalize(raw10, { scenesTarget: 6 });
    check('scènes : normalize tronque à la cible (10 → 6)',
        trimPlan21.scenes.length === 6 &&
        trimPlan21.direction.scenesTarget === 6, trimPlan21.scenes.length);
    check('scènes : ids/nombres resequencés après trim',
        trimPlan21.scenes[5].number === 6 && trimPlan21.scenes[5].id === 'mo_scn_6');
    const fpSrc21 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-plan.js'), 'utf8');
    check('FilmPlan : max_tokens 6000 (JSON de 12 scènes non tronqué)',
        /max_tokens:\s*6000/.test(fpSrc21));
    check('FilmPlan : sous-cible signalée honnêtement',
        /au lieu de .* demandées/.test(fpSrc21));

    /* ── v3.34.3 : plan IA — diagnostic + relance si réponse illisible ── */
    const dirSrc21 = fs.readFileSync(path.join(MOTION_DIR, 'core', 'director.js'), 'utf8');
    check('plan IA : réponse illisible diagnostiquée puis relancée une fois',
        /Plan IA : réponse illisible/.test(dirSrc21) &&
        /ask\(info\.finish === 'length' \? 8000 : 6000\)/.test(dirSrc21));
    check('plan IA : erreur passerelle (corps 200 avec error) affichée telle quelle',
        /Passerelle : /.test(dirSrc21) && /info\.error/.test(dirSrc21));
    check('plan IA : contenu en tableau de parties accepté (contentOf)',
        /Array\.isArray\(text\)/.test(dirSrc21));

    const sFetch21 = w.fetch;
    const sCfg21 = w.LSV_CONFIG;
    w.LSV_CONFIG = Object.assign({}, w.LSV_CONFIG || {},
        { LSV_GATEWAY_URL: 'https://gw.test' });
    w.localStorage.setItem('lsv4_account', JSON.stringify({ access_token: 'jwt-test' }));
    const ideaLong21 = 'une idée suffisamment longue pour passer le filtre';
    let calls21 = [];
    const bodyOk21 = JSON.stringify({
        choices: [{ message: { content: fenced }, finish_reason: 'stop' }]
    });
    /* a) 1re réponse vide (tronquée) → relance avec plus de marge → OK. */
    w.fetch = (url, init) => {
        calls21.push(JSON.parse(init.body));
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(calls21.length === 1
                ? { choices: [{ message: { content: '' }, finish_reason: 'length' }] }
                : JSON.parse(bodyOk21))
        });
    };
    const genRetry21 = await Dir.generate(ideaLong21, null).then(p => p).catch(e => e);
    check('plan IA : réponse vide → relance automatique (2 appels)',
        !!(genRetry21 && genRetry21.scenes && calls21.length === 2),
        genRetry21 && genRetry21.message ? genRetry21.message : 'appels=' + calls21.length);
    check('plan IA : troncature → relance avec max_tokens 8000',
        calls21.length === 2 && calls21[1].max_tokens === 8000,
        calls21.length ? calls21[calls21.length - 1].max_tokens : 'aucun');
    /* b) deux réponses sans JSON → erreur avec aperçu de ce qui est venu. */
    calls21 = [];
    w.fetch = () => {
        calls21.push(1);
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
                choices: [{ message: { content: 'Désolé, je ne peux pas produire cela.' },
                    finish_reason: 'stop' }]
            })
        });
    };
    const genBad21 = await Dir.generate(ideaLong21, null).then(p => p).catch(e => e);
    check('plan IA : deux réponses illisibles → erreur avec aperçu réel',
        !!(genBad21 && /illisible/.test(genBad21.message || '') &&
            /Désolé/.test(genBad21.message || '')), genBad21 && genBad21.message);
    check('plan IA : échec double → exactement 2 appels (pas de boucle)',
        calls21.length === 2, calls21.length);
    /* c) 200 avec corps {error} → message du fournisseur, pas « illisible ». */
    calls21 = [];
    w.fetch = () => {
        calls21.push(1);
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ error: { message: 'clé invalide' } })
        });
    };
    const genErr21 = await Dir.generate(ideaLong21, null).then(p => p).catch(e => e);
    check('plan IA : erreur passerelle affichée (une seule tentative)',
        !!(genErr21 && /Passerelle/.test(genErr21.message || '') &&
            /clé invalide/.test(genErr21.message || '')) && calls21.length === 1,
        genErr21 && genErr21.message);
    /* d) contenu en tableau de parties (format fournisseur) accepté. */
    calls21 = [];
    w.fetch = () => {
        calls21.push(1);
        return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({
                choices: [{ message: { content: [{ type: 'text', text: fenced }] },
                    finish_reason: 'stop' }]
            })
        });
    };
    const genParts21 = await Dir.generate(ideaLong21, null).then(p => p).catch(e => e);
    check('plan IA : contenu en tableau de parties → plan valide (1 appel)',
        !!(genParts21 && genParts21.scenes) && calls21.length === 1,
        genParts21 && genParts21.message ? genParts21.message : 'appels=' + calls21.length);
    if (sFetch21 === undefined) delete w.fetch; else w.fetch = sFetch21;
    if (sCfg21 === undefined) delete w.LSV_CONFIG; else w.LSV_CONFIG = sCfg21;
    w.localStorage.removeItem('lsv4_account');

    /* ── c) Storyboard : chargement plan IA + éléments propres ── */
    const mainSrc21 = fs.readFileSync(path.join(MOTION_DIR, 'main.js'), 'utf8');
    check('plan IA : overlay de chargement pendant generate() (storyboard masqué)',
        /setLoading\(true, 'Plan \(IA\)…'\)/.test(mainSrc21));
    check('setPlan : carte Propriétés dépliée (vue Idées visible)',
        /applyFold\(propsCard, false\)/.test(mainSrc21));
    check('sécurité : plus aucun câblage export/import JSON dans main.js',
        !/exportProject/.test(mainSrc21) &&
        !/getElementById\('mo-export'\)/.test(mainSrc21) &&
        !/getElementById\('mo-import'\)/.test(mainSrc21) &&
        !/importJson/.test(mainSrc21));

    const engPlan21 = M.Director.normalize(fixtureRaw(), { format: '16:9' });
    const engScene21 = engPlan21.scenes[0];
    engScene21.elements = [
        { kind: 'decor', key: 'city-day', x: 0.5, y: 0.5, scale: 1 },
        { kind: 'object', key: 'clé-inconnue', x: 0.1, y: 0.1, scale: 1 },
        { kind: 'text', note: 'libre', x: 0.5, y: 0.5, scale: 1 },
        { kind: 'shape', key: 'star', x: 0.25, y: 0.25, scale: 1 }
    ];
    engScene21.layers = [];
    M.SVGEngine.buildSceneLayers(engPlan21, engScene21);
    check('storyboard : décor ignoré (fond déjà peint, plus de boîte grise)',
        !engScene21.layers.some(l => l.type === 'decor'));
    check('storyboard : clé de composant inconnue ignorée',
        !engScene21.layers.some(l => l.svgKey === 'clé-inconnue'));
    check('storyboard : texte placeholder « libre » jamais affiché',
        !engScene21.layers.some(l => l.type === 'text'));
    check('storyboard : composants connus conservés (étoile + persos)',
        engScene21.layers.some(l => l.svgKey === 'star'));
    const star21 = engScene21.layers.find(l => l.svgKey === 'star');
    check('storyboard : coordonnées projetées sur le cadre 16:9 (1920×1080)',
        !!star21 && star21.transform.x === 480 && star21.transform.y === 270,
        star21 && (star21.transform.x + '×' + star21.transform.y));

    /* ── d) Propriétés : vue « Idées » + correctifs durée/décor ── */
    const propPlan21 = M.Director.normalize(fixtureRaw(), null);
    M.SVGEngine.buildLayers(propPlan21);
    propPlan21.scenes[0].imagePrompt = 'photo d’une rue animée à l’aube';
    const ctxProp21 = () => ({
        plan: propPlan21, sceneIndex: 0, selectedLayerId: null,
        onChange: (label, fn) => { fn(propPlan21); },
        onClearSelection: () => {}
    });
    M.PropertiesPanel.render(ctxProp21());
    const pb21 = w.document.getElementById('mo-props-body');
    check('Propriétés : badge durée en lecture (pas de champ technique)',
        !!pb21.querySelector('.pr-badge') && !!pb21.querySelector('.pr-idea'));
    propPlan21.scenes[0].durationSource = 'audio';
    M.PropertiesPanel.render(ctxProp21());
    check('Propriétés : badge « calé sur l’audio » quand durationSource=audio',
        !!pb21.querySelector('.pr-badge-audio'),
        pb21.querySelector('.pr-badge') && pb21.querySelector('.pr-badge').textContent);
    const dirEl21 = pb21.querySelector('[data-label="Direction visuelle"]');
    check('Propriétés : direction visuelle de l’IA affichée',
        !!dirEl21 && dirEl21.textContent === propPlan21.scenes[0].direction,
        dirEl21 && dirEl21.textContent);
    check('Propriétés : prompt d’image affiché (lecture)',
        !!pb21.querySelector('.pr-idea-prompt'));
    check('Propriétés : réglages techniques dans « Réglages avancés » repliés',
        !!pb21.querySelector('details.pr-adv') &&
        !pb21.querySelector('details.pr-adv').hasAttribute('open') &&
        !!pb21.querySelector('#pr-duration'));
    propPlan21.scenes[0].background.imageSrc = 'https://example.com/bg.jpg';
    const decorSel21 = pb21.querySelector('#pr-decor');
    decorSel21.value = 'market';
    decorSel21.dispatchEvent(new w.Event('change', { bubbles: true }));
    check('Propriétés : changement décor → image générée préservée',
        propPlan21.scenes[0].background.decor === 'market' &&
        propPlan21.scenes[0].background.imageSrc === 'https://example.com/bg.jpg',
        propPlan21.scenes[0].background.imageSrc);
    const durIn21 = pb21.querySelector('#pr-duration');
    durIn21.value = '7';
    durIn21.dispatchEvent(new w.Event('change', { bubbles: true }));
    check('Propriétés : durée éditée → durationSource manuel (pas de retour auto)',
        propPlan21.scenes[0].duration === 7 &&
        propPlan21.scenes[0].durationSource === 'manual');
    M.PropertiesPanel.render(Object.assign(ctxProp21(), {
        selectedLayerId: propPlan21.scenes[0].layers[0].id
    }));
    check('Propriétés : couche sélectionnée → avancés dépliés automatiquement',
        pb21.querySelector('details.pr-adv').hasAttribute('open'));

    /* ── e) Rendu : images visibles, sous-titres lisibles ── */
    check('rendu : image de fond à voile léger 16 % (plus de 42 % uniforme)',
        /rgba\(8,8,13,0\.16\)/.test(fcSrc21) &&
        !/fillStyle = 'rgba\(8,8,13,0\.42\)'/.test(fcSrc21));
    check('rendu : dégradés haut (titre) et bas (sous-titres) sur l’image',
        /H \* 0\.24/.test(fcSrc21) && /H \* 0\.55/.test(fcSrc21));
    const iSubs21 = fcSrc21.indexOf('function drawSubs');
    check('rendu : sous-titres canvas avec ombre portée',
        iSubs21 > 0 && fcSrc21.indexOf('shadowColor', iSubs21) > iSubs21);
    const css21 = fs.readFileSync(path.join(MOTION_DIR, 'motion.css'), 'utf8');
    check('CSS : vignette sous les slots (storyboard non assombri)',
        /\.mo-stage::after\s*\{[^}]*z-index:\s*0/.test(css21) &&
        /\.mo-scene-slot\s*\{[^}]*z-index:\s*1/.test(css21));
    check('CSS : bandeau sous-titres en dégradé (image visible au centre)',
        /\.mo-film-subs\s*\{[\s\S]{0,600}?linear-gradient/.test(css21));
    check('CSS : bandeau vide masqué (pas de bande fantôme)',
        /\.mo-film-subs:empty\s*\{[^}]*display:\s*none/.test(css21));

    /* ── f) Voix navigateur : voix FR + repli visible ── */
    check('voix : pickBrowserVoice exposé', typeof VS.pickBrowserVoice === 'function');
    const voices21 = [
        { name: 'Google US English', lang: 'en-US', default: true, localService: false },
        { name: 'Thomas', lang: 'fr-FR', default: false, localService: true },
        { name: 'Amélie', lang: 'fr-FR', default: true, localService: true }
    ];
    w.speechSynthesis = {
        speak() {}, cancel() {}, speaking: false,
        getVoices: () => voices21
    };
    check('voix : voix FR locale par défaut choisie (pas la voix système EN)',
        VS.pickBrowserVoice('fr') === voices21[2]);
    check('voix : aucune voix FR → null (langue système conservée)',
        VS.pickBrowserVoice('de') === null);
    let spoken21 = null;
    w.SpeechSynthesisUtterance = function (t) { this.text = t; this.lang = ''; };
    w.speechSynthesis.speak = u => { spoken21 = u; };
    check('voix : speak() attribue une voix FR explicite à l’utterance',
        VS.speak('bonjour tout le monde') === true &&
        !!spoken21 && spoken21.lang === 'fr-FR' &&
        spoken21.voice === voices21[2],
        spoken21 && (spoken21.lang + '/' + (spoken21.voice && spoken21.voice.name)));
    delete w.speechSynthesis;
    delete w.SpeechSynthesisUtterance;
    VS.stopSpeak();
    check('voix : statut UI honnête « Voix navigateur (repli…) »',
        /Voix navigateur \(repli/.test(mainSrc21) &&
        /ttsFallback/.test(mainSrc21));
    check('voix : cause du repli conservée sur la piste (narrateur + dialogue)',
        /ttsFallback = res\.fallback/.test(
            fs.readFileSync(path.join(MOTION_DIR, 'audio', 'narrator.js'), 'utf8')) &&
        /ttsFallback = res\.fallback/.test(
            fs.readFileSync(path.join(MOTION_DIR, 'audio', 'dialogue.js'), 'utf8')));
    check('voix : badge « voix navigateur » sur la piste concernée',
        /voix navigateur' : ''/.test(mainSrc21) ||
        /· voix navigateur/.test(mainSrc21));

    check('zéro erreur console après la section 21', page.errors.length === 0,
        page.errors.join(' | '));

    /* ── §22 — v3.34.6 : images propres via le dépôt média + audio honnête ──
       Le CDN du fournisseur ne renvoie AUCUN CORS : dessinée telle quelle,
       l'image contamine le canvas (captureStream) et v3.34.5 l'écartait de
       l'export (décor à la place). Le dépôt média (/v1/media) renvoie les
       octets en blob: — même origine — le canvas reste « origin-clean » et
       l'image est dessinée. Côté son : avertissement qui dit la VRAIE cause. */
    const imgSrc22 = fs.readFileSync(path.join(MOTION_DIR, 'core', 'image-service.js'), 'utf8');
    const faSrc22 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-assets.js'), 'utf8');
    const expSrc22 = fs.readFileSync(path.join(MOTION_DIR, 'render', 'exporter.js'), 'utf8');
    const vsSrc22 = fs.readFileSync(path.join(MOTION_DIR, 'audio', 'voice-service.js'), 'utf8');
    const piperSrc22 = fs.readFileSync(path.join(MOTION_DIR, 'vendor', 'piper', 'piper-tts-web.js'), 'utf8');

    check('images : fetchClean exposé par ImageService',
        typeof M.ImageService.fetchClean === 'function');
    check('images : fetchClean passe par /v1/media authentifié (JWT)',
        /\/v1\/media\?u=/.test(imgSrc22) && /'Bearer ' \+ token/.test(imgSrc22));
    check('images : échec non mis en cache (récupération après déploiement)',
        imgSrc22.indexOf('proxyCache.set(s, obj)') >
        imgSrc22.indexOf('if (!blob || !blob.size)'));

    /* Chaîne de préchargement : data:/blob: direct → CORS → dépôt média → sans CORS. */
    const iData22 = faSrc22.indexOf('/^(data:|blob:)/i.test(s)');
    const iCors22 = faSrc22.indexOf('const cors = await attempt(s, true)');
    const iProxy22 = faSrc22.indexOf('M.ImageService.fetchClean(s)');
    const iPlain22 = faSrc22.lastIndexOf('finish(await attempt(s, false))');
    check('images : preloadImage chaîne CORS → dépôt média → sans CORS',
        iData22 > 0 && iCors22 > iData22 && iProxy22 > iCors22 && iPlain22 > iProxy22,
        [iData22, iCors22, iProxy22, iPlain22].join('/'));
    check('images : data:/blob: jamais envoyés au proxy (déjà même origine)',
        iData22 > 0 && iData22 < iCors22);

    /* Runtime fetchClean : replis honnêtes puis appel simulé complet. */
    const w22 = page.dom.window;
    const accKey22 = 'lsv4_account';
    const prevAcc22 = w22.localStorage.getItem(accKey22);
    const prevCfg22 = w22.LSV_CONFIG;
    const prevFetch22 = w22.fetch;
    const prevCreate22 = w22.URL.createObjectURL;
    const calls22 = [];
    try {
        w22.LSV_CONFIG = {};
        w22.localStorage.removeItem(accKey22);
        const url22 = 'https://platform-outputs.agnes-ai.space/img.png';
        check('images : fetchClean hors https → \'\' (pas de proxy inutile)',
            (await M.ImageService.fetchClean('http://insecure.test/a.png')) === '');
        check('images : fetchClean sans passerelle → \'\' (repli sans CORS)',
            (await M.ImageService.fetchClean(url22)) === '');
        w22.localStorage.setItem(accKey22, JSON.stringify({ access_token: 'jwt-22' }));
        w22.LSV_CONFIG = { LSV_GATEWAY_URL: 'https://gw.test/', SUPABASE_ANON_KEY: 'anon-22' };
        w22.URL.createObjectURL = () => 'blob:lsv-clean-22';
        w22.fetch = (u, o) => {
            calls22.push(String(u));
            const h = (o && o.headers) || {};
            if (String(u) === 'https://gw.test/v1/media?u=' + encodeURIComponent(url22) &&
                h.Authorization === 'Bearer jwt-22') {
                return Promise.resolve({ ok: true, status: 200, blob: async () => ({ size: 4 }) });
            }
            return Promise.resolve({ ok: false, status: 404, blob: async () => ({ size: 0 }) });
        };
        const obj22 = await M.ImageService.fetchClean(url22);
        check('images : fetchClean appelle /v1/media avec l\'URL encodée',
            calls22.length === 1 &&
            calls22[0] === 'https://gw.test/v1/media?u=' + encodeURIComponent(url22),
            calls22.join(' | '));
        check('images : fetchClean renvoie un objectURL blob: (même origine)',
            obj22 === 'blob:lsv-clean-22', obj22);
        const obj22b = await M.ImageService.fetchClean(url22);
        check('images : second appel servi du cache (un seul appel réseau)',
            obj22b === obj22 && calls22.length === 1, calls22.length);
        const fail22 = await M.ImageService.fetchClean('https://platform-outputs.agnes-ai.space/other.png');
        check('images : réponse non-ok → \'\' sans mise en cache (récupération possible)',
            fail22 === '' && calls22.length === 2, fail22 + '/' + calls22.length);
    } finally {
        if (prevFetch22 === undefined) delete w22.fetch; else w22.fetch = prevFetch22;
        if (prevCreate22 === undefined) delete w22.URL.createObjectURL;
        else w22.URL.createObjectURL = prevCreate22;
        w22.LSV_CONFIG = prevCfg22;
        if (prevAcc22 === null) w22.localStorage.removeItem(accKey22);
        else w22.localStorage.setItem(accKey22, prevAcc22);
    }

    /* Avertissement audio : la VRAIE cause (voix navigateur = aucun fichier),
       avec la raison Piper recopiée — pas de « refusée par ce navigateur »
       mensongère quand il n'existe aucun octet audio à enregistrer. */
    const iWarn22 = expSrc22.indexOf('if (audioSkipped)');
    const warnBlk22 = expSrc22.slice(iWarn22, expSrc22.indexOf('return out;', iWarn22));
    check('export : voix navigateur → avertissement avec la raison Piper (ttsFallback)',
        /Voix non exportées/.test(warnBlk22) &&
        /Piper indisponible/.test(warnBlk22) &&
        /ttsFallback/.test(warnBlk22));
    check('export : plan muet = aucun avertissement (le silence est attendu)',
        /else if \(vTracks\.length\)/.test(warnBlk22) && !/\} else \{/.test(warnBlk22),
        warnBlk22.slice(0, 80));

    /* Piper résilient : jamais de cache OPFS empoisonné, instance relançable. */
    check('piper : réponse d\'erreur rejetée (jamais écrite en cache OPFS)',
        /if \(!res\.ok\) throw new Error/.test(piperSrc22));
    check('piper : init en échec → instance jetée (reprise sans rechargement)',
        /_TtsSession\._instance = null/.test(piperSrc22));
    check('voix : cause Piper recopiée dans le message (ttsFallback diagnostique)',
        (vsSrc22.match(/causeOf\(e\)/g) || []).length >= 3);

    /* Smoke : preloadImage résout toujours (timeout honnête, jamais de hang). */
    const pre22 = await M.FilmAssets.preloadImage('https://slow.test/x.png', 60);
    check('images : preloadImage résout null sans contexte réseau (timeout)',
        pre22 === null, String(pre22));

    check('zéro erreur console après la section 22', page.errors.length === 0,
        page.errors.join(' | '));

    /* ── §23 — v3.34.7 : cause Piper transportée + diagnostic images in-app ──
       Retour utilisateur de v3.34.6 : l'avertissement s'affiche mais SANS la
       raison Piper (exportPlan reconstruit les pistes sans ttsFallback, et
       prepare ne stockait pas res.fallback), et les images ne viennent toujours
       pas sans AUCUNE trace dans le journal (isOriginClean ne loggeait qu'en
       console.warn, invisible sans F12). On transporte la cause de bout en bout
       et chaque échec de la chaîne image devient une ligne du journal Motion. */
    const faSrc23 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-assets.js'), 'utf8');
    const fpSrc23 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-player.js'), 'utf8');
    const imgSrc23 = fs.readFileSync(path.join(MOTION_DIR, 'core', 'image-service.js'), 'utf8');
    const fcSrc23 = fs.readFileSync(path.join(MOTION_DIR, 'film', 'film-canvas.js'), 'utf8');

    check('voix : prepare stocke la cause du repli sur la scène (ttsFallback)',
        /sc\.ttsFallback = res\.fallback \|\| null/.test(faSrc23));
    check('voix : succès piper sans secours remet ttsFallback à null (pas de cause périmée)',
        /sc\.ttsFallback = res\.fallback \|\| null/.test(faSrc23));
    check('voix : exportPlan recopie ttsFallback sur les deux branches de piste',
        (fpSrc23.match(/ttsFallback: sc\.ttsFallback \|\| null/g) || []).length >= 2);
    check('images : timeout 90 s (chaîne CORS + dépôt média + repli sans CORS)',
        /IMAGE_TIMEOUT = 90000/.test(faSrc23));
    check('images : hydrate signale une image demandée mais jamais générée',
        /jamais générée — décor/.test(faSrc23));
    check('images : hydrate signale une image introuvable (délai dépassé)',
        /image introuvable \(délai/.test(faSrc23));
    check('images : refus du dépôt média journalisé (motif unique, une ligne)',
        /function logProxyFailure\(why\)/.test(imgSrc23) &&
        /dépôt média refusé/.test(imgSrc23) &&
        /M\.App\.log/.test(imgSrc23));
    check('images : image non autorisée → journal in-app (pas seulement console.warn)',
        /sans autorisation CORS/.test(fcSrc23) && /M\.App\.log/.test(fcSrc23));

    /* Runtime : le refus HTTP du dépôt média arrive DANS le journal (spy). */
    const logs23 = [];
    const prevApp23 = M.App;
    const prevFetch23 = w22.fetch;
    const prevCfg23 = w22.LSV_CONFIG;
    const prevAcc23 = w22.localStorage.getItem(accKey22);
    M.App = Object.assign({}, M.App, { log: function (m) { logs23.push(String(m)); } });
    try {
        w22.localStorage.setItem(accKey22, JSON.stringify({ access_token: 'jwt-23' }));
        w22.LSV_CONFIG = { LSV_GATEWAY_URL: 'https://gw.test' };
        w22.fetch = function () { return Promise.resolve({ ok: false, status: 400 }); };
        const f23 = await M.ImageService.fetchClean('https://platform-outputs.agnes-ai.space/diag-23.png');
        check('images : refus HTTP 400 du dépôt média journalisé avec le motif exact',
            f23 === '' && logs23.some(l =>
                l.indexOf('dépôt média refusé') >= 0 && l.indexOf('liste blanche') >= 0),
            logs23.join(' | '));
    } finally {
        M.App = prevApp23;
        if (prevFetch23 === undefined) delete w22.fetch; else w22.fetch = prevFetch23;
        w22.LSV_CONFIG = prevCfg23;
        if (prevAcc23 === null) w22.localStorage.removeItem(accKey22);
        else w22.localStorage.setItem(accKey22, prevAcc23);
    }

    /* Runtime hydrate : une scène avec imagePrompt mais sans imageUrl est dite. */
    const hydLines23 = [];
    const film23 = {
        titre: 'Test 23',
        scenes: [{ id: 's1', imagePrompt: 'une scène dessinée', dialogue: '' }]
    };
    const hydOut23 = await M.FilmAssets.hydrate(film23, {
        log: function (m) { hydLines23.push(String(m)); }
    });
    check('images : hydrate journalise « jamais générée » pour imagePrompt orphelin',
        hydOut23 === film23 && hydLines23.some(l => l.indexOf('jamais générée') >= 0),
        hydLines23.join(' | '));

    check('zéro erreur console après la section 23', page.errors.length === 0,
        page.errors.join(' | '));

    /* ── Bilan ── */
    const fails = results.filter(r => !r.ok);
    console.log('\n' + results.length + ' tests, ' + (results.length - fails.length) +
        ' OK, ' + fails.length + ' ÉCHEC(S)');
    if (fails.length) {
        fails.forEach(f => console.log('  FAIL ' + f.label + '  [' + f.extra + ']'));
        process.exitCode = 1;
    }
})();

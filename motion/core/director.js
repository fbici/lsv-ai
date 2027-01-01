/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Directeur IA (AI Creative Director)
   ───────────────────────────────────────────────────────────────────────────
   Reçoit une idée et prépare un plan de production structuré :
   personnalités, décors, scènes, dialogues, narration, instructions visuelles
   et d'animation, indications sonores.

   - Appel via la passerelle existante (`/v1/chat/completions`, quota chat,
     compte connecté) — même chemin que ScenarioService, aucune clé côté client.
   - Réponse en JSON strict : extraction robuste puis normalisation puis
     validation (`Schema.validatePlan`). Jamais de texte libre exploité.
   - `fromScenario` convertit un scénario/storyboard existant en plan.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const S = () => M.Schema;

    const SYSTEM = [
        'Tu es Directeur de création pour LSV Motion Studio : un studio de',
        'vidéos animées SVG (scènes vectorielles, personnages, décors,',
        'animation, voix off et dialogues).',
        '',
        'Tu réponds UNIQUEMENT en JSON valide, sans markdown, avec la',
        'structure exacte demandée. Chaque scène décrit ce qui se VOIT',
        '(visuel vectoriel simple : formes, personnages, décors) et ce qui',
        's\'ENTEND (narration, répliques). Les éléments visuels utilisent des',
        'clés de composants connues ; la position est relative (0..1) dans',
        'le cadre. Français, concret, tournable, sans jargon d\'outil.'
    ].join('\n');

    function promptFor(idea, direction) {
        const d = direction || S().defaultDirection();
        const target = Number(d.scenesTarget) > 0 ? Number(d.scenesTarget) : 0;
        return [
            'Idée de l\'utilisateur : « ' + idea + ' »',
            '',
            'Direction artistique :',
            '- style graphique : ' + d.style,
            '- format : ' + d.format,
            '- narration : ' + (d.narration === 'narrator' ? 'voix off unique' : 'dialogues entre personnages'),
            '- ton : ' + (d.tone || 'neutre'),
            '- nombre de scènes : ' + (target ? target + ' (respecte ce nombre)' : '3 à 6 (libre)'),
            '- style d\'animation : ' + d.animationStyle,
            '- langue : ' + d.language,
            '',
            'Réponds en JSON avec cette structure exacte :',
            '{',
            '  "title": "titre (≤120)",',
            '  "logline": "accroche (≤300)",',
            '  "characters": [',
            '    { "name": "nom", "description": "description",',
            '      "palette": { "skin": "#hex", "hair": "#hex", "primary": "#hex", "secondary": "#hex" },',
            '      "outfit": { "type": "casual|formal|work|sport", "colors": { "shirt": "#hex", "pants": "#hex" } },',
            '      "voiceGender": "male|female" }',
            '  ],',
            '  "scenes": [',
            '    { "title": "titre de scène",',
            '      "durationHint": 6,',
            '      "background": { "decor": "city-day|city-night|home|office|nature|studio|market|abstract", "params": {} },',
            '      "imagePrompt": "English photo description of the scene background (for AI image generation)",',
            '      "narration": "texte du narrateur (vide si dialogues seuls)",',
            '      "dialogue": [ { "character": "nom du personnage", "text": "réplique",',
            '                      "expression": "joy|sadness|anger|surprise|fear|reflection|determination",',
            '                      "gesture": "idle|walk|run|jump|rotate|point|talk|react" } ],',
            '      "direction": "description visuelle concise",',
            '      "elements": [ { "kind": "decor|character|object|shape|text", "key": "clé composant",',
            '                      "x": 0.5, "y": 0.8, "scale": 1, "note": "libre" } ],',
            '      "animation": [ { "element": "clé ou nom", "kind": "enter|move|gesture|exit",',
            '                       "at": 0.3, "effect": "fade-up|slide-in|bounce|talk" } ],',
            '      "sound": [ { "kind": "sfx|ambience", "name": "crowd|birds|wind", "at": 0.5 } ],',
            '      "transition": { "in": "fade|slide-left|slide-right|zoom|cut", "out": "fade" } }',
            '  ]',
            '}',
            '',
            'Règles : ' + (target ? target + ' scènes (exactement)' : '3 à 6 scènes') +
                ' ; 1 à 3 personnages ; les positions x,y sont',
            'des ratios 0..1 ; durée de scène entre 2 et 30 secondes ; les clés',
            'd\'éléments doivent être connues : shapes = rect-soft|circle|star|arrow ;',
            'objects = phone|laptop|cup|book|bulb|clock|chair|table|box|bag|car|door|sign|plant|money|ball ;',
            'buildings = building-shop|building-tall ; sinon "generic".'
        ].join('\n');
    }

    /* Extraction JSON robuste : blocs markdown, accolades manquantes
       (réparation par équilibrage des paires ouvertes hors chaînes). */
    function closeJson(s) {
        const stack = [];
        let inStr = false, esc = false;
        for (let i = 0; i < s.length; i++) {
            const ch = s[i];
            if (inStr) {
                if (esc) esc = false;
                else if (ch === '\\') esc = true;
                else if (ch === '"') inStr = false;
                continue;
            }
            if (ch === '"') inStr = true;
            else if (ch === '{') stack.push('}');
            else if (ch === '[') stack.push(']');
            else if (ch === '}' || ch === ']') stack.pop();
        }
        let out = s;
        if (inStr) out += '"';
        while (stack.length) out += stack.pop();
        return out;
    }

    function extractJson(text) {
        if (!text) return null;
        let c = String(text).trim();
        const fm = c.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (fm) c = fm[1].trim();
        const fb = c.indexOf('{');
        if (fb < 0) return null;
        c = c.slice(fb);
        try { return JSON.parse(c); } catch (e) {}
        try { return JSON.parse(closeJson(c)); } catch (e) {}
        try { return JSON.parse(c.slice(0, c.lastIndexOf('}') + 1)); } catch (e) {}
        return null;
    }

    const clamp = (v, max) => String(v == null ? '' : v).slice(0, max);
    const hex = (v, fallback) => {
        const s = String(v || '').trim();
        return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
    };
    const enumOf = (v, list, fallback) => {
        const s = String(v || '').trim();
        return list.indexOf(s) >= 0 ? s : fallback;
    };
    const num = (v, fallback, min, max) => {
        const n = Number(v);
        if (!isFinite(n)) return fallback;
        if (min != null && n < min) return min;
        if (max != null && n > max) return max;
        return n;
    };

    /* Normalisation d'une réponse IA (ou d'un objet déjà parsé) en plan
       conforme au schéma. Rejette un plan vide ; ne lève jamais d'exception
       sur un champ manquant (repli sur la valeur par défaut). */
    function normalize(raw, direction) {
        const Sch = S();
        if (!raw || typeof raw !== 'object') throw new Error('Réponse illisible');
        const d = Object.assign(Sch.defaultDirection(), direction || {});
        d.resolution = Sch.FORMATS[d.format] || Sch.FORMATS['9:16'];
        d.format = Sch.FORMATS[d.format] ? d.format : '9:16';
        d.narration = enumOf(d.narration, Sch.NARRATION_MODES, 'dialogue');
        d.fps = Sch.FPS.indexOf(Number(d.fps)) >= 0 ? Number(d.fps) : 30;
        d.scenesTarget = Math.max(0, Math.min(Sch.LIMITS.SCENES_MAX,
            Number(d.scenesTarget) || 0));

        const nameToId = {};
        const characters = (Array.isArray(raw.characters) ? raw.characters : [])
            .filter(c => c && String(c.name || '').trim())
            .slice(0, Sch.LIMITS.CHARACTERS_MAX)
            .map((c, i) => {
                const id = 'mo_chr_' + (i + 1);
                nameToId[String(c.name).trim()] = id;
                return {
                    id: id,
                    name: clamp(c.name, 60),
                    description: clamp(c.description, 400),
                    palette: {
                        skin: hex(c.palette && c.palette.skin, '#e8b88a'),
                        hair: hex(c.palette && c.palette.hair, '#1a1a1a'),
                        primary: hex(c.palette && c.palette.primary, '#0d9488'),
                        secondary: hex(c.palette && c.palette.secondary, '#0f172a')
                    },
                    outfit: {
                        type: enumOf(c.outfit && c.outfit.type, ['casual', 'formal', 'work', 'sport'], 'casual'),
                        colors: {
                            shirt: hex(c.outfit && c.outfit.colors && c.outfit.colors.shirt,
                                hex(c.palette && c.palette.primary, '#0d9488')),
                            pants: hex(c.outfit && c.outfit.colors && c.outfit.colors.pants,
                                hex(c.palette && c.palette.secondary, '#0f172a'))
                        }
                    },
                    voice: {
                        provider: 'default',
                        voiceId: '',
                        gender: enumOf(c.voiceGender, ['male', 'female'], 'female'),
                        language: d.language,
                        rate: 1, pitch: 1
                    },
                    defaultExpression: 'determination',
                    defaultPose: 'idle'
                };
            });

        const scenes = (Array.isArray(raw.scenes) ? raw.scenes : [])
            .filter(s => s && (s.title || s.narration || (s.dialogue && s.dialogue.length)))
            .slice(0, Sch.LIMITS.SCENES_MAX)
            .map((s, i) => {
                const sid = 'mo_scn_' + (i + 1);
                const dialogue = (Array.isArray(s.dialogue) ? s.dialogue : [])
                    .filter(l => l && l.text)
                    .map(l => ({
                        characterId: nameToId[String(l.character || '').trim()] || null,
                        text: clamp(l.text, Sch.LIMITS.DIALOGUE_MAX),
                        expression: enumOf(l.expression, Sch.EXPRESSIONS, 'determination'),
                        gesture: enumOf(l.gesture, Sch.GESTURES, 'idle'),
                        start: null,
                        duration: null
                    }));
                const background = s.background && s.background.decor
                    ? {
                        decor: enumOf(s.background.decor, Sch.DECORS, 'abstract'),
                        params: (s.background.params && typeof s.background.params === 'object')
                            ? s.background.params : {},
                        imageSrc: (s.background.imageSrc &&
                            /^(https?:\/\/|data:image\/)/i.test(String(s.background.imageSrc)))
                            ? String(s.background.imageSrc) : ''
                    }
                    : { decor: 'abstract', params: {}, imageSrc: '' };
                const animation = (Array.isArray(s.animation) ? s.animation : [])
                    .filter(a => a && a.kind)
                    .slice(0, 30)
                    .map(a => ({
                        layerId: null,
                        target: clamp(a.element || '', 80),
                        kind: enumOf(a.kind, ['enter', 'move', 'gesture', 'exit'], 'enter'),
                        at: num(a.at, 0, 0, 300),
                        effect: clamp(a.effect || 'fade-up', 40)
                    }));
                const sound = (Array.isArray(s.sound) ? s.sound : [])
                    .filter(x => x && x.name).slice(0, 10)
                    .map(x => ({
                        kind: enumOf(x.kind, ['sfx', 'ambience'], 'sfx'),
                        name: clamp(x.name, 40),
                        at: num(x.at, 0, 0, 300),
                        volume: num(x.volume, 0.6, 0, 1)
                    }));
                const transition = {
                    in: enumOf(s.transition && s.transition.in, Sch.TRANSITIONS, 'fade'),
                    out: enumOf(s.transition && s.transition.out, Sch.TRANSITIONS, 'fade')
                };
                return {
                    id: sid,
                    number: i + 1,
                    title: clamp(s.title || 'Scène ' + (i + 1), Sch.LIMITS.TITLE_MAX),
                    duration: num(s.durationHint, 6, Sch.LIMITS.SCENE_MIN, Sch.LIMITS.SCENE_MAX),
                    durationSource: 'manual',
                    background: background,
                    layers: [],
                    narration: clamp(s.narration, Sch.LIMITS.NARRATION_MAX),
                    dialogue: dialogue,
                    camera: { zoom: 1, pan: { x: 0, y: 0 }, moves: [] },
                    transition: transition,
                    animation: animation,
                    sound: sound,
                    subtitleCues: [],
                    /* Métadonnées d'origine IA, conservées pour la génération
                       de scènes (Sprint 2 : le moteur SVG s'en nourrit). */
                    direction: clamp(s.direction, 600),
                    imagePrompt: clamp(s.imagePrompt, 300),
                    elements: (Array.isArray(s.elements) ? s.elements : []).slice(0, 40)
                };
            });

        if (!scenes.length) throw new Error('Aucune scène');

        /* v3.34 : la cible de scènes choisie par l'utilisateur est respectée
           — l'IA renvoie trop ? on tronque. Trop peu ? on le signale (jamais
           de scène artificielle, le plan reste honnête). */
        if (d.scenesTarget > 0 && scenes.length > d.scenesTarget) {
            scenes.length = d.scenesTarget;
            scenes.forEach((s, i) => { s.number = i + 1; });
        }

        return {
            id: Sch.uid('prj'),
            version: 1,
            name: clamp(raw.title || 'Projet Motion', Sch.LIMITS.TITLE_MAX),
            idea: '',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            direction: d,
            scenario: {
                title: clamp(raw.title, Sch.LIMITS.TITLE_MAX),
                logline: clamp(raw.logline, Sch.LIMITS.LOGLINE_MAX)
            },
            characters: characters,
            scenes: scenes,
            audio: Sch.defaultAudio(),
            subtitles: {
                enabled: true, style: 'social', fontFamily: 'Inter',
                fontSize: 42, color: '#ffffff',
                background: 'rgba(0,0,0,0.55)', position: 'bottom', burnIn: true
            },
            assets: { audio: [] }
        };
    }


    /* v3.34.11 : un seul nouvel essai après 6 s si le fournisseur répond
       500/502/503 (indisponibilité brève du modèle). Les autres statuts
       ne sont pas rejoués. Le quota est remboursé côté passerelle. */
    const RETRY_STATUS_34_11 = [500, 502, 503];
    async function fetchWithRetry(doFetch) {
        let res = await doFetch();
        if (res && RETRY_STATUS_34_11.indexOf(res.status) !== -1) {
            await new Promise(r => setTimeout(r, 6000));
            res = await doFetch();
        }
        return res;
    }
    function sessionToken() {
        try {
            const a = JSON.parse(localStorage.getItem('lsv4_account') || 'null');
            return a && a.access_token ? String(a.access_token) : '';
        } catch (e) { return ''; }
    }

    function config() {
        return window.LSV_CONFIG || {};
    }

    /* Contenu textual d'une réponse : chaîne classique ou tableau de
       parties (certains fournisseurs), + finish_reason et erreur éventuelle
       du corps (200 avec `error` : passerelle ou fournisseur). */
    function contentOf(data) {
        const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
        const msg = choice && choice.message ? choice.message : null;
        let text = msg ? msg.content : undefined;
        if (Array.isArray(text)) {
            text = text.map(p => (p && (p.text != null ? p.text : p.content)) || '').join('');
        }
        return {
            text: text == null ? '' : String(text),
            finish: (choice && choice.finish_reason) || '',
            error: (data && data.error) || null
        };
    }

    /* Aperçu court et lisible de la réponse reçue (erreur honnête). */
    function previewOf(text, finish) {
        const t = String(text || '').replace(/\s+/g, ' ').trim();
        if (t) return '« ' + t.slice(0, 120) + (t.length > 120 ? '…' : '') + ' »';
        if (finish === 'length') return 'réponse tronquée (max_tokens)';
        return 'réponse vide';
    }

    /* Génération d'un plan à partir d'une idée (réseau réel requis :
       compte connecté + passerelle. Lève une Error au message français.
       v3.34.3 : une réponse illisible (JSON absent) est diagnostiquée en
       console puis RELANCÉE une fois — un échantillon raté en rate souvent
       un second ; troncature (finish=length) → plus de marge. */
    async function generate(idea, direction) {
        const token = (M.Session && typeof M.Session.token === 'function')
            ? await M.Session.token() : sessionToken();
        if (!token) throw new Error('Connexion requise : connecte-toi pour générer un plan.');
        const text = String(idea || '').trim();
        if (text.length < 8) throw new Error('Décris ton idée en quelques mots (8 caractères minimum).');
        const cfg = config();
        const base = String(cfg.LSV_GATEWAY_URL || '').replace(/\/+$/, '');
        if (!base) throw new Error('Passerelle non configurée.');

        const headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token };
        if (cfg.SUPABASE_ANON_KEY) headers.apikey = cfg.SUPABASE_ANON_KEY;

        const ask = async maxTokens => {
            const res = await fetchWithRetry(() => fetch(base + '/v1/chat/completions', {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({
                    model: 'agnes-2.5-flash',
                    messages: [
                        { role: 'system', content: SYSTEM },
                        { role: 'user', content: promptFor(text, direction) }
                    ],
                    temperature: 0.8,
                    max_tokens: maxTokens,
                    response_format: { type: 'json_object' }
                })
            }));
            if (!res.ok) {
                let body = '';
                try { body = await res.text(); } catch (e) {}
                throw new Error('HTTP ' + res.status + ' — ' + body.slice(0, 160));
            }
            const data = await res.json();
            const info = contentOf(data);
            if (info.error) {
                const em = (info.error && (info.error.message || info.error.msg)) ||
                    JSON.stringify(info.error);
                throw new Error('Passerelle : ' + String(em).slice(0, 160));
            }
            return info;
        };

        let info = await ask(6000);
        let plan = info.text ? extractJson(info.text) : null;
        if (!plan) {
            console.warn('[Motion] Plan IA : réponse illisible — finish=' +
                (info.finish || '?') + ' · ' + previewOf(info.text, info.finish));
            info = await ask(info.finish === 'length' ? 8000 : 6000);
            plan = info.text ? extractJson(info.text) : null;
            if (!plan) {
                console.warn('[Motion] Plan IA : seconde réponse illisible — finish=' +
                    (info.finish || '?') + ' · ' + previewOf(info.text, info.finish));
            }
        }
        if (!plan) {
            throw new Error('Réponse illisible : le modèle n’a pas renvoyé de JSON ' +
                'exploitable (' + previewOf(info.text, info.finish) + '). Réessaie.');
        }
        plan = normalize(plan, direction);
        plan.idea = text;
        const v = S().validatePlan(plan);
        if (!v.ok) throw new Error('Plan invalide : ' + v.errors[0]);
        return plan;
    }

    /* Conversion d'un scénario existant (Studio de scénarios / Storyboard)
       en plan Motion. Les descriptions alimentent la direction visuelle ;
       aucun personnage n'est inventé (l'utilisateur en ajoute ou une
       génération IA complète les créera). */
    function fromScenario(scenario, direction) {
        const Sch = S();
        if (!scenario || !Array.isArray(scenario.scenes) || !scenario.scenes.length) {
            throw new Error('Scénario vide');
        }
        const raw = {
            title: scenario.title || 'Projet Motion',
            logline: scenario.logline || '',
            characters: [],
            scenes: scenario.scenes.map(sc => ({
                title: sc.title,
                durationHint: 6,
                background: { decor: 'abstract', params: {} },
                narration: sc.description || '',
                dialogue: [],
                direction: sc.description || sc.prompt || '',
                elements: [],
                animation: [],
                sound: [],
                transition: { in: 'fade', out: 'fade' }
            }))
        };
        const plan = normalize(raw, direction);
        plan.idea = scenario.logline || scenario.title || '';
        const v = Sch.validatePlan(plan);
        if (!v.ok) throw new Error('Plan invalide : ' + v.errors[0]);
        return plan;
    }

    M.Director = {
        SYSTEM, promptFor, extractJson, contentOf, previewOf,
        normalize, generate, fromScenario, sessionToken
    };
})();

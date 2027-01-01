/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — plan de film (phase 1 : moteur de génération vidéo)
   ───────────────────────────────────────────────────────────────────────────
   Demande au Directeur IA un plan de VIDÉO vertical (1080×1920) structuré en
   scènes à layout : hero | chiffre | citation | liste | versus | icone.

   - Réponse en JSON strict, extraction ROBUSTE : blocs markdown, guillemets
     intelligents, virgules finales, quotes simples ciblées, accolades
     manquantes (équilibrage), puis repli scène par scène (`extractScenesManually`).
   - Normalisation tolérante : jamais d'exception sur un champ manquant,
     clamps systématiques, layouts inconnus → hero.
   - Appel via la passerelle existante (`/v1/chat/completions`, quota chat,
     compte connecté) — même chemin que Director, aucune clé côté client.
   Modèle exposé : window.LSVMotion.FilmPlan.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const LAYOUTS = ['hero', 'chiffre', 'citation', 'liste', 'versus', 'icone'];

    const SYSTEM = [
        'Tu es Directeur de création pour LSV Motion Studio : tu écris des',
        'plans de vidéos VERTICALES (1080×1920, 9:16) découpées en scènes',
        'typographiques animées (titres, chiffres, citations, listes,',
        'comparaisons, icônes).',
        '',
        'Tu réponds UNIQUEMENT en JSON valide, sans markdown, sans commentaire,',
        'avec la structure exacte demandée. Français, concret, percutant,',
        'phrases courtes. Chaque scène est une carte visuelle autonome : ce',
        'qui se VOIT (texte court) et ce qui s\'ENTEND (dialogue dit à voix',
        'haute, 1 à 3 phrases).'
    ].join('\n');

    function promptFor(subject, opts) {
        const o = opts || {};
        const target = Number(o.scenes) > 0 ? Math.min(12, Math.round(Number(o.scenes))) : 0;
        return [
            'Sujet de la vidéo : « ' + subject + ' »',
            '',
            'Réponds en JSON avec cette structure exacte :',
            '{',
            '  "titre": "titre du film (≤80)",',
            '  "scenes": [',
            '    {',
            '      "layout": "hero|chiffre|citation|liste|versus|icone",',
            '      "titre": "titre de la scène (≤80, vide si non utilisé)",',
            '      "sousTitre": "phrase courte (≤160, vide si non utilisé)",',
            '      "kicker": "petite étiquette majuscules (hero, ≤40)",',
            '      "chiffre": 42,',
            '      "items": ["élément de liste", "…"],',
            '      "gauche": "côté gauche (versus, ≤60)",',
            '      "droite": "côté droit (versus, ≤60)",',
            '      "auteur": "auteur de la citation (≤60)",',
            '      "icone": "prefixe:nom d\'icône Iconify, ex: ph:rocket-launch",',
            '      "dialogue": "texte dit à voix haute (≤600, vide si muet)",',
            '      "imagePrompt": "description photo anglaise du fond (9:16, ≤300)",',
            '      "imageAccentPrompt": "accent visuel optionnel (≤300, sinon vide)"',
            '    }',
            '  ]',
            '}',
            '',
            'Règles des layouts :',
            '- hero : kicker + titre + sousTitre (ouverture / conclusion).',
            '- chiffre : chiffre + titre (statistique marquante, 0-9999).',
            '- citation : titre ou sousTitre = la citation + auteur.',
            '- liste : titre + 3 à 6 items courts.',
            '- versus : gauche vs droite (contraste, prix, avant/après…).',
            '- icone : icone + titre + sousTitre.',
            '',
            'Règles générales : ' + (target ? target + ' scènes (exactement)' :
                '4 à 8 scènes') +
            ' ; au moins 2 layouts différents ; une seule scène hero en ouverture ;',
            'chaque scène a un dialogue court et naturel (sauf une scène muette max) ;',
            'imagePrompt obligatoire sur la majorité des scènes (photo sombre,',
            'contrastée, sans texte dans l\'image) ; jamais de markdown, jamais de',
            'commentaire, guillemets droits uniquement.'
        ].join('\n');
    }

    /* ── Sanitisation JSON ────────────────────────────────────────────────
       Balises markdown, guillemets typographiques, quotes simples ciblées
       (clés et valeurs entre apostrophes DROITES), virgules finales. */
    function stripTrailingCommas(s) {
        let out = '';
        let inStr = false;
        let esc = false;
        for (let i = 0; i < s.length; i++) {
            const ch = s[i];
            if (inStr) {
                out += ch;
                if (esc) esc = false;
                else if (ch === '\\') esc = true;
                else if (ch === '"') inStr = false;
                continue;
            }
            if (ch === '"') {
                inStr = true;
                out += ch;
                continue;
            }
            if (ch === ',') {
                let j = i + 1;
                while (j < s.length && /\s/.test(s[j])) j++;
                if (j < s.length && (s[j] === '}' || s[j] === ']')) continue;
            }
            out += ch;
        }
        return out;
    }

    function sanitizeJSON(text) {
        if (text == null) return '';
        let c = String(text).trim();
        const fm = c.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (fm) c = fm[1].trim();
        /* Guillemets et apostrophes typographiques → droits. */
        c = c.replace(/[\u201C\u201D\u201F]/g, '"')
            .replace(/[\u2018\u2019\u201A]/g, "'");
        /* Quotes simples ciblées : valeur '…' après un deux-points. */
        c = c.replace(/:\s*'([^'\\\n]*)'/g, (m, v) => ': "' + v + '"');
        /* Quotes simples ciblées : clé '…' avant un deux-points. */
        c = c.replace(/([{,]\s*)'([^'\\\n]*)'(\s*:)/g, (m, a, k, b) =>
            a + '"' + k + '"' + b);
        return stripTrailingCommas(c);
    }

    /* Équilibrage : ferme la chaîne ouverte puis les paires restantes. */
    function balanceJSON(text) {
        if (text == null) return '';
        const s = String(text);
        const stack = [];
        let inStr = false;
        let esc = false;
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
        out = out.replace(/,\s*$/, '');
        while (stack.length) out += stack.pop();
        return out;
    }

    /* ── Repli scène par scène ─────────────────────────────────────────────
       Balayage des blocs contenant "layout" (accolades appariées hors
       chaînes), puis lecture champ par champ — tolère tout le reste cassé. */
    function sliceBlock(s, from) {
        let start = -1;
        let depth = 0;
        let inStr = false;
        let esc = false;
        /* Le point d'entrée est le guillemet ouvrant d'une clé (ex. « layout ») :
           on démarre juste AVANT ce guillemet, sinon la lecture arrière croit
           sortir d'une chaîne et ne trouve plus l'accolade ouvrante. */
        for (let i = (s[from] === '"') ? from - 1 : from; i >= 0; i--) {
            const ch = s[i];
            if (inStr) {
                if (esc) esc = false;
                else if (ch === '\\') esc = true;
                else if (ch === '"') inStr = false;
                continue;
            }
            if (ch === '"') inStr = true;
            else if (ch === '}') depth++;
            else if (ch === '{') {
                if (depth === 0) { start = i; break; }
                depth--;
            }
        }
        if (start < 0) return null;
        depth = 0;
        inStr = false;
        esc = false;
        for (let i = start; i < s.length; i++) {
            const ch = s[i];
            if (inStr) {
                if (esc) esc = false;
                else if (ch === '\\') esc = true;
                else if (ch === '"') inStr = false;
                continue;
            }
            if (ch === '"') inStr = true;
            else if (ch === '{') depth++;
            else if (ch === '}') {
                depth--;
                if (depth === 0) return s.slice(start, i + 1);
            }
        }
        return s.slice(start);
    }

    function strField(block, key) {
        const m = block.match(new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"'));
        return m ? m[1].replace(/\\"/g, '"').replace(/\\n/g, ' ') : '';
    }

    function numField(block, key) {
        const m = block.match(new RegExp('"' + key + '"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)'));
        return m ? Number(m[1]) : null;
    }

    function arrField(block, key) {
        const m = block.match(new RegExp('"' + key + '"\\s*:\\s*\\[([\\s\\S]*?)\\]'));
        if (!m) return [];
        const out = [];
        const re = /"((?:[^"\\]|\\.)*)"/g;
        let x;
        while ((x = re.exec(m[1])) !== null) out.push(x[1]);
        return out;
    }

    function extractScenesManually(text) {
        const s = sanitizeJSON(text);
        const scenes = [];
        const seen = [];
        let at = 0;
        for (;;) {
            const hit = s.indexOf('"layout"', at);
            if (hit < 0) break;
            at = hit + 8;
            const block = sliceBlock(s, hit);
            if (!block || seen.indexOf(block) >= 0) continue;
            seen.push(block);
            const layout = strField(block, 'layout');
            if (!layout) continue;
            scenes.push({
                layout: layout,
                titre: strField(block, 'titre'),
                sousTitre: strField(block, 'sousTitre'),
                kicker: strField(block, 'kicker'),
                chiffre: numField(block, 'chiffre'),
                items: arrField(block, 'items'),
                gauche: strField(block, 'gauche'),
                droite: strField(block, 'droite'),
                auteur: strField(block, 'auteur'),
                icone: strField(block, 'icone'),
                dialogue: strField(block, 'dialogue'),
                imagePrompt: strField(block, 'imagePrompt'),
                imageAccentPrompt: strField(block, 'imageAccentPrompt')
            });
        }
        return scenes;
    }

    function extractFilmJSON(text) {
        if (!text) return null;
        let c = sanitizeJSON(text);
        const fb = c.indexOf('{');
        if (fb >= 0) c = c.slice(fb);
        try { return JSON.parse(c); } catch (e) { /* suite */ }
        try { return JSON.parse(balanceJSON(c)); } catch (e) { /* suite */ }
        const last = c.lastIndexOf('}');
        if (last > 0) {
            try { return JSON.parse(c.slice(0, last + 1)); } catch (e) { /* suite */ }
        }
        const scenes = extractScenesManually(c);
        if (scenes.length) {
            const tm = c.match(/"titre"\s*:\s*"((?:[^"\\]|\\.)*)"/);
            return { titre: tm ? tm[1] : '', scenes: scenes };
        }
        return null;
    }

    /* ── Normalisation ──────────────────────────────────────────────────── */
    const clamp = (v, max) => String(v == null ? '' : v).slice(0, max);
    const enumOf = (v, list, fallback) => {
        const s = String(v || '').trim();
        return list.indexOf(s) >= 0 ? s : fallback;
    };
    const num = (v, fallback) => {
        const n = Number(v);
        return isFinite(n) ? n : fallback;
    };

    function normalizeFilm(raw) {
        if (!raw || typeof raw !== 'object') throw new Error('Réponse illisible : le plan de film est vide.');
        const scenes = (Array.isArray(raw.scenes) ? raw.scenes : [])
            .filter(s => s && typeof s === 'object')
            .slice(0, 12)
            .map((s, i) => {
                const items = (Array.isArray(s.items) ? s.items : [])
                    .map(x => clamp(x, 80))
                    .filter(x => String(x).trim())
                    .slice(0, 6);
                return {
                    id: 'mo_film_' + (i + 1),
                    layout: enumOf(s.layout, LAYOUTS, 'hero'),
                    titre: clamp(s.titre, 80),
                    sousTitre: clamp(s.sousTitre, 160),
                    kicker: clamp(s.kicker, 40),
                    chiffre: (s.chiffre == null || s.chiffre === '' || !isFinite(Number(s.chiffre)))
                        ? null : Math.max(-999999, Math.min(999999, Math.round(Number(s.chiffre)))),
                    items: items,
                    gauche: clamp(s.gauche, 60),
                    droite: clamp(s.droite, 60),
                    auteur: clamp(s.auteur, 60),
                    icone: clamp(s.icone, 60),
                    dialogue: clamp(s.dialogue, 600),
                    imagePrompt: clamp(s.imagePrompt, 300),
                    imageAccentPrompt: clamp(s.imageAccentPrompt, 300),
                    dur: 6
                };
            })
            .filter(s => s.titre || s.sousTitre || s.kicker || s.chiffre != null ||
                s.items.length || s.gauche || s.droite || s.auteur || s.icone ||
                s.dialogue || s.imagePrompt);

        if (!scenes.length) throw new Error('Aucune scène exploitable dans la réponse du Directeur.');

        return {
            titre: clamp(raw.titre, 80) || 'Film',
            scenes: scenes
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
        if (M.Director && typeof M.Director.sessionToken === 'function') {
            return M.Director.sessionToken();
        }
        try {
            const a = JSON.parse(localStorage.getItem('lsv4_account') || 'null');
            return a && a.access_token ? String(a.access_token) : '';
        } catch (e) { return ''; }
    }

    /* Génération du plan de film (réseau réel requis : compte connecté +
       passerelle). Lève une Error au message français. */
    async function generate(subject, opts) {
        const token = (M.Session && typeof M.Session.token === 'function')
            ? await M.Session.token() : sessionToken();
        if (!token) throw new Error('Connexion requise : connecte-toi pour générer la vidéo.');
        const text = String(subject || '').trim();
        if (text.length < 8) {
            throw new Error('Décris ton idée en quelques mots (8 caractères minimum).');
        }
        const cfg = window.LSV_CONFIG || {};
        const base = String(cfg.LSV_GATEWAY_URL || '').replace(/\/+$/, '');
        if (!base) throw new Error('Passerelle non configurée.');

        const headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token };
        if (cfg.SUPABASE_ANON_KEY) headers.apikey = cfg.SUPABASE_ANON_KEY;

        const res = await fetchWithRetry(() => fetch(base + '/v1/motion', {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
                model: 'agnes-2.5-flash',
                messages: [
                    { role: 'system', content: SYSTEM },
                    { role: 'user', content: promptFor(text, opts) }
                ],
                temperature: 0.7,
                /* v3.34 : 4000 tronquait les plans denses (12 scènes) →
                   JSON coupé, scènes manquantes. 6000 = marge ~12 scènes. */
                max_tokens: 6000,
                response_format: { type: 'json_object' }
            })
        }));
        if (!res.ok) {
            let body = '';
            try { body = await res.text(); } catch (e) { /* corps absent */ }
            if (res.status === 429) {
                throw new Error('Quota vidéo atteint : réessaie demain (3 par jour).');
            }
            throw new Error('HTTP ' + res.status + ' — ' + body.slice(0, 160));
        }
        /* Restant motion (en-tête passerelle, v3.33). */
        try {
            const rem = res.headers && typeof res.headers.get === 'function'
                ? res.headers.get('x-lsv-quota-motion') : null;
            if (rem != null && rem !== '' && !isNaN(Number(rem)) && Number(rem) >= 0) {
                const ev = new CustomEvent('motion_quota', { detail: { remaining: Number(rem) } });
                window.dispatchEvent(ev);
            }
        } catch (e) { /* best-effort */ }
        const data = await res.json();
        const content = data && data.choices && data.choices[0] &&
            data.choices[0].message && data.choices[0].message.content;
        let film = normalizeFilm(extractFilmJSON(content));
        /* Cible scènes (v3.33, renforcée v3.34) : le modèle peut dériver →
           trim à la cible ; s'il en renvoie MOINS, on le signale honnêtement
           (jamais de scène artificielle). */
        const target = Number(opts && opts.scenes) > 0
            ? Math.min(12, Math.round(Number(opts.scenes))) : 0;
        if (target && film.scenes.length > target) {
            film.scenes = film.scenes.slice(0, target);
        } else if (target && film.scenes.length < target) {
            console.warn('[Motion] L’IA a renvoyé ' + film.scenes.length +
                ' scène(s) au lieu de ' + target + ' demandées.');
        }
        return film;
    }

    M.FilmPlan = {
        LAYOUTS, SYSTEM, promptFor,
        sanitizeJSON, balanceJSON, extractScenesManually, extractFilmJSON,
        normalizeFilm, generate
    };
})();

/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — sous-titres synchronisés (Sprint 5, contrat §6)
   ───────────────────────────────────────────────────────────────────────────
   • Découpage : classique = phrases ≤ 42 caractères (limites de mots) ;
     social = groupes de 3 mots maximum.
   • Cues dérivées des TEXTES mais bornées par les DURÉES AUDIO RÉELLES
     (fenêtre mesurée de la piste, répartition proportionnelle) : les
     sous-titres ne dérivent jamais d'une estimation de durée.
   • Édition manuelle conservée : une cue marquée `manual` survit aux
     rebâtis suivants (régénération audio comprise).
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    const CLASSIC_MAX = 42;   /* caractères par cue (style classique) */
    const SOCIAL_WORDS = 3;   /* mots par cue (style réseaux sociaux) */

    function styleOf(plan) {
        return plan && plan.subtitles && plan.subtitles.style === 'classic'
            ? 'classic' : 'social';
    }

    /* ── Découpage ───────────────────────────────────────────────────────── */
    /* Classique : accumulation de mots à ≤ 42 caractères ; un mot plus long
       que la limite est découpé à la force (la cue reste dans la limite). */
    function splitClassic(text) {
        const words = String(text || '').trim().split(/\s+/).filter(Boolean);
        const out = [];
        let cur = '';
        for (const raw of words) {
            let w = raw;
            while (w.length > CLASSIC_MAX) {
                if (cur) { out.push(cur); cur = ''; }
                out.push(w.slice(0, CLASSIC_MAX));
                w = w.slice(CLASSIC_MAX);
            }
            if (!w) continue;
            const cand = cur ? cur + ' ' + w : w;
            if (cur && cand.length > CLASSIC_MAX) {
                out.push(cur);
                cur = w;
            } else {
                cur = cand;
            }
        }
        if (cur) out.push(cur);
        return out;
    }

    /* Social : groupes de 3 mots maximum. */
    function splitSocial(text) {
        const words = String(text || '').trim().split(/\s+/).filter(Boolean);
        const out = [];
        for (let i = 0; i < words.length; i += SOCIAL_WORDS) {
            out.push(words.slice(i, i + SOCIAL_WORDS).join(' '));
        }
        return out;
    }

    function splitText(text, style) {
        const t = String(text || '').trim();
        if (!t) return [];
        return (style === 'classic') ? splitClassic(t) : splitSocial(t);
    }

    /* ── Cues ────────────────────────────────────────────────────────────── */
    /* Répartition proportionnelle des segments sur une FENÊTRE MESURÉE :
       start/end de la piste = temps réels, la dernière cue s'arrête pile
       sur la fin audio (aucun débordement). */
    function allocate(segments, start, end) {
        const cues = [];
        if (!segments || !segments.length) return cues;
        const s = Number(start) || 0;
        const e = Math.max(s, Number(end) || 0);
        const total = segments.reduce((sum, x) => sum + Math.max(1, x.length), 0);
        const span = e - s;
        let t = s;
        segments.forEach((seg, i) => {
            const w = Math.max(1, seg.length) / total;
            const d = (i === segments.length - 1) ? (e - t) : span * w;
            cues.push({ start: t, end: t + d, text: seg });
            t += d;
        });
        return cues;
    }

    function pushCue(list, seg, start, end, speakerId, sceneId) {
        allocate(seg, start, end).forEach(c => {
            list.push({
                id: M.Schema.uid('sub'),
                start: c.start,
                end: c.end,
                text: c.text,
                speakerId: speakerId == null ? null : speakerId,
                sceneId: sceneId,
                manual: false
            });
        });
    }

    /* Cues dérivées : narration + répliques, bornées par les pistes `ready`. */
    function deriveCues(plan, scene) {
        const out = [];
        if (!plan || !scene) return out;
        const style = styleOf(plan);
        const tracks = (plan.audio && Array.isArray(plan.audio.tracks) ? plan.audio.tracks : [])
            .filter(t => t && t.sceneId === scene.id);

        const narr = tracks.filter(t => t.kind === 'narration')[0];
        if (narr && narr.status === 'ready' && narr.duration > 0) {
            pushCue(out, splitText(scene.narration, style),
                narr.start, narr.start + narr.duration, null, scene.id);
        }

        const lines = Array.isArray(scene.dialogue) ? scene.dialogue : [];
        lines.forEach((line, i) => {
            const tr = tracks.filter(t => t.kind === 'dialogue' &&
                Number(t.dialogueIndex) === i)[0];
            if (tr && tr.status === 'ready' && tr.duration > 0) {
                pushCue(out, splitText(line.text, style),
                    tr.start, tr.start + tr.duration,
                    line.characterId || null, scene.id);
            }
        });
        return out;
    }

    /* Rebâtit les cues non manuelles ; les cues éditées à la main sont
       conservées telles quelles (contrat : « édition manuelle conservée »). */
    function rebuild(plan, sceneIndex) {
        const scene = plan && Array.isArray(plan.scenes) ? plan.scenes[sceneIndex] : null;
        if (!scene) return [];
        const prev = Array.isArray(scene.subtitleCues) ? scene.subtitleCues : [];
        const manual = prev.filter(c => c && c.manual);
        const merged = manual.concat(deriveCues(plan, scene));
        merged.sort((a, b) => (Number(a.start) || 0) - (Number(b.start) || 0));
        scene.subtitleCues = merged;
        return merged;
    }

    /* Rebâtit toutes les scènes (changement de style, régénération globale). */
    function rebuildAll(plan) {
        if (!plan || !Array.isArray(plan.scenes)) return 0;
        let n = 0;
        plan.scenes.forEach((s, i) => { n += rebuild(plan, i).length; });
        return n;
    }

    /* Édition d'une cue (appelée sous App.mutate) : marque `manual`. */
    function updateText(plan, sceneIndex, cueId, text) {
        const scene = plan && Array.isArray(plan.scenes) ? plan.scenes[sceneIndex] : null;
        if (!scene || !Array.isArray(scene.subtitleCues)) return null;
        const cue = scene.subtitleCues.filter(c => c && c.id === cueId)[0];
        if (!cue) return null;
        cue.text = String(text == null ? '' : text);
        cue.manual = true;
        return cue;
    }

    M.Subtitles = {
        CLASSIC_MAX, SOCIAL_WORDS,
        styleOf, splitClassic, splitSocial, splitText, allocate,
        deriveCues, rebuild, rebuildAll, updateText
    };
})();

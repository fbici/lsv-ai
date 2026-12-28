/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Mode A : voix off (Sprint 5)
   ───────────────────────────────────────────────────────────────────────────
   Une piste `narration` par scène, synthétisée segment par segment :
   un échec ne bloque pas les autres scènes (statut `error` + message
   honnête, régénération indépendante). La durée est TOUJOURS mesurée par
   VoiceService ; la scène est recalée par AudioMixer.layoutScene et les
   sous-titres rebâtis sur les bornes réelles.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    function sceneOf(plan, sceneIndex) {
        return plan && Array.isArray(plan.scenes) ? plan.scenes[sceneIndex] : null;
    }

    function narrationTrack(plan, scene) {
        const tracks = plan.audio && Array.isArray(plan.audio.tracks) ? plan.audio.tracks : [];
        return tracks.filter(t => t && t.kind === 'narration' && t.sceneId === scene.id)[0] || null;
    }

    /* Création (ou réutilisation) de la piste de narration de la scène. */
    function ensureTrack(plan, scene) {
        let track = narrationTrack(plan, scene);
        if (!track) {
            track = {
                id: M.Schema.uid('aud'),
                kind: 'narration',
                sceneId: scene.id,
                dialogueIndex: null,
                characterId: null,
                blobKey: null,
                duration: 0,
                start: 0,
                volume: 1,
                fadeIn: 0.1,
                fadeOut: 0.1,
                status: 'pending',
                error: null
            };
            if (!plan.audio) plan.audio = M.Schema.defaultAudio();
            plan.audio.tracks.push(track);
            if (!plan.assets) plan.assets = { audio: [] };
            if (plan.assets.audio.indexOf(track.id) < 0) plan.assets.audio.push(track.id);
        }
        return track;
    }

    /* Voix du narrateur : voix féminine par défaut (pas de personnage).
       Une voix choisie dans l'atelier (plan.audio.voiceDefault) prime. */
    function narratorVoice(plan) {
        const lang = (plan && plan.direction && plan.direction.language) || 'fr';
        const def = plan && plan.audio && plan.audio.voiceDefault;
        if (def && def !== 'auto') return { voiceId: def, language: lang };
        return { gender: 'female', language: lang };
    }

    /* Génère (ou régénère) la narration d'UNE scène. Ne lève pas : le
       résultat est porté par track.status / track.error (UI honnête). */
    async function generateScene(plan, sceneIndex) {
        const scene = sceneOf(plan, sceneIndex);
        if (!scene) throw new Error('Scène introuvable.');
        const text = String(scene.narration || '').trim();
        if (!text) throw new Error('Scène sans narration : rien à synthétiser.');

        const track = ensureTrack(plan, scene);
        track.status = 'pending';
        track.error = null;
        try {
            const res = await M.VoiceService.generate({
                text: text,
                voice: narratorVoice(plan)
            });
            if (res.browser || !res.blob) {
                /* Repli voix navigateur : aucun blob (synthèse live),
                   durée estimée, lecture via VoiceService.speak(). La cause
                   du repli est conservée (UI honnête, v3.34) et écrite au
                   journal (v3.34.3) — l'utilisateur voit POURQUOI il entend
                   la voix du navigateur. */
                if (track.blobKey) M.AudioCache.purge(track.blobKey);
                track.blobKey = null;
                track.tts = 'browser';
                track.ttsFallback = res.fallback || null;
                if (res.fallback && M.App && typeof M.App.log === 'function') {
                    M.App.log('Voix off : repli sur la voix du navigateur — ' +
                        String(res.fallback).slice(0, 90));
                }
            } else {
                track.blobKey = track.id;
                M.AudioCache.set(track.blobKey, res.blob);
                await M.AudioCache.save(track.blobKey, res.blob);
                /* Secours hors ligne (espeak-ng) : fichier réel, donc exporté,
                   mais SIGNALÉ (tts + cause) — jamais silencieux. */
                track.tts = res.provider === 'espeak' ? 'espeak' : null;
                track.ttsFallback = res.fallback || null;
                if (res.fallback && M.App && typeof M.App.log === 'function') {
                    M.App.log('Voix off : secours espeak-ng (fichier exporté) — ' +
                        String(res.fallback).slice(0, 90));
                }
            }
            track.duration = res.duration;
            track.status = 'ready';
            track.error = null;
        } catch (e) {
            /* Aucune simulation : la piste devient `error`, la scène garde
               sa durée précédente, le reste du projet reste éditable. */
            track.status = 'error';
            track.error = (e && e.message) || String(e);
        }
        M.AudioMixer.layoutScene(plan, sceneIndex);
        M.Subtitles.rebuild(plan, sceneIndex);
        return track;
    }

    /* Toutes les scènes, séquentiellement (une erreur n'arrête pas la suite). */
    async function generateAll(plan) {
        const out = [];
        if (!plan || !Array.isArray(plan.scenes)) return out;
        for (let i = 0; i < plan.scenes.length; i++) {
            const scene = plan.scenes[i];
            if (!String(scene.narration || '').trim()) continue;
            out.push(await generateScene(plan, i));
        }
        return out;
    }

    M.Narrator = { sceneOf, narrationTrack, ensureTrack, narratorVoice, generateScene, generateAll };
})();

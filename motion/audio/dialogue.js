/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — Mode B : dialogues (Sprint 5)
   ───────────────────────────────────────────────────────────────────────────
   Une piste `dialogue` par réplique (dialogueIndex), voix du personnage
   concerné. La mise en page (AudioMixer.layoutScene) place les répliques
   l'une après l'autre SANS recouvrement et renseigne
   scene.dialogue[i].start / .duration avec les durées mesurées.
   Échec d'une réplique → statut `error` seul, régénération indépendante.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    function sceneOf(plan, sceneIndex) {
        return plan && Array.isArray(plan.scenes) ? plan.scenes[sceneIndex] : null;
    }

    function replicaTrack(plan, scene, dialogueIndex) {
        const tracks = plan.audio && Array.isArray(plan.audio.tracks) ? plan.audio.tracks : [];
        return tracks.filter(t => t && t.kind === 'dialogue' && t.sceneId === scene.id &&
            Number(t.dialogueIndex) === Number(dialogueIndex))[0] || null;
    }

    function ensureTrack(plan, scene, dialogueIndex, characterId) {
        let track = replicaTrack(plan, scene, dialogueIndex);
        if (!track) {
            track = {
                id: M.Schema.uid('aud'),
                kind: 'dialogue',
                sceneId: scene.id,
                dialogueIndex: Number(dialogueIndex),
                characterId: characterId || null,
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
        } else if (characterId) {
            track.characterId = characterId;
        }
        return track;
    }

    function voiceOfCharacter(plan, characterId) {
        const c = (plan.characters || []).filter(x => x && x.id === characterId)[0];
        /* Voix explicite du personnage > voix choisie dans l'atelier > genre. */
        if (c && c.voice && c.voice.voiceId) return c.voice;
        const def = plan && plan.audio && plan.audio.voiceDefault;
        if (def && def !== 'auto') {
            return { voiceId: def, language: (c && c.voice && c.voice.language) || 'fr' };
        }
        return (c && c.voice) || { gender: 'female', language: 'fr' };
    }

    /* Génère (ou régénère) UNE réplique. Statut porté par la piste. */
    async function generateReplica(plan, sceneIndex, dialogueIndex) {
        const scene = sceneOf(plan, sceneIndex);
        if (!scene) throw new Error('Scène introuvable.');
        const line = Array.isArray(scene.dialogue) ? scene.dialogue[dialogueIndex] : null;
        if (!line) throw new Error('Réplique introuvable.');
        const text = String(line.text || '').trim();
        if (!text) throw new Error('Réplique vide : rien à synthétiser.');

        const track = ensureTrack(plan, scene, dialogueIndex, line.characterId);
        track.status = 'pending';
        track.error = null;
        try {
            const res = await M.VoiceService.generate({
                text: text,
                voice: voiceOfCharacter(plan, line.characterId)
            });
            if (res.browser || !res.blob) {
                /* Repli voix navigateur : aucun blob, durée estimée.
                   Cause conservée pour l'UI (v3.34) et écrite au journal
                   (v3.34.3) — l'utilisateur voit POURQUOI il entend la
                   voix du navigateur. */
                if (track.blobKey) M.AudioCache.purge(track.blobKey);
                track.blobKey = null;
                track.tts = 'browser';
                track.ttsFallback = res.fallback || null;
                if (res.fallback && M.App && typeof M.App.log === 'function') {
                    M.App.log('Réplique : repli sur la voix du navigateur — ' +
                        String(res.fallback).slice(0, 90));
                }
            } else {
                track.blobKey = track.id;
                M.AudioCache.set(track.blobKey, res.blob);
                await M.AudioCache.save(track.blobKey, res.blob);
                track.tts = null;
                track.ttsFallback = null;
            }
            track.duration = res.duration;
            track.status = 'ready';
            track.error = null;
        } catch (e) {
            track.status = 'error';
            track.error = (e && e.message) || String(e);
        }
        M.AudioMixer.layoutScene(plan, sceneIndex);
        M.Subtitles.rebuild(plan, sceneIndex);
        return track;
    }

    /* Toutes les répliques d'une scène, séquentiellement. */
    async function generateScene(plan, sceneIndex) {
        const scene = sceneOf(plan, sceneIndex);
        if (!scene) throw new Error('Scène introuvable.');
        const out = [];
        const lines = Array.isArray(scene.dialogue) ? scene.dialogue : [];
        for (let i = 0; i < lines.length; i++) {
            out.push(await generateReplica(plan, sceneIndex, i));
        }
        return out;
    }

    M.Dialogue = { sceneOf, replicaTrack, ensureTrack, voiceOfCharacter, generateReplica, generateScene };
})();

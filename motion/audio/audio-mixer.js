/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — mixage audio (Sprint 5, patron studio/render/audio-mixer)
   ───────────────────────────────────────────────────────────────────────────
   Deux rôles :
     1. MISE EN PAGE des pistes d'une scène (logique pure, testable sous
        jsdom) : narration d'abord, puis répliques dans l'ordre, sans
        recouvrement (écart de 0,25 s), durées = mesures réelles, durée de
        scène recalée (bornes 2–30 s du schéma).
     2. NIVEAUX (logique pure) : volume + fondus d'entrée/sortie par piste.
   Le graphe Web Audio (AudioContext, GainNode, destination d'export) n'est
   monté que si `supported()` — sous jsdom, aucun son, jamais de plantage.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    /* Écart entre deux segments de voix d'une même scène (secondes). */
    const GAP = 0.25;

    function clamp(v, min, max) {
        return v < min ? min : (v > max ? max : v);
    }

    /* ── Mise en page des pistes d'une scène ───────────────────────────────
       Ordonne : narration (start 0) puis répliques (dialogueIndex croissant).
       Seules les pistes `ready` avancent le curseur : une piste en erreur
       n'écrase ni ne décale les autres (régénération indépendante).
       Met à jour scene.dialogue[i].start/duration (contrat §3) et recalcule
       scene.duration (durationSource 'audio'). Renvoie le dernier temps. */
    function layoutScene(plan, sceneIndex) {
        const Sch = M.Schema;
        const scene = plan && Array.isArray(plan.scenes) ? plan.scenes[sceneIndex] : null;
        if (!scene) return 0;
        const tracks = (plan.audio && Array.isArray(plan.audio.tracks) ? plan.audio.tracks : [])
            .filter(t => t && t.sceneId === scene.id &&
                (t.kind === 'narration' || t.kind === 'dialogue'));
        const narration = tracks.filter(t => t.kind === 'narration')[0];
        const replicas = tracks
            .filter(t => t.kind === 'dialogue')
            .sort((a, b) => (Number(a.dialogueIndex) || 0) - (Number(b.dialogueIndex) || 0));

        const ordered = (narration ? [narration] : []).concat(replicas);
        let cursor = 0;
        let anyReady = false;
        let end = 0;
        ordered.forEach(t => {
            t.start = cursor;
            if (t.status === 'ready' && t.duration > 0) {
                /* Piste prête : elle occupe [start, start+duration], puis un
                   écart de 0,25 s avant le segment suivant (aucun
                   recouvrement, jamais de collision de répliques). */
                cursor = t.start + t.duration + GAP;
                end = Math.max(end, t.start + t.duration);
                anyReady = true;
            }
        });

        /* Synchronise les répliques du scénario avec les mesures. */
        if (Array.isArray(scene.dialogue)) {
            scene.dialogue.forEach((line, i) => {
                const track = replicas.filter(t => Number(t.dialogueIndex) === i)[0];
                if (track && track.status === 'ready') {
                    line.start = track.start;
                    line.duration = track.duration;
                } else if (track) {
                    line.start = track.start;
                    line.duration = null;
                } else {
                    line.start = null;
                    line.duration = null;
                }
            });
        }

        if (anyReady) {
            const L = Sch.LIMITS;
            scene.duration = clamp(end, L.SCENE_MIN, L.SCENE_MAX);
            scene.durationSource = 'audio';
        }
        return end;
    }

    /* Durée « visée » après mise en page (sans bornage) — utilitaire test. */
    function audioEnd(plan, sceneIndex) {
        const scene = plan && plan.scenes ? plan.scenes[sceneIndex] : null;
        if (!scene) return 0;
        const tracks = (plan.audio && Array.isArray(plan.audio.tracks) ? plan.audio.tracks : [])
            .filter(t => t && t.sceneId === scene.id && t.status === 'ready' && t.duration > 0);
        let end = 0;
        tracks.forEach(t => { end = Math.max(end, (t.start || 0) + t.duration); });
        return end;
    }

    /* Supprime une piste (régénération / nettoyage) : mémoire + IDB purgés,
       assets mis à jour, scène re-layoutée et sous-titres rebâtis. */
    function removeTrack(plan, trackId) {
        if (!plan || !plan.audio || !Array.isArray(plan.audio.tracks)) return false;
        const idx = plan.audio.tracks.findIndex(t => t && t.id === trackId);
        if (idx < 0) return false;
        const track = plan.audio.tracks[idx];
        plan.audio.tracks.splice(idx, 1);
        if (plan.assets && Array.isArray(plan.assets.audio)) {
            plan.assets.audio = plan.assets.audio.filter(id => id !== trackId);
        }
        if (track.blobKey && M.AudioCache) M.AudioCache.purge(track.blobKey);
        const si = (plan.scenes || []).findIndex(s => s && s.id === track.sceneId);
        if (si >= 0) {
            layoutScene(plan, si);
            if (M.Subtitles) M.Subtitles.rebuild(plan, si);
        }
        return true;
    }

    /* ── Niveaux (logique pure, testable sans Web Audio) ─────────────────── */    /* Niveau d'une piste au temps `time` : 0 hors fenêtre, sinon volume ×
       fondu d'entrée × fondu de sortie (linéaires), 0 si muette. */
    function levelFor(track, time, opts) {
        if (!track || track.status !== 'ready') return 0;
        if (track.muted) return 0;
        const t = Number(time) || 0;
        const start = Number(track.start) || 0;
        const dur = Number(track.duration) || 0;
        if (dur <= 0) return 0;
        const end = start + dur;
        if (t < start || t > end) return 0;
        let g = clamp(track.volume == null ? 1 : Number(track.volume), 0, 2);
        const fi = Math.max(0, Number(track.fadeIn) || 0);
        const fo = Math.max(0, Number(track.fadeOut) || 0);
        if (fi > 0 && t < start + fi) g *= (t - start) / fi;
        if (fo > 0 && t > end - fo) g *= (end - t) / fo;
        const master = opts && opts.masterVolume != null ? Number(opts.masterVolume) : 1;
        g *= isFinite(master) ? clamp(master, 0, 2) : 1;
        return g > 0 ? g : 0;
    }

    /* Niveaux de toutes les pistes du projet à un instant donné. */
    function levelsAt(plan, time) {
        const out = {};
        const tracks = plan && plan.audio && Array.isArray(plan.audio.tracks) ? plan.audio.tracks : [];
        const master = plan && plan.audio ? plan.audio.masterVolume : 1;
        tracks.forEach(t => {
            if (!t) return;
            out[t.id] = levelFor(t, time, { masterVolume: master });
        });
        return out;
    }

    /* ── Graphe Web Audio (réel uniquement) ──────────────────────────────── */
    const AudioMixer = {
        ctx: null,
        _nodes: new Map(),
        _dest: null,
        _supported: null,

        supported() {
            if (this._supported !== null) return this._supported;
            const AC = window.AudioContext || window.webkitAudioContext;
            this._supported = !!AC;
            return this._supported;
        },

        context() {
            if (!this.supported()) return null;
            if (!this.ctx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                try { this.ctx = new AC(); } catch (e) { return null; }
            }
            if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
            return this.ctx;
        },

        streamDestination() {
            const ctx = this.context();
            if (!ctx) return null;
            if (!this._dest) {
                try { this._dest = ctx.createMediaStreamDestination(); } catch (e) { return null; }
            }
            return this._dest;
        },

        /* Branchement idempotent d'un <audio> sur un GainNode. */
        attach(el, trackId) {
            if (!el || el.tagName !== 'AUDIO') return null;
            /* v3.34.9 : un nœud est lié à UN élément. Si la piste pointe
               désormais sur un autre <audio> (régénération), l'ancien nœud
               est retiré ; sans cela le nouvel élément restait hors graphe
               et le flux d'export était silencieux. */
            const prev = this._nodes.get(trackId);
            if (prev && prev.el === el) return prev.gain;
            if (prev) this.detach(trackId);
            const ctx = this.context();
            if (!ctx) return null;
            let src, gain;
            try {
                src = ctx.createMediaElementSource(el);
                gain = ctx.createGain();
            } catch (e) { return null; }
            src.connect(gain);
            try { gain.connect(ctx.destination); } catch (e) {}
            if (this._dest) { try { gain.connect(this._dest); } catch (e) {} }
            this._nodes.set(trackId, { el: el, src: src, gain: gain });
            return gain;
        },

        /* Retire la piste du graphe (élément remplacé ou supprimé). */
        detach(trackId) {
            const node = this._nodes.get(trackId);
            if (!node) return;
            try { node.src.disconnect(); } catch (e) { /* déjà retiré */ }
            try { node.gain.disconnect(); } catch (e) { /* déjà retiré */ }
            this._nodes.delete(trackId);
        },

        /* Bus d'export (Sprint 6) : les mêmes gains que l'aperçu, en plus
           de la sortie haut-parleur, alimentent une MediaStreamDestination —
           sans quoi le flux d'export serait silencieux. */
        connectExport() {
            const dest = this.streamDestination();
            if (!dest) return null;
            for (const node of this._nodes.values()) {
                try { node.gain.connect(dest); } catch (e) { /* déjà branché */ }
            }
            return dest;
        },

        /* Retire les gains du bus d'export (la sortie aperçu reste). */
        disconnectExport() {
            const dest = this._dest;
            if (!dest) return;
            for (const node of this._nodes.values()) {
                try { node.gain.disconnect(dest); } catch (e) { /* pas branché */ }
            }
        },

        setLevel(trackId, volume) {
            const node = this._nodes.get(trackId);
            if (!node) return;
            const v = clamp(volume == null ? 1 : Number(volume), 0, 2);
            try {
                node.gain.gain.setTargetAtTime(v, node.gain.context.currentTime, 0.02);
            } catch (e) {
                try { node.gain.gain.value = v; } catch (e2) {}
            }
        },

        detachAll() {
            for (const { src, gain } of this._nodes.values()) {
                try { src.disconnect(); } catch (e) {}
                try { gain.disconnect(); } catch (e) {}
            }
            this._nodes.clear();
        }
    };

    Object.assign(AudioMixer, { GAP, layoutScene, audioEnd, removeTrack, levelFor, levelsAt });
    M.AudioMixer = AudioMixer;
})();

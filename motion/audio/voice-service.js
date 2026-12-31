/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — VoiceService (Sprint 5, contrat §8)
   ───────────────────────────────────────────────────────────────────────────
   Abstraction TTS : fournisseur interchangeable, durée TOUJOURS MESURÉE sur
   le blob (entête RIFF/WAV → AudioContext → <audio>), jamais estimée.

   Fournisseur par défaut : Piper TTS local (@mintplex-labs/piper-tts-web,
   vendorisé) — synthèse dans le navigateur (WebAssembly), sans clé, sans
   coût, sans secret, voix françaises, sortie WAV réelle exportable.

   v3.34.8 : PLUS de repli automatique. Si Piper échoue (modèle, réseau,
   WebAssembly), l'erreur réelle est affichée et la piste reste régénérable.
   La voix du navigateur n'est utilisée que si l'appelant la demande
   explicitement (`allowBrowserFallback: true`) ou si elle est choisie.
   Sans blob → durée ESTIMÉE au texte (≈15 car./s, jamais présentée comme
   mesurée), lecture directe par `speak()` (aperçu), silence honnête à
   l'export (aucun fichier audio possible).

   Choix motivé (Sprint 5) — candidats évalués :
     • Agnes (fournisseur de la passerelle) : aucun endpoint TTS documenté
       (chat / image / vidéo seulement) → écarté.
     • Web Speech API : synthèse réelle mais AUCUN blob → pas mesurable,
       pas exportable en MP4 → écarté comme générateur PRINCIPAL, retenu
       en REPLI (aucune autre voix disponible hors ligne).
     • OpenAI / ElevenLabs / Google TTS : clé absente du projet →
       non activable (règle : aucun secret côté client) → écartés.
     • Edge TTS (websocket non officielle) : fragile, conditions
       d'utilisation incertaines → écarté.
     • Piper : MIT, offline après téléchargement du modèle, voix FR,
       blob WAV → RETENU.
   Jamais de simulation : si la synthèse échoue ET qu'aucun repli n'est
   disponible, le segment passe en statut `error` avec un message honnête
   et reste régénérable seul.

   Contrat :
     VoiceService.available() → {ok, provider, voices[], message}
     VoiceService.generate({text, voice, style}) → {blob, duration, words?}
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});

    /* ── Cache mémoire des blobs (clé → Blob) ──────────────────────────────
       IndexedDB est un complément asynchrone best-effort : ce cache est la
       source de la session (fonctionne même sans IDB, sous jsdom). */
    const AudioCache = {
        _map: new Map(),
        set(key, blob) { if (key && blob) this._map.set(String(key), blob); return blob; },
        get(key) { return this._map.get(String(key)) || null; },
        has(key) { return this._map.has(String(key)); },
        remove(key) { return this._map.delete(String(key)); },
        keys() { return Array.from(this._map.keys()); },
        clear() { this._map.clear(); },

        /* Persiste un blob en IndexedDB (best-effort : jamais une erreur
           bloquante — le cache mémoire reste utilisable). */
        async save(key, blob) {
            try {
                if (M.IDB && M.IDB.supported()) await M.IDB.putBlob(key, blob);
            } catch (e) { /* mode privé / quota : ignoré, honnête côté UI */ }
        },

        /* Recharge depuis IndexedDB les blobs référencés par le plan. */
        async load(plan) {
            if (!plan || !(M.IDB && M.IDB.supported())) return 0;
            const keys = new Set();
            const tracks = plan.audio && Array.isArray(plan.audio.tracks) ? plan.audio.tracks : [];
            tracks.forEach(t => { if (t && t.blobKey) keys.add(String(t.blobKey)); });
            let loaded = 0;
            for (const key of keys) {
                if (this.has(key)) continue;
                try {
                    const blob = await M.IDB.getBlob(key);
                    if (blob) { this.set(key, blob); loaded++; }
                } catch (e) { /* best-effort */ }
            }
            return loaded;
        },

        /* Supprime de la mémoire + d'IndexedDB (régénération/remplacement). */
        async purge(key) {
            this.remove(key);
            try {
                if (M.IDB && M.IDB.supported()) await M.IDB.deleteBlob(key);
            } catch (e) { /* best-effort */ }
        }
    };

    /* ── Mesure de durée (règle R6 : toujours mesurée) ──────────────────── */

    /* Entête RIFF/WAV : durée exacte = taille du bloc data / débit, sans
       décodeur. C'est la sortie de Piper (pcm2wav) et le seul chemin de
       mesure fiable sous jsdom (pas d'AudioContext). */
    function wavDurationSeconds(buffer) {
        try {
            const dv = new DataView(buffer);
            if (dv.byteLength < 44) return null;
            const str = (o, n) => {
                let s = '';
                for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint8(o + i));
                return s;
            };
            if (str(0, 4) !== 'RIFF' || str(8, 4) !== 'WAVE') return null;
            let off = 12;
            let rate = 0, channels = 0, bits = 0, dataSize = null;
            while (off + 8 <= dv.byteLength) {
                const id = str(off, 4);
                const size = dv.getUint32(off + 4, true);
                if (id === 'fmt ' && off + 24 <= dv.byteLength) {
                    channels = dv.getUint16(off + 10, true);
                    rate = dv.getUint32(off + 12, true);
                    bits = dv.getUint16(off + 22, true);
                } else if (id === 'data') {
                    /* Taille réellement disponible si l'annonce dépasse. */
                    dataSize = Math.min(size, dv.byteLength - (off + 8));
                    break;
                }
                off += 8 + size + (size % 2);
            }
            if (!rate || !channels || !bits || dataSize == null || dataSize <= 0) return null;
            const bytesPerSecond = rate * channels * (bits / 8);
            if (!bytesPerSecond) return null;
            const d = dataSize / bytesPerSecond;
            return d > 0 && isFinite(d) ? d : null;
        } catch (e) {
            return null;
        }
    }

    function blobToBuffer(blob) {
        if (blob && typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
        return new Promise((resolve, reject) => {
            try {
                const fr = new FileReader();
                fr.onload = () => resolve(fr.result);
                fr.onerror = () => reject(fr.error || new Error('lecture du blob'));
                fr.readAsArrayBuffer(blob);
            } catch (e) { reject(e); }
        });
    }

    /* Durée mesurée du blob : WAV (exact) → AudioContext → <audio>.
       Lève une Error honnête si AUCUN décodeur n'est disponible. */
    async function measureDuration(blob) {
        if (!blob || typeof blob.size !== 'number' || blob.size === 0) {
            throw new Error('Audio absent : durée mesurée impossible.');
        }
        try {
            const buf = await blobToBuffer(blob);
            const wav = wavDurationSeconds(buf);
            if (wav != null) return wav;
        } catch (e) { /* repli sur un décodeur navigateur */ }

        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
            let ctx = null;
            try {
                ctx = new AC();
                const buf = await blobToBuffer(blob);
                const decoded = await ctx.decodeAudioData(buf);
                if (decoded && decoded.duration > 0) return decoded.duration;
            } catch (e) { /* repli <audio> */ } finally {
                if (ctx) { try { ctx.close(); } catch (e) {} }
            }
        }
        if (typeof Audio === 'function' && window.URL && typeof URL.createObjectURL === 'function') {
            let url = null;
            try {
                const a = new Audio();
                url = URL.createObjectURL(blob);
                await new Promise((resolve, reject) => {
                    const done = () => { cleanup(); resolve(); };
                    const fail = () => { cleanup(); reject(new Error('décodage audio')); };
                    const cleanup = () => {
                        a.removeEventListener('loadedmetadata', done);
                        a.removeEventListener('error', fail);
                        try { URL.revokeObjectURL(url); } catch (e) {}
                    };
                    a.addEventListener('loadedmetadata', done);
                    a.addEventListener('error', fail);
                    a.src = url;
                });
                if (a.duration > 0 && isFinite(a.duration)) return a.duration;
            } catch (e) { /* final */ }
        }
        throw new Error('Durée mesurée impossible : décodeur audio indisponible dans ce navigateur.');
    }

    /* ── Voix disponibles (Piper, langues FR) ────────────────────────────── */
    const VOICES = [
        { voiceId: 'fr_FR-siwis-medium', gender: 'female', language: 'fr', label: 'Siwis — voix féminine' },
        { voiceId: 'fr_FR-tom-medium', gender: 'male', language: 'fr', label: 'Tom — voix masculine' },
        { voiceId: 'fr_FR-gilles-low', gender: 'male', language: 'fr', label: 'Gilles — voix masculine (léger)' }
    ];

    /* Résolution d'une voix de personnage → voiceId Piper. */
    function resolveVoice(voice) {
        const v = voice && typeof voice === 'object' ? voice : {};
        if (v.voiceId && VOICES.some(x => x.voiceId === v.voiceId)) return v.voiceId;
        const want = v.gender === 'male' ? 'male' : 'female';
        const hit = VOICES.find(x => x.gender === want) || VOICES[0];
        return hit.voiceId;
    }

    /* Délai de sécurité : une synthèse ne doit JAMAIS rester muette en
       « en cours » (v3.34.8). Piper télécharge un modèle de plusieurs dizaines
       de Mo au premier usage : le délai d'initialisation est donc large. */
    const VOICE_INIT_TIMEOUT_MS = 180000;
    const VOICE_TIMEOUT_MS = 120000;
    function withTimeout(promise, ms, label) {
        let timer = null;
        const guard = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(label + ' (' + Math.round(ms / 1000) + ' s).')), ms);
        });
        return Promise.race([promise, guard]).finally(() => clearTimeout(timer));
    }

    /* ── Fournisseurs ────────────────────────────────────────────────────── */
    const providers = {};
    let current = 'piper';
    const sessions = new Map();   /* voiceId → TtsSession Piper (réutilisée) */
    /* v3.34.10 : création en cours par voix. Sans cela, chaque scène relançait
       le téléchargement complet du modèle (60 Mo) pendant que la précédente
       n'était pas finie. */
    const pendingSessions = new Map();

    /* Détail court de la cause d'un échec, recopié dans le message levé —
       c'est lui qui atterrit dans track.ttsFallback (UI/journal : l'utilisateur
       voit POURQUOI Piper a cédé : « HTTP 404 for https://… », « modèle ou
       réseau », etc.). Jamais plus de 110 caractères. */
    function causeOf(e) {
        const m = e && e.message ? String(e.message) : (e ? String(e) : '');
        return m ? ' — ' + m.slice(0, 110) : '';
    }

    providers.piper = {
        label: 'Piper TTS — synthèse locale (navigateur, sans clé)',
        available() {
            const ok = typeof window.WebAssembly === 'object' &&
                typeof window.Worker === 'function' &&
                typeof fetch === 'function';
            return {
                ok: ok,
                provider: 'piper',
                voices: VOICES,
                message: ok ? '' :
                    'Synthèse locale indisponible : ce navigateur ne propose pas WebAssembly ou Worker.'
            };
        },
        async generate(opts) {
            let mod;
            try {
                /* Résolution absolue depuis le document : un import dynamique
                   dans un script classique se résout depuis le script (audio/),
                   ce qui visait un chemin inexistant en production. */
                mod = await import(new URL('./vendor/piper/piper-tts-web.js',
                    document.baseURI).href);
            } catch (e) {
                console.warn('[Motion] Piper : chargement du module impossible', e);
                throw new Error('Le moteur Piper n\'a pas pu être chargé ' +
                    '(fichier absent du site ou erreur réseau)' + causeOf(e) + '.');
            }
            const voiceId = resolveVoice(opts && opts.voice);
            let session = sessions.get(voiceId);
            if (!session) {
                let creating = pendingSessions.get(voiceId);
                if (!creating) {
                    creating = mod.TtsSession.create({
                        voiceId: voiceId,
                        progress: opts && opts.progress,
                        logger: opts && opts.logger
                    }).then(s2 => {
                        sessions.set(voiceId, s2);
                        pendingSessions.delete(voiceId);
                        return s2;
                    }, e2 => {
                        pendingSessions.delete(voiceId);
                        throw e2;
                    });
                    pendingSessions.set(voiceId, creating);
                }
                try {
                    session = await withTimeout(creating, VOICE_INIT_TIMEOUT_MS,
                        'Le chargement de la voix Piper a dépassé le délai');
                } catch (e) {
                    console.warn('[Motion] Piper : initialisation impossible', e);
                    throw new Error('Initialisation de la voix impossible ' +
                        '(modèle ou réseau)' + causeOf(e) + '. Réessaie plus tard.');
                }
            }
            try {
                const blob = await withTimeout(session.predict(String(opts.text)),
                    VOICE_TIMEOUT_MS, 'La synthèse Piper a dépassé le délai');
                return { blob: blob, words: null };
            } catch (e) {
                console.warn('[Motion] Piper : synthèse échouée', e);
                throw new Error('La synthèse de la voix a échoué ' +
                    'pour ce segment' + causeOf(e) + '. Réessaie.');
            }
        }
    };

    /* ── Voix de secours HORS LIGNE : espeak-ng (WebAssembly) ────────────
       Quand Piper échoue, l'export ne doit pas rester muet : espeak-ng
       produit un vrai WAV (blob, mesurable, exportable). Chargé à la
       demande depuis jsDelivr (épinglé en 1.0.2, autorisé par la CSP).
       Qualité robotique : c'est un secours, toujours signalé à l'utilisateur
       (track.ttsFallback + journal). Aucune clé, aucun envoi de texte. */
    const ESPEAK_URL = 'https://cdn.jsdelivr.net/npm/espeak-ng@1.0.2/dist/espeak-ng.js';
    let espeakModulePromise = null;
    function loadEspeak() {
        if (!espeakModulePromise) {
            espeakModulePromise = import(ESPEAK_URL).then(
                (m) => {
                    if (!m || typeof m.default !== 'function') throw new Error('module espeak-ng invalide');
                    return m.default;
                },
                (e) => { espeakModulePromise = null; throw e; });
        }
        return espeakModulePromise;
    }
    providers.espeak = {
        label: 'Voix de secours hors ligne (espeak-ng, WebAssembly)',
        available() {
            const ok = typeof window.WebAssembly === 'object' && typeof fetch === 'function';
            return {
                ok: ok,
                provider: 'espeak',
                voices: VOICES,
                message: ok ? '' : 'Voix de secours indisponible : WebAssembly absent.'
            };
        },
        async generate(opts) {
            const factory = await withTimeout(loadEspeak(), VOICE_INIT_TIMEOUT_MS,
                'Le chargement de la voix de secours a dépassé le délai');
            const voiceId = resolveVoice(opts && opts.voice);
            const v = VOICES.find(x => x.voiceId === voiceId);
            const lang = v && v.gender === 'male' ? 'fr+m3' : 'fr+f3';
            /* Une instance par segment : système de fichiers en mémoire propre. */
            const inst = await factory({
                print() {}, printErr() {},
                arguments: ['-v', lang, '-w', '/out.wav', String(opts.text)]
            });
            const data = inst.FS.readFile('/out.wav');
            if (!data || data.length < 44) throw new Error('espeak-ng n\'a produit aucun audio.');
            return { blob: new Blob([data], { type: 'audio/wav' }), words: null };
        }
    };

    /* ── Repli : voix du navigateur (Web Speech API) ───────────────────────
       Pas de blob (la synthèse est « live ») : la durée est ESTIMÉE au
       texte — jamais présentée comme mesurée. Lecture via speak(). */
    providers.browser = {
        label: 'Voix du navigateur (Web Speech API)',
        available() {
            const ok = typeof window.speechSynthesis === 'object' &&
                typeof window.SpeechSynthesisUtterance === 'function';
            return {
                ok: ok,
                provider: 'browser',
                voices: VOICES,
                message: ok ? '' :
                    'Voix du navigateur indisponible (Web Speech API absente).'
            };
        },
        async generate(opts) {
            const info = this.available();
            if (!info.ok) throw new Error(info.message || 'Voix du navigateur indisponible.');
            const text = String((opts && opts.text) || '');
            /* Estimation honnête : lecture ≈15 caractères/seconde en français. */
            const duration = Math.max(0.6, Math.min(120, text.length / 15));
            return { browser: true, blob: null, duration: duration, words: null };
        }
    };

    /* Durée estimée d'un segment en voix navigateur (partagée tests/UI). */
    function estimateBrowserDuration(text) {
        return Math.max(0.6, Math.min(120, String(text || '').length / 15));
    }

    function available() {
        const impl = providers[current];
        if (!impl) {
            return { ok: false, provider: current, voices: VOICES, message: 'Fournisseur inconnu.' };
        }
        const info = impl.available();
        return {
            ok: !!info.ok,
            provider: current,
            label: impl.label || current,
            voices: (info.voices && info.voices.length) ? info.voices : VOICES,
            message: info.message || ''
        };
    }

    /* Génération d'un segment : valide, synthétise, mesure la durée.
       Échec du fournisseur courant → repli AUTOMATIQUE sur la voix du
       navigateur (si disponible) ; sinon lève une Error au message
       français (l'appelant pose statut `error`). */
    async function generate(opts) {
        const text = String((opts && opts.text) || '').trim();
        if (!text) throw new Error('Texte vide : rien à synthétiser.');
        if (text.length > 1200) {
            throw new Error('Texte trop long pour une synthèse unique (1200 caractères maximum).');
        }
        const impl = providers[current];
        if (!impl) throw new Error('Fournisseur vocal inconnu : ' + current);
        let res;
        try {
            /* v3.34.10 : le délai global couvre le chargement (180 s) PUIS la
               synthèse (120 s) — avant, 120 s coupaient Piper pendant son
               téléchargement. */
            res = await withTimeout(impl.generate(Object.assign({}, opts, { text: text })),
                VOICE_INIT_TIMEOUT_MS + VOICE_TIMEOUT_MS, 'La synthèse vocale a dépassé le délai');
        } catch (e) {
            /* v3.34.9 : Piper en panne → voix de secours hors ligne (espeak-ng)
               AVANT toute voix navigateur : elle produit un blob, donc l'export
               garde une piste sonore. Signalée (fallback) pour l'utilisateur. */
            const esp = providers.espeak;
            if (current !== 'espeak' && esp && esp.available().ok) {
                try {
                    const alt = await withTimeout(esp.generate(Object.assign({}, opts, { text: text })),
                        VOICE_INIT_TIMEOUT_MS + VOICE_TIMEOUT_MS, 'La voix de secours a dépassé le délai');
                    if (alt && alt.blob) {
                        const dur = await measureDuration(alt.blob);
                        console.warn('[Motion] Voix : secours espeak-ng utilisé', e);
                        return {
                            blob: alt.blob,
                            duration: dur,
                            words: null,
                            provider: 'espeak',
                            browser: false,
                            fallback: 'Piper indisponible (' + String((e && e.message) || e).slice(0, 110) +
                                ') — voix de secours espeak-ng hors ligne utilisée'
                        };
                    }
                } catch (e2) {
                    console.warn('[Motion] Voix : secours espeak-ng échoué', e2);
                }
            }
            /* v3.34.8 : PLUS de repli automatique vers la voix du navigateur.
               Elle était prise par défaut dès qu'une synthèse Piper échouait,
               sans que l'utilisateur le demande. L'erreur réelle remonte
               (piste en statut `error`, régénérable) ; la voix du navigateur
               ne sert QUE si l'appelant la demande explicitement. */
            const browser = providers.browser;
            const wantsFallback = !!(opts && opts.allowBrowserFallback);
            const canFallback = wantsFallback && current !== 'browser' && browser &&
                browser.available().ok;
            if (!canFallback) throw e;
            console.warn('[Motion] Voix : repli demandé sur la voix du navigateur', e);
            const alt = await browser.generate(Object.assign({}, opts, { text: text }));
            return {
                blob: null,
                duration: alt.duration,
                words: null,
                provider: 'browser',
                browser: true,
                fallback: (e && e.message) || String(e)
            };
        }
        if (res && res.browser) {
            return {
                blob: null,
                duration: res.duration,
                words: res.words || null,
                provider: 'browser',
                browser: true,
                fallback: null
            };
        }
        if (!res || !res.blob) throw new Error('Le fournisseur n’a renvoyé aucun audio.');
        const duration = await measureDuration(res.blob);
        return { blob: res.blob, duration: duration, words: res.words || null, provider: current };
    }

    function register(name, impl) {
        if (!name || !impl || typeof impl.generate !== 'function') {
            throw new Error('Fournisseur invalide (generate requis).');
        }
        providers[String(name)] = impl;
        return providers[name];
    }

    function useProvider(name) {
        if (!providers[name]) throw new Error('Fournisseur inconnu : ' + name);
        current = String(name);
        return current;
    }

    function listProviders() {
        return Object.keys(providers).map(k => ({
            name: k, label: providers[k].label || k, active: k === current
        }));
    }

    /* ── Écoute d'un blob (aperçu) ───────────────────────────────────────── */
    let playing = null;
    function play(blob) {
        if (typeof Audio !== 'function' || !window.URL || typeof URL.createObjectURL !== 'function') {
            return false;
        }
        try {
            if (playing) { try { playing.pause(); } catch (e) {} playing = null; }
            const a = new Audio(URL.createObjectURL(blob));
            playing = a;
            const p = a.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
            return true;
        } catch (e) {
            return false;
        }
    }

    function stop() {
        if (playing) { try { playing.pause(); } catch (e) {} playing = null; }
    }

    /* ── Voix navigateur : lecture live (aperçu) ───────────────────────────
       La Web Speech API ne produit aucun fichier : speak() sert à l'écoute
       d'une piste `tts:'browser'` (le bouton Écouter, l'aperçu).
       v3.34 : on CHOISIT explicitement une voix FR (sans ça, la voix
       système par défaut est souvent anglaise → « voix bizarre »). */
    function pickBrowserVoice(lang) {
        try {
            const s = window.speechSynthesis;
            if (!s || typeof s.getVoices !== 'function') return null;
            const vs = s.getVoices() || [];
            if (!vs.length) return null;
            const want = String(lang || 'fr');
            const isWanted = v => {
                const l = String((v && v.lang) || '').replace('_', '-');
                return l.toLowerCase().indexOf(want.toLowerCase() + '-') === 0 ||
                    l.toLowerCase() === want.toLowerCase();
            };
            const pool = vs.filter(isWanted);
            if (!pool.length) return null;
            return pool.find(v => v.localService && v.default) ||
                pool.find(v => v.localService) ||
                pool.find(v => v.default) ||
                pool[0];
        } catch (e) {
            return null;
        }
    }

    function speak(text) {
        const s = window.speechSynthesis;
        const U = window.SpeechSynthesisUtterance;
        if (!s || typeof U !== 'function' || typeof s.speak !== 'function') return false;
        const t = String(text || '').trim();
        if (!t) return false;
        try {
            if (typeof s.cancel === 'function') s.cancel();
            const u = new U(t);
            u.lang = 'fr-FR';
            const v = pickBrowserVoice('fr');
            if (v) u.voice = v;
            s.speak(u);
            return true;
        } catch (e) {
            return false;
        }
    }

    function stopSpeak() {
        const s = window.speechSynthesis;
        if (s && typeof s.cancel === 'function') {
            try { s.cancel(); } catch (e) { /* rien */ }
        }
    }

    /* Texte d'une piste vocale, relu dans le plan (narration ou réplique). */
    function trackText(plan, track) {
        if (!plan || !track || !Array.isArray(plan.scenes)) return '';
        for (let i = 0; i < plan.scenes.length; i++) {
            const scene = plan.scenes[i];
            if (!scene || scene.id !== track.sceneId) continue;
            if (track.kind === 'narration') return String(scene.narration || '');
            const lines = Array.isArray(scene.dialogue) ? scene.dialogue : [];
            const line = lines[Number(track.dialogueIndex)];
            return line ? String(line.text || '') : '';
        }
        return '';
    }

    M.AudioCache = AudioCache;
    M.VoiceService = {
        VOICES, providers,
        available, generate, register, useProvider, listProviders,
        resolveVoice, measureDuration, wavDurationSeconds, blobToBuffer,
        play, stop, speak, stopSpeak, trackText, estimateBrowserDuration,
        pickBrowserVoice
    };
})();

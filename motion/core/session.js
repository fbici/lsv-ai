/* ═══════════════════════════════════════════════════════════════════════════
   LSV Motion Studio — session (jeton de compte à jour)
   ───────────────────────────────────────────────────────────────────────────
   Le jeton Supabase expire (environ 1 h). Motion le lisait tel quel dans
   localStorage : après une session longue, la passerelle répondait 401 pour
   les images (« dépôt média refusé », décor à l'export).

   Ce module renouvelle le jeton AVANT son expiration (refresh_token) et
   peut le forcer après un 401. Il écrit dans la même clé que le reste de
   l'application (`lsv4_account`), sans rien effacer d'autre.
   Exposé : window.LSVMotion.Session.{ token(), refresh() }.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    const M = (window.LSVMotion = window.LSVMotion || {});
    const KEY = 'lsv4_account';
    const MARGIN_S = 60;

    function read() {
        try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
    }
    function write(a) {
        try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* stockage plein : rien */ }
    }

    let inflight = null;

    /* Renouvellement réel (une seule requête à la fois). Renvoie le nouveau
       jeton, ou '' si le renouvellement est impossible (reconnexion requise). */
    function refresh() {
        if (inflight) return inflight;
        const a = read();
        const cfg = window.LSV_CONFIG || {};
        const base = String(cfg.SUPABASE_URL || '').replace(/\/+$/, '');
        const anon = String(cfg.SUPABASE_ANON_KEY || '');
        if (!a || !a.refresh_token || !base || !anon) return Promise.resolve('');
        inflight = (async () => {
            try {
                const res = await fetch(base + '/auth/v1/token?grant_type=refresh_token', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', apikey: anon },
                    body: JSON.stringify({ refresh_token: a.refresh_token })
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const d = await res.json();
                if (!d || !d.access_token) throw new Error('réponse sans jeton');
                const next = Object.assign({}, a, {
                    access_token: d.access_token,
                    refresh_token: d.refresh_token || a.refresh_token,
                    expires_at: Math.floor(Date.now() / 1000) + (Number(d.expires_in) || 3600)
                });
                write(next);
                return next.access_token;
            } catch (e) {
                console.warn('[Motion] Session : renouvellement impossible', e);
                return '';
            } finally {
                inflight = null;
            }
        })();
        return inflight;
    }

    /* Jeton utilisable maintenant : renouvelé si proche de l'expiration. */
    async function token() {
        const a = read();
        if (!a || !a.access_token) return '';
        const now = Math.floor(Date.now() / 1000);
        if (!a.expires_at || a.expires_at - now > MARGIN_S) return String(a.access_token);
        return (await refresh()) || '';
    }

    M.Session = { token: token, refresh: refresh };
})();

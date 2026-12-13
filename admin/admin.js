/* ═══════════════════════════════════════════════════════════════════════════
   LSV.ai — Back-office Admin
   ───────────────────────────────────────────────────────────────────────────
   • Authentification réelle via Supabase Auth (vérification côté serveur,
      mots de passe hachés, JWT) — aucun identifiant dans ce fichier.
   • Connexion UNIQUEMENT depuis cet écran : aucune création de compte n'y
      est proposée (le back-office ne doit jamais ressembler à une page
      d'inscription publique — voir la liste blanche ci-dessous).
   • Liste blanche : la lecture des stats est conditionnée à is_admin()
     (table public.admin_emails) — un compte non autorisé reste sur l'écran
     de connexion avec un message explicite, sans aucune donnée affichée.
   • Lecture des statistiques soumise aux politiques RLS Supabase :
     sans session valide, la base ne renvoie STRICTEMENT RIENT.
   • Tolérance aux pannes : si Supabase/le réseau est indisponible, l'admin
     affiche un message d'erreur, sans casser quoi que ce soit.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    var MAX_ROWS = 20000;
    var MAX_PRIOR = 8000;

    var State = {
        client: null,
        user: null,
        session: null,
        isAdmin: false,
        checking: false,
        rows: [],
        pool: [],
        users: [],
        actions: [],
        logs: [],
        limits: {},
        usage: [],
        loadingLimits: false,
        loadingUsage: false,
        loadingActions: false,
        loadingLogs: false,
        priorVisitors: [],
        range: 'today',
        page: 'overview',
        syncedAt: null,
        refreshTimer: null,
        refreshSec: 60,
        activityFilter: 'all',
        activityLimit: 50,
        loading: false
    };

    var PAGE_META = {
        overview: { title: "Vue d'ensemble", sub: "Vue globale de l'usage de LSV.ai" },
        activity: { title: 'Activité', sub: 'Flux des derniers événements (sans données privées)' },
        errors: { title: 'Erreurs', sub: 'Erreurs de génération et incidents remontés par le front' },
        images: { title: 'Images', sub: 'Statistiques de génération d’images' },
        videos: { title: 'Vidéos', sub: 'Statistiques de génération de vidéos' },
        chat: { title: 'Chat IA', sub: 'Usage du chat intégré' },
        motion: { title: 'Motion', sub: 'Module Motion Control' },
        users: { title: 'Utilisateurs', sub: 'Comptes créés sur LSV.ai (nom, e-mail, connexion)' },
        actions: { title: 'Actions', sub: 'Détail de l\'activité de chaque compte (images, vidéos, chat, projets)' },
        limits: { title: 'Limites et quotas', sub: 'Quotas journaliers par compte, protections globales, interruption d\'urgence' },
        logs: { title: 'Journal', sub: 'Qui a fait quoi, quand — trace d\'audit du back-office' },
        settings: { title: 'Paramètres', sub: 'Connexion, session et actualisation' }
    };

    var TAB_NAMES = {
        dashboard: 'Tableau de bord', chat: 'Chat IA', image: 'Images', video: 'Vidéos',
        enhancer: 'Enhancer', motion: 'Motion', storyboard: 'Storyboard', workflows: 'Workflows',
        locks: 'Cohérence', batch: 'Batch', projects: 'Projets', library: 'Bibliothèque',
        history: 'Historique', advanced: 'Avancé'
    };

    var COLORS = {
        image: '#0d9488', video: '#7c3aed', chat: '#2563eb',
        motion: '#ea580c', error: '#dc2626', project: '#d97706', tab: '#8a8a94'
    };

    /* ── Utilitaires ────────────────────────────────────────────────────── */
    function $(id) { return document.getElementById(id); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function num(n) {
        n = Number(n) || 0;
        return n.toLocaleString('fr-FR');
    }
    function pct(a, b) { return b > 0 ? Math.round((a / b) * 100) : 0; }
    function toast(msg, type) {
        var el = $('toast'), icon = $('toast-icon'), txt = $('toast-text');
        if (!el) return;
        el.className = 'toast';
        icon.textContent = type === 'error' ? 'error' : (type === 'success' ? 'check_circle' : 'info');
        txt.textContent = msg;
        void el.offsetWidth;
        el.classList.add('visible');
        if (type) el.classList.add(type);
        clearTimeout(toast._t);
        toast._t = setTimeout(function () { el.classList.remove('visible'); }, 3200);
    }
    function fmtTime(iso) {
        var d = new Date(iso);
        return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
    function fmtDateTime(iso) {
        var d = new Date(iso);
        return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }) + ' ' +
            d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
    function dayStart(d) {
        var x = new Date(d); x.setHours(0, 0, 0, 0); return x;
    }
    function rangeStart(range) {
        var now = new Date();
        if (range === 'today') return dayStart(now);
        if (range === '7d') { var a = dayStart(now); a.setDate(a.getDate() - 6); return a; }
        if (range === '30d') { var b = dayStart(now); b.setDate(b.getDate() - 29); return b; }
        return null; // "tout"
    }
    function isSuccess(row) {
        var p = row.props || {};
        return p.status !== 'error';
    }
    function isErrorRow(row) {
        var p = row.props || {};
        return row.event === 'generation_error' ||
            (row.event === 'chat_used' && p.status === 'error') ||
            (row.event === 'enhancer_used' && p.status === 'error');
    }
    /* Décompose un message d'erreur de génération. Le client envoie
       `HTTP <code> [<id de requête>] — <message sanitisé>` : le code dit où ça
       a cassé, l'id permet de retrouver la ligne `amont-status` des journaux de
       la fonction Edge, où figurent le VRAI statut amont et un extrait. */
    function parseErrorDetail(raw) {
        var s = String(raw || '');
        return {
            status: (s.match(/HTTP\s+(\d{3})/) || [])[1] || '',
            reqId: (s.match(/\[\s*([a-z0-9]+-[a-z0-9]+)\s*\]/) || [])[1] || ''
        };
    }

    /* ── Authentification ───────────────────────────────────────────────── */
    function isConfigured() {
        var c = window.LSV_CONFIG || {};
        var url = String(c.SUPABASE_URL || '');
        var key = String(c.SUPABASE_ANON_KEY || '');
        return !!(url && key &&
            url.indexOf('YOUR_PROJECT_REF') === -1 &&
            url.indexOf('supabase.co') !== -1 &&
            key.indexOf('YOUR_SUPABASE_ANON_KEY') === -1 &&
            key.length > 30);
    }

    function showLogin(msg, kind) {
        $('admin-app').classList.add('hidden');
        $('auth-screen').classList.remove('hidden');
        var st = $('auth-status');
        st.className = 'auth-status' + (kind ? ' ' + kind : '');
        st.textContent = msg || 'Connecte-toi pour afficher les statistiques.';
        var err = $('login-error');
        if (msg && kind === 'error') { err.textContent = msg; err.classList.remove('hidden'); }
        else { err.classList.add('hidden'); }
    }

    function showApp() {
        $('auth-screen').classList.add('hidden');
        $('admin-app').classList.remove('hidden');
        $('admin-email').textContent = (State.user && State.user.email) || 'admin';
        renderSettings();
    }

    function friendlyAuthError(message) {
        var m = String(message || '').toLowerCase();
        if (m.indexOf('invalid login') !== -1) return 'Identifiants incorrects.';
        if (m.indexOf('email not confirmed') !== -1) return 'E-mail non confirmé : clique sur le lien reçu puis reconnecte-toi.';
        if (m.indexOf('rate limit') !== -1 || m.indexOf('too many') !== -1) return 'Trop de tentatives, réessaie plus tard.';
        if (m.indexOf('fetch') !== -1 || m.indexOf('network') !== -1) return 'Impossible de joindre Supabase (réseau).';
        return message || 'Échec de la connexion.';
    }

    /* Connexion (aucun mode inscription sur cet écran) ───────────────────── */
    function buttonLabel() {
        return '<span class="ms">lock</span> Se connecter';
    }
    function setBusy(btn, busy) {
        btn.disabled = busy;
        btn.innerHTML = busy
            ? '<span class="ms">progress_activity</span> Vérification…'
            : buttonLabel();
    }

    function initAuth() {
        var form = $('login-form');
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var email = $('login-email').value.trim();
            var password = $('login-password').value;
            var btn = $('login-btn');
            if (!State.client) { showLogin('Service d\'authentification indisponible.', 'error'); return; }
            setBusy(btn, true);
            State.client.auth.signInWithPassword({ email: email, password: password })
                .then(function (res) {
                    setBusy(btn, false);
                    if (res.error) { showLogin(friendlyAuthError(res.error.message), 'error'); return; }
                    State.user = res.data.user;
                    onSignedIn();
                })
                .catch(function (err) {
                    setBusy(btn, false);
                    showLogin(friendlyAuthError(err && err.message), 'error');
                });
        });

        $('logout-btn').addEventListener('click', doLogout);
        $('settings-logout').addEventListener('click', doLogout);
        initKeyCard();
    initPoolKeys();
    initToolKeys();
    initMistralKey();
    }

    function doLogout() {
        if (State.client) State.client.auth.signOut().catch(function () {});
        State.user = null;
        State.isAdmin = false;
        State.rows = [];
        State.priorVisitors = [];
        stopAutoRefresh();
        showLogin('Déconnecté.');
        toast('Déconnecté', 'success');
    }

    /* Liste blanche : la RLS renvoie zéro ligne aux non-admins, donc on
       interroge explicitement is_admin() avant d'ouvrir le tableau de bord. */
    function checkAdminAccess() {
        if (!State.client || typeof State.client.rpc !== 'function') {
            return Promise.resolve({
                ok: false,
                msg: 'Script SQL à exécuter : supabase/upgrade-admin-whitelist.sql (fonction is_admin introuvable).'
            });
        }
        return State.client.rpc('is_admin')
            .then(function (res) {
                if (res && res.error) {
                    return {
                        ok: false,
                        msg: 'Script SQL à exécuter : supabase/upgrade-admin-whitelist.sql (' +
                            friendlyAuthError(res.error.message) + ')'
                    };
                }
                if (!res || res.data !== true) {
                    return { ok: false, msg: 'Compte non autorisé : cet accès est réservé aux e-mails de la liste blanche.' };
                }
                return { ok: true };
            })
            .catch(function () {
                return {
                    ok: false,
                    msg: 'Script SQL à exécuter : supabase/upgrade-admin-whitelist.sql (fonction is_admin introuvable).'
                };
            });
    }

    function onSignedIn() {
        if (!State.user || State.checking) return;
        if (!$('admin-app').classList.contains('hidden')) return;
        State.checking = true;
        checkAdminAccess().then(function (res) {
            State.checking = false;
            if (!State.user) return;
            if (!res.ok) {
                State.isAdmin = false;
                stopAutoRefresh();
                showLogin(res.msg, 'error');
                return;
            }
            State.isAdmin = true;
            showApp();
            toast('Connexion réussie', 'success');
            load(true);
            startAutoRefresh();
        });
    }

    /* ── Chargement des données (RLS : refusé sans session) ─────────────── */
    function load(showToast) {
        if (!State.client || !State.user) return Promise.resolve();
        if (State.loading) return Promise.resolve();
        State.loading = true;
        $('refresh-btn').disabled = true;

        var start = rangeStart(State.range);
        var q = State.client.from('analytics_events')
            .select('created_at, visitor_id, session_id, event, props')
            .order('created_at', { ascending: false })
            .limit(MAX_ROWS);
        if (start) q = q.gte('created_at', start.toISOString());

        var priorQ = null;
        if (start) {
            priorQ = State.client.from('analytics_events')
                .select('visitor_id')
                .lt('created_at', start.toISOString())
                .limit(MAX_PRIOR);
        }

        return Promise.all([
            q,
            priorQ ? priorQ : Promise.resolve({ data: [], error: null })
        ]).then(function (results) {
            State.loading = false;
            $('refresh-btn').disabled = false;
            var res = results[0], prior = results[1];

            if (res.error) {
                if (/JWT|401|permission/i.test(res.error.message || '')) {
                    doLogout();
                    showLogin('Session expirée, reconnecte-toi.', 'error');
                } else {
                    toast('Lecture impossible : ' + res.error.message, 'error');
                }
                return;
            }
            State.rows = res.data || [];
            State.priorVisitors = (prior && prior.data ? prior.data : []).map(function (r) { return r.visitor_id; });
            State.syncedAt = new Date();
            $('last-sync').textContent = 'MAJ ' + State.syncedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            renderAll();
            if (showToast) toast(num(State.rows.length) + ' événements chargés', 'success');
        }).catch(function (err) {
            State.loading = false;
            $('refresh-btn').disabled = false;
            toast('Erreur réseau : ' + (err && err.message), 'error');
        });
    }

    /* ── Agrégats ───────────────────────────────────────────────────────── */
    function metrics(rows) {
        var visitors = {}, sessions = {};
        var m = {
            visitors: 0, sessions: 0, newVisitors: 0, returning: 0,
            pageviews: 0, images: 0, videos: 0, chats: 0, chatErrors: 0,
            errors: 0, projects: 0, motionOpens: 0, enhancers: 0, last: null
        };
        var prior = {};
        State.priorVisitors.forEach(function (v) { prior[v] = true; });
        var seen = {};

        rows.forEach(function (r) {
            visitors[r.visitor_id] = true;
            sessions[r.session_id] = true;
            if (!m.last || r.created_at > m.last) m.last = r.created_at;
            switch (r.event) {
                case 'page_view': m.pageviews++; break;
                case 'image_generated': m.images++; break;
                case 'video_generated': m.videos++; break;
                case 'chat_used':
                    m.chats++;
                    if (!isSuccess(r)) { m.chatErrors++; m.errors++; }
                    break;
                case 'project_created': m.projects++; break;
                case 'enhancer_used':
                    m.enhancers++;
                    if (!isSuccess(r)) m.errors++;
                    break;
                case 'tab_view':
                    if ((r.props || {}).tab === 'motion') m.motionOpens++;
                    break;
                case 'generation_error': m.errors++; break;
                default: break;
            }
        });

        m.visitors = Object.keys(visitors).length;
        m.sessions = Object.keys(sessions).length;
        Object.keys(visitors).forEach(function (v) {
            if (prior[v]) m.returning++; else m.newVisitors++;
        });
        return m;
    }

    function dayKeyOf(iso) {
        var d = new Date(iso);
        return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
    function hourKeyOf(iso) {
        var d = new Date(iso);
        return dayKeyOf(iso) + 'T' + ('0' + d.getHours()).slice(-2) + ':00';
    }

    function bucketize(rows, hourly) {
        var out = [];
        var index = {};
        var now = new Date();

        function push(key, label) {
            var item = { key: key, label: label, total: 0, images: 0, videos: 0, chat: 0, errors: 0, visitors: {} };
            index[key] = item;
            out.push(item);
            return item;
        }

        if (hourly) {
            var h0 = dayStart(now);
            for (var h = 0; h <= now.getHours(); h++) {
                var d = new Date(h0.getTime() + h * 3600000);
                push(hourKeyOf(d.toISOString()), ('0' + h).slice(-2) + 'h');
            }
        } else {
            var start = rangeStart(State.range) || (State.rows.length ? new Date(State.rows[State.rows.length - 1].created_at) : dayStart(now));
            start = dayStart(start);
            var cur = dayStart(now);
            var count = Math.round((cur - start) / 86400000);
            count = Math.min(Math.max(count, 0), 60);
            for (var i = count; i >= 0; i--) {
                var dd = new Date(cur.getTime() - i * 86400000);
                var k = dayKeyOf(dd.toISOString());
                push(k, ('0' + dd.getDate()).slice(-2) + '/' + ('0' + (dd.getMonth() + 1)).slice(-2));
            }
        }

        rows.forEach(function (r) {
            var key = hourly ? hourKeyOf(r.created_at) : dayKeyOf(r.created_at);
            var item = index[key] || push(key, key.slice(5));
            item.total++;
            item.visitors[r.visitor_id] = true;
            if (r.event === 'image_generated') item.images++;
            else if (r.event === 'video_generated') item.videos++;
            else if (r.event === 'chat_used' && isSuccess(r)) item.chat++;
            if (isErrorRow(r)) item.errors++;
        });

        out.forEach(function (o) { o.visitorCount = Object.keys(o.visitors).length; });
        return out;
    }

    function countBy(rows, fn) {
        var map = {};
        rows.forEach(function (r) {
            var k = fn(r);
            if (k === undefined || k === null || k === '') k = '—';
            map[k] = (map[k] || 0) + 1;
        });
        return Object.keys(map).map(function (k) { return { label: k, value: map[k] }; })
            .sort(function (a, b) { return b.value - a.value; });
    }

    function usageRows(rows) {
        var total = 0;
        var items = [
            { name: 'Images', value: rows.filter(function (r) { return r.event === 'image_generated'; }).length, color: COLORS.image },
            { name: 'Vidéos', value: rows.filter(function (r) { return r.event === 'video_generated'; }).length, color: COLORS.video },
            { name: 'Chat IA', value: rows.filter(function (r) { return r.event === 'chat_used'; }).length, color: COLORS.chat },
            { name: 'Motion', value: rows.filter(function (r) { return r.event === 'motion_generated'; }).length, color: COLORS.motion },
            { name: 'Enhancer', value: rows.filter(function (r) { return r.event === 'enhancer_used'; }).length, color: COLORS.project }
        ];
        items.forEach(function (i) { total += i.value; });
        items.forEach(function (i) { i.pct = total > 0 ? Math.round((i.value / total) * 100) : 0; });
        return { items: items, total: total };
    }

    /* ── Graphique (SVG maison, sans dépendance) ────────────────────────── */
    function chartHTML(points, opts) {
        opts = opts || {};
        if (!points.length || points.every(function (p) { return !p.bar && !p.line; })) {
            return '<div class="chart-empty">Aucune donnée sur la période</div>';
        }
        var W = 620, H = 200, PL = 34, PR = 10, PT = 12, PB = 26;
        var iw = W - PL - PR, ih = H - PT - PB;
        var maxBar = Math.max.apply(null, points.map(function (p) { return p.bar || 0; }));
        var maxLine = Math.max.apply(null, points.map(function (p) { return p.line || 0; }));
        var max = Math.max(maxBar, maxLine, 1);
        var step = iw / points.length;
        var barW = Math.max(2, Math.min(26, step * 0.6));
        var parts = [];

        // grille + axe Y
        for (var g = 0; g <= 3; g++) {
            var y = PT + ih - (ih * g / 3);
            var val = Math.round(max * g / 3);
            parts.push('<line x1="' + PL + '" y1="' + y + '" x2="' + (W - PR) + '" y2="' + y + '" stroke="#e8e8e4" stroke-width="1"/>');
            parts.push('<text x="' + (PL - 6) + '" y="' + (y + 3.5) + '" text-anchor="end" font-size="9" fill="#b8b8c0" font-family="JetBrains Mono, monospace">' + val + '</text>');
        }

        // barres
        var linePts = [];
        points.forEach(function (p, i) {
            var cx = PL + step * i + step / 2;
            if (p.bar) {
                var bh = (p.bar / max) * ih;
                parts.push('<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + (PT + ih - bh).toFixed(1) +
                    '" width="' + barW.toFixed(1) + '" height="' + Math.max(bh, 1).toFixed(1) +
                    '" rx="3" fill="' + (opts.barColor || COLORS.image) + '" opacity="0.9"><title>' + esc(p.label) + ' : ' + p.bar + '</title></rect>');
            }
            if (typeof p.line === 'number') {
                var ly = PT + ih - (p.line / max) * ih;
                linePts.push(cx.toFixed(1) + ',' + ly.toFixed(1));
            }
        });

        if (linePts.length) {
            parts.push('<polyline points="' + linePts.join(' ') + '" fill="none" stroke="' + (opts.lineColor || COLORS.chat) +
                '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
            linePts.forEach(function (pt, i) {
                var xy = pt.split(',');
                parts.push('<circle cx="' + xy[0] + '" cy="' + xy[1] + '" r="2.6" fill="#fff" stroke="' + (opts.lineColor || COLORS.chat) + '" stroke-width="1.6"><title>' + esc(points[i].label) + ' : ' + points[i].line + ' visiteurs</title></circle>');
            });
        }

        // labels X (sous-échantillonnés)
        var every = Math.ceil(points.length / 8);
        points.forEach(function (p, i) {
            if (i % every !== 0 && i !== points.length - 1) return;
            var cx = PL + step * i + step / 2;
            parts.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="9" fill="#8a8a94" font-family="Inter, sans-serif">' + esc(p.label) + '</text>');
        });

        return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img">' + parts.join('') + '</svg>';
    }

    function activityChartPoints(rows, hourly) {
        var buckets = bucketize(rows, hourly);
        return buckets.map(function (b) {
            return { label: b.label, bar: b.total, line: b.visitorCount };
        });
    }

    /* ── Rendu : composants ─────────────────────────────────────────────── */
    function kpi(label, value, foot, icon, color, footClass) {
        return '<div class="kpi" style="--kpi-color:' + (color || COLORS.image) + '">' +
            '<div class="kpi-label"><span class="ms">' + (icon || 'analytics') + '</span>' + esc(label) + '</div>' +
            '<div class="kpi-value">' + value + '</div>' +
            (foot ? '<div class="kpi-foot ' + (footClass || '') + '">' + foot + '</div>' : '') +
            '</div>';
    }

    function breakdownHTML(items, color) {
        if (!items.length) return '<div class="empty">Aucune donnée</div>';
        var max = items[0].value || 1;
        return items.slice(0, 8).map(function (i) {
            return '<div class="breakdown-row">' +
                '<span class="breakdown-label" title="' + esc(i.label) + '">' + esc(i.label) + '</span>' +
                '<span class="breakdown-bar"><i style="width:' + Math.round((i.value / max) * 100) + '%;background:' + (color || COLORS.image) + '"></i></span>' +
                '<span class="breakdown-val">' + num(i.value) + '</span>' +
            '</div>';
        }).join('');
    }

    function usageHTML(usage) {
        if (!usage.total) return '<div class="empty">Aucune génération sur la période</div>';
        return usage.items.map(function (i) {
            return '<div class="usage-row">' +
                '<span class="usage-name">' + esc(i.name) + '</span>' +
                '<span class="usage-track"><span class="usage-fill" style="width:' + Math.max(i.pct, 1) + '%;background:' + i.color + '">' +
                    (i.pct >= 8 ? '<span>' + i.pct + '%</span>' : '') + '</span></span>' +
                '<span class="usage-pct">' + (i.pct < 8 ? i.pct + '%' : num(i.value)) + '</span>' +
            '</div>';
        }).join('');
    }

    function tableHTML(headers, rows) {
        if (!rows.length) return '<div class="empty">Aucune donnée</div>';
        return '<table><thead><tr>' +
            headers.map(function (h) { return '<th' + (h.num ? ' class="num"' : '') + '>' + esc(h.label) + '</th>'; }).join('') +
            '</tr></thead><tbody>' +
            rows.map(function (r) {
                return '<tr>' + r.map(function (c, i) {
                    return '<td' + (headers[i].num ? ' class="num"' : '') + '>' + c + '</td>';
                }).join('') + '</tr>';
            }).join('') +
            '</tbody></table>';
    }

    function feedItem(row) {
        var p = row.props || {};
        var icon = 'circle', cls = 'tab', title = row.event, meta = '', full = '';
        switch (row.event) {
            case 'page_view': icon = 'visibility'; cls = 'tab'; title = 'Page ouverte'; meta = p.path || '/'; break;
            case 'tab_view': icon = 'tab'; cls = 'tab'; title = 'Onglet · ' + (TAB_NAMES[p.tab] || p.tab || '—'); break;
            case 'image_generated':
                icon = 'image'; cls = 'image'; title = p.source === 'batch' ? 'Image générée (batch)' : 'Image générée';
                meta = [p.model, p.size, p.ratio, p.style ? 'style ' + p.style : null].filter(Boolean).join(' · ');
                break;
            case 'video_generated':
                icon = 'movie'; cls = 'video'; title = p.source === 'batch' ? 'Vidéo générée (batch)' : 'Vidéo générée';
                meta = [p.model, p.mode, p.duration ? p.duration + 's' : null, p.segments > 1 ? p.segments + ' segments' : null].filter(Boolean).join(' · ');
                break;
            case 'chat_used':
                icon = p.status === 'error' ? 'error' : 'forum';
                cls = p.status === 'error' ? 'error' : 'chat';
                title = p.status === 'error' ? 'Erreur Chat IA' : 'Chat IA utilisé';
                meta = p.detail ? String(p.detail).slice(0, 90) : '';
                full = p.detail ? String(p.detail) : '';
                break;
            case 'project_created': icon = 'folder'; cls = 'project'; title = 'Projet créé'; meta = 'type ' + (p.type || 'general'); break;
            case 'generation_error':
                icon = 'error'; cls = 'error'; title = 'Erreur · ' + (p.feature || 'inconnu');
                meta = String(p.detail || '').slice(0, 110);
                /* Le texte affiché reste court, mais le survol donne le détail
                   complet — code HTTP et identifiant de requête compris. */
                full = String(p.detail || '');
                break;
            case 'enhancer_used':
                icon = p.status === 'error' ? 'error' : 'auto_fix_high';
                cls = p.status === 'error' ? 'error' : 'project';
                title = p.status === 'error' ? 'Erreur Enhancer' : 'Prompt amélioré';
                meta = [p.type, p.style].filter(Boolean).join(' · ');
                break;
            case 'motion_generated': icon = 'animation'; cls = 'project'; title = 'Motion générée'; break;
            case 'account_created': icon = 'person_add'; cls = 'project'; title = 'Compte créé'; break;
            case 'account_signed_in': icon = 'verified_user'; cls = 'tab'; title = 'Connexion compte'; break;
            default: icon = 'bolt'; title = row.event;
        }
        return '<div class="feed-item"' + (full ? ' title="' + esc(full) + '"' : '') + '>' +
            '<div class="feed-icon ' + cls + '"><span class="ms">' + icon + '</span></div>' +
            '<div class="feed-body">' +
                '<div class="feed-title">' + esc(title) + '</div>' +
                (meta ? '<div class="feed-meta">' + esc(meta) + '</div>' : '') +
            '</div>' +
            '<div class="feed-time">' + fmtTime(row.created_at) + '</div>' +
        '</div>';
    }

    function feedHTML(rows, limit) {
        if (!rows.length) return '<div class="empty">Aucune activité sur la période</div>';
        return rows.slice(0, limit || 12).map(feedItem).join('');
    }

    function kvHTML(pairs) {
        return pairs.map(function (p) {
            return '<div class="kv-row"><span class="kv-key">' + esc(p[0]) + '</span><span class="kv-val' + (p[2] ? ' mono' : '') + '">' + p[1] + '</span></div>';
        }).join('');
    }

    /* ── Pages ──────────────────────────────────────────────────────────── */
    function renderOverview() {
        var rows = State.rows;
        var m = metrics(rows);
        var hourly = State.range === 'today';
        var usage = usageRows(rows);

        $('kpi-grid').innerHTML =
            kpi('Visiteurs', num(m.visitors), State.range === 'all' ? 'période complète' : (num(m.newVisitors) + ' nouveaux · ' + num(m.returning) + ' récurrents'), 'group', COLORS.image) +
            kpi('Sessions', num(m.sessions), num(m.pageviews) + ' ouvertures de page', 'sensors', COLORS.chat) +
            kpi('Images générées', num(m.images), num(countErrors(rows, 'image')) + ' erreur(s)', 'image', COLORS.image) +
            kpi('Vidéos générées', num(m.videos), 'erreurs : ' + num(countErrors(rows, 'video')), 'movie', COLORS.video) +
            kpi('Chat utilisé', num(m.chats), num(m.chatErrors) + ' erreur(s)', 'forum', COLORS.chat) +
            kpi('Erreurs', num(m.errors), m.last ? 'dernière : ' + fmtTime(m.last) : '—', 'error', COLORS.error, m.errors ? 'down' : 'up');

        $('chart-activity').innerHTML = chartHTML(activityChartPoints(rows, hourly), { barColor: COLORS.image, lineColor: COLORS.chat });
        $('chart-activity-legend').innerHTML =
            '<span class="legend-item"><span class="legend-dot" style="background:' + COLORS.image + '"></span> Événements</span>' +
            '<span class="legend-item"><span class="legend-dot" style="background:' + COLORS.chat + '"></span> Visiteurs uniques</span>';

        $('usage-bars').innerHTML = usageHTML(usage);
        $('overview-feed').innerHTML = feedHTML(rows.slice().sort(sortDesc), 10);

        $('visitor-stats').innerHTML =
            kvHTML([
                ['Visiteurs (appareils)', num(m.visitors)],
                ['Sessions', num(m.sessions)],
                ['Nouveaux visiteurs', num(m.newVisitors)],
                ['Visiteurs récurrents', num(m.returning)],
                ['Dernière activité', m.last ? fmtDateTime(m.last) : '—'],
                ['Événements totaux', num(rows.length)]
            ]) +
            '<div class="info-block" style="margin-top:1rem">Les identifiants sont anonymes et non liés à une personne : ils servent uniquement à distinguer un appareil/session.</div>';
    }

    function countErrors(rows, feature) {
        return rows.filter(function (r) {
            return isErrorRow(r) && (r.props || {}).feature === feature;
        }).length;
    }

    function sortDesc(a, b) {
        if (a.created_at === b.created_at) return 0;
        return a.created_at < b.created_at ? 1 : -1;
    }

    function renderFeaturePage(kind) {
        var rows = State.rows.filter(function (r) {
            if (kind === 'image') return r.event === 'image_generated';
            if (kind === 'video') return r.event === 'video_generated';
            if (kind === 'chat') return r.event === 'chat_used';
            if (kind === 'motion') return r.event === 'motion_generated' || (r.event === 'tab_view' && (r.props || {}).tab === 'motion');
            return false;
        });
        var errs = State.rows.filter(function (r) {
            return isErrorRow(r) && (r.props || {}).feature === kind;
        });
        var hourly = State.range === 'today';
        var total = rows.length + errs.length;

        if (kind === 'image') {
            $('kpi-images').innerHTML =
                kpi('Images générées', num(rows.length), 'modèles : ' + countBy(rows, function (r) { return (r.props || {}).model; }).length, 'image', COLORS.image) +
                kpi('Succès', num(rows.length), pct(rows.length, total) + '% de réussite', 'check_circle', COLORS.image, 'up') +
                kpi('Échecs', num(errs.length), errs.length ? 'à investiguer' : 'aucun incident', 'error', COLORS.error, errs.length ? 'down' : 'up') +
                kpi('Résolutions', num(countBy(rows, function (r) { return (r.props || {}).size; }).length), 'configurations distinctes', 'aspect_ratio', COLORS.chat);
            $('chart-images').innerHTML = chartHTML(eventPoints(rows, 'image', hourly), { barColor: COLORS.image });
            $('images-breakdown').innerHTML =
                '<div class="section-title">Par ratio</div>' + breakdownHTML(countBy(rows, function (r) { return (r.props || {}).ratio; })) +
                '<div class="section-title">Par style</div>' + breakdownHTML(countBy(rows, function (r) { return (r.props || {}).style; }), COLORS.video) +
                '<div class="section-title">Par source</div>' + breakdownHTML(countBy(rows, function (r) { return (r.props || {}).source || 'main'; }), COLORS.chat);
            $('images-table').innerHTML = tableHTML(
                [{ label: 'Modèle' }, { label: 'Résolution' }, { label: 'Ratio' }, { label: 'Style' }, { label: 'Occurrences', num: true }],
                aggregate(rows, function (r) {
                    var p = r.props || {};
                    return [p.model || '—', p.size || '—', p.ratio || '—', p.style || '—'];
                })
            );
        }

        if (kind === 'video') {
            $('kpi-videos').innerHTML =
                kpi('Vidéos générées', num(rows.length), 'segments inclus', 'movie', COLORS.video) +
                kpi('Succès', num(rows.length), pct(rows.length, total) + '% de réussite', 'check_circle', COLORS.video, 'up') +
                kpi('Échecs', num(errs.length), errs.length ? 'à investiguer' : 'aucun incident', 'error', COLORS.error, errs.length ? 'down' : 'up') +
                kpi('Modes utilisés', num(countBy(rows, function (r) { return (r.props || {}).mode; }).length), 'text/image/keyframes', 'tune', COLORS.chat);
            $('chart-videos').innerHTML = chartHTML(eventPoints(rows, 'video', hourly), { barColor: COLORS.video });
            $('videos-breakdown').innerHTML =
                '<div class="section-title">Par mode</div>' + breakdownHTML(countBy(rows, function (r) { return (r.props || {}).mode; }), COLORS.video) +
                '<div class="section-title">Par durée</div>' + breakdownHTML(countBy(rows, function (r) { var p = r.props || {}; return p.duration ? p.duration + 's' : '—'; }), COLORS.chat) +
                '<div class="section-title">Par segments</div>' + breakdownHTML(countBy(rows, function (r) { var p = r.props || {}; return p.segments ? p.segments + ' seg.' : '1'; }), COLORS.project);
            $('videos-table').innerHTML = tableHTML(
                [{ label: 'Modèle' }, { label: 'Mode' }, { label: 'Durée' }, { label: 'Segments' }, { label: 'Ratio' }, { label: 'Occurrences', num: true }],
                aggregate(rows, function (r) {
                    var p = r.props || {};
                    return [p.model || '—', p.mode || '—', p.duration ? p.duration + 's' : '—', p.segments || '1', p.ratio || '—'];
                })
            );
        }

        if (kind === 'chat') {
            var okRows = rows.filter(isSuccess);
            $('kpi-chat').innerHTML =
                kpi('Messages envoyés', num(rows.length), 'événements chat_used', 'forum', COLORS.chat) +
                kpi('Réussites', num(okRows.length), pct(okRows.length, rows.length) + '%', 'check_circle', COLORS.chat, 'up') +
                kpi('Erreurs', num(rows.length - okRows.length), 'côté API chat', 'error', COLORS.error, rows.length - okRows.length ? 'down' : 'up') +
                kpi('Sessions concernées', num(countKeys(rows, 'session_id')), 'sessions distinctes', 'sensors', COLORS.image);
            $('chart-chat').innerHTML = chartHTML(eventPoints(okRows, 'chat', hourly), { barColor: COLORS.chat });
            $('chat-summary').innerHTML = kvHTML([
                ['Messages', num(rows.length)],
                ['Succès', num(okRows.length)],
                ['Erreurs', num(rows.length - okRows.length)],
                ['Taux de réussite', pct(okRows.length, rows.length) + '%'],
                ['Visiteurs ayant utilisé le chat', num(countKeys(rows, 'visitor_id'))]
            ]);
            $('chat-feed').innerHTML = feedHTML(rows.slice().sort(sortDesc), 12);
        }

        if (kind === 'motion') {
            var opens = State.rows.filter(function (r) { return r.event === 'tab_view' && (r.props || {}).tab === 'motion'; });
            var gens = State.rows.filter(function (r) { return r.event === 'motion_generated'; });
            $('kpi-motion').innerHTML =
                kpi('Ouvertures onglet', num(opens.length), 'Motion Control consulté', 'open_in_new', COLORS.motion) +
                kpi('Générations', num(gens.length), gens.length ? '' : 'fonctionnalité à venir', 'animation', COLORS.video) +
                kpi('Visiteurs', num(countKeys(opens, 'visitor_id')), 'appareils distincts', 'group', COLORS.image) +
                kpi('Erreurs', num(State.rows.filter(function (r) { return isErrorRow(r) && (r.props || {}).feature === 'motion'; }).length), '—', 'error', COLORS.error);
            $('chart-motion').innerHTML = chartHTML(activityChartPoints(opens, hourly), { barColor: COLORS.motion });
        }
    }

    function countKeys(rows, key) {
        var m = {};
        rows.forEach(function (r) { m[r[key]] = true; });
        return Object.keys(m).length;
    }

    function aggregate(rows, keyFn) {
        var map = {};
        rows.forEach(function (r) {
            var key = keyFn(r).join('|');
            if (!map[key]) map[key] = { cells: keyFn(r), n: 0 };
            map[key].n++;
        });
        return Object.keys(map).map(function (k) { return map[k]; })
            .sort(function (a, b) { return b.n - a.n; })
            .map(function (o) { return o.cells.concat([num(o.n)]); });
    }

    function eventPoints(rows, event, hourly) {
        var buckets = bucketize(rows, hourly);
        var idx = {};
        rows.forEach(function (r) {
            var key = hourly ? hourKeyOf(r.created_at) : dayKeyOf(r.created_at);
            idx[key] = (idx[key] || 0) + 1;
        });
        return buckets.map(function (b) { return { label: b.label, bar: idx[b.key] || 0 }; });
    }

    function renderActivity() {
        var rows = State.rows.slice().sort(sortDesc);
        var f = State.activityFilter;
        if (f === 'image') rows = rows.filter(function (r) { return r.event === 'image_generated'; });
        else if (f === 'video') rows = rows.filter(function (r) { return r.event === 'video_generated'; });
        else if (f === 'chat') rows = rows.filter(function (r) { return r.event === 'chat_used'; });
        else if (f === 'error') rows = rows.filter(isErrorRow);
        else if (f === 'all') rows = rows.filter(function (r) { return r.event !== 'tab_view' && r.event !== 'page_view'; });

        $('activity-feed').innerHTML = feedHTML(rows, State.activityLimit);
        $('activity-more').style.display = rows.length > State.activityLimit ? '' : 'none';
    }

    function renderErrors() {
        var errs = State.rows.filter(isErrorRow);
        var grouped = {};
        errs.forEach(function (r) {
            var p = r.props || {};
            var feature = p.feature || (r.event === 'chat_used' ? 'chat' : (r.event === 'enhancer_used' ? 'enhancer' : 'autre'));
            var raw = String(p.detail || r.event || '').trim();
            var type = r.event === 'generation_error' ? 'GENERATION_ERROR'
                : (r.event === 'chat_used' ? 'CHAT_API_ERROR' : 'ENHANCER_API_ERROR');
            var norm = raw.replace(/\[[a-z0-9]+-[a-z0-9]+\]/g, '').replace(/\d{2,}/g, '#').slice(0, 70) || 'erreur sans détail';
            /* Le code HTTP est extrait AVANT la normalisation : sans lui, un
               503 (service indisponible) et un 502 (passerelle) se
               regrouperaient en une seule signature indistincte. */
            var pd = parseErrorDetail(raw);
            var key = feature + '|' + type + '|' + pd.status + '|' + norm;
            if (!grouped[key]) grouped[key] = { feature: feature, type: type, status: pd.status, reqId: pd.reqId, sample: raw, count: 0, last: null };
            grouped[key].count++;
            if (!grouped[key].last || r.created_at > grouped[key].last) grouped[key].last = r.created_at;
        });
        var list = Object.keys(grouped).map(function (k) { return grouped[k]; })
            .sort(function (a, b) { return b.count - a.count; });

        var byFeature = {};
        list.forEach(function (g) { byFeature[g.feature] = (byFeature[g.feature] || 0) + g.count; });
        var featList = Object.keys(byFeature).sort(function (a, b) { return byFeature[b] - byFeature[a]; });

        $('kpi-errors').innerHTML =
            kpi('Erreurs totales', num(errs.length), State.range === 'today' ? "aujourd'hui" : 'sur la période', 'error', COLORS.error) +
            kpi('Types distincts', num(list.length), 'signatures regroupées', 'bug_report', COLORS.project) +
            kpi('Fonctionnalités touchées', num(featList.length), featList.slice(0, 2).join(', ') || '—', 'interests', COLORS.chat) +
            kpi('Dernière erreur', errs.length ? fmtTime(errs[0].created_at) : '—', errs.length ? fmtDateTime(errs[0].created_at) : 'aucune', 'schedule', COLORS.motion);

        /* Le détail n'est PLUS tronqué : c'est la seule façon de savoir ce qui
           s'est réellement passé. La signature complète tient sur plusieurs
           lignes ; l'id de requête est isolé dessous pour être copiable. */
        $('errors-table').innerHTML = tableHTML(
            [{ label: 'Fonctionnalité' }, { label: 'Type' }, { label: 'HTTP' }, { label: 'Signature' }, { label: 'Occurrences', num: true }, { label: 'Dernière' }],
            list.slice(0, 50).map(function (g) {
                return [
                    '<span class="badge info">' + esc(g.feature) + '</span>',
                    '<span class="mono">' + esc(g.type) + '</span>',
                    g.status ? '<span class="badge ' + (g.status === '429' ? 'info' : (g.status === '400' ? 'warn' : 'err')) + '">' + esc(g.status) + '</span>'
                             : '<span class="mono">—</span>',
                    '<span class="mono err-sig" title="' + esc(g.sample) + '">' + esc(g.sample || '—') + '</span>' +
                        (g.reqId ? '<span class="err-req">requête&nbsp;: ' + esc(g.reqId) + '</span>' : ''),
                    num(g.count),
                    g.last ? fmtDateTime(g.last) : '—'
                ];
            })
        ) + (list.length ? '<p class="err-note">L\'identifiant « requête » correspond à la ligne <code>amont-status</code> des ' +
            'journaux de la fonction <code>lsv-gateway</code> (Supabase → Functions → lsv-gateway → Logs). ' +
            'C\'est là que figurent le vrai statut amont et un extrait de sa réponse — détails jamais renvoyés au navigateur.</p>' : '');

        $('chart-errors').innerHTML = chartHTML(State.rows.filter(isErrorRow).length
            ? bucketize(State.rows.filter(isErrorRow), State.range === 'today').map(function (b) { return { label: b.label, bar: b.total }; })
            : [], { barColor: COLORS.error });
    }

    /* ── Clé du fournisseur (passerelle) ──────────────────────────────────
       Écrite par l'admin ici, lue par la passerelle côté serveur (RLS :
       lecture/écriture réservées à la liste blanche, aucun droit pour anon). */
    function renderKeyCard() {
        var el = $('settings-key-status');
        if (!el) return;
        if (!State.client || !State.isAdmin) {
            el.innerHTML = kvHTML([['Statut', '<span class="badge err">réservé à l\'administrateur</span>']]);
            return;
        }
        el.innerHTML = kvHTML([['Statut', '<span class="badge">lecture…</span>']]);
        State.client.from('app_settings')
            .select('value, updated_at')
            .eq('key', 'provider_api_key')
            .then(function (res) {
                if (res && res.error) {
                    el.innerHTML = kvHTML([
                        ['Statut', '<span class="badge err">base non prête</span>'],
                        ['Détail', esc(friendlyAuthError(res.error.message)), true]
                    ]);
                    return;
                }
                var row = res && res.data && res.data[0];
                if (!row || !row.value) {
                    el.innerHTML = kvHTML([
                        ['Statut', '<span class="badge err">aucune clé enregistrée</span>'],
                        ['Source utilisée', 'secret serveur de la fonction (si présent)']
                    ]);
                    return;
                }
                el.innerHTML = kvHTML([
                    ['Statut', '<span class="badge ok">configurée</span>'],
                    ['Clé', '••••••••' + esc(String(row.value).slice(-4)), true],
                    ['Modifiée', row.updated_at ? fmtDateTime(row.updated_at) : '—']
                ]);
            })
            .catch(function (e) {
                el.innerHTML = kvHTML([
                    ['Statut', '<span class="badge err">lecture impossible</span>'],
                    ['Détail', esc((e && e.message) || 'réseau'), true]
                ]);
            });
    }

    function initKeyCard() {
        var save = $('provider-key-save');
        var clear = $('provider-key-clear');
        if (!save || !clear) return;
        save.addEventListener('click', function () {
            var input = $('provider-key-input');
            var v = (input.value || '').trim();
            if (v.length < 8) { toast('Clé trop courte : 8 caractères minimum.', 'error'); input.focus(); return; }
            if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return; }
            save.disabled = true;
            State.client.from('app_settings')
                .upsert({ key: 'provider_api_key', value: v, updated_at: new Date().toISOString() }, { onConflict: 'key' })
                .then(function (res) {
                    save.disabled = false;
                    if (res && res.error) { toast('Enregistrement impossible : ' + friendlyAuthError(res.error.message), 'error'); return; }
                    input.value = '';
                    toast('Clé enregistrée — prise en compte sous une minute.', 'success');
                    /* On journalise l'action SANS la valeur de la clé. */
                    logAdmin('cle_fournisseur_modifiee', 'provider_api_key', { longueur: v.length });
                    renderKeyCard();
                })
                .catch(function (e) {
                    save.disabled = false;
                    toast('Enregistrement impossible : ' + ((e && e.message) || 'réseau'), 'error');
                });
        });
        clear.addEventListener('click', function () {
            if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return; }
            State.client.from('app_settings')
                .delete()
                .eq('key', 'provider_api_key')
                .then(function (res) {
                    if (res && res.error) { toast('Retrait impossible : ' + friendlyAuthError(res.error.message), 'error'); return; }
                    toast('Clé retirée : la passerelle utilise le secret serveur.', 'success');
                    logAdmin('cle_fournisseur_retiree', 'provider_api_key', {});
                    renderKeyCard();
                })
                .catch(function (e) {
                    toast('Retrait impossible : ' + ((e && e.message) || 'réseau'), 'error');
                });
        });
    }

    /* ── Clés du fournisseur PAR OUTIL ─────────────────────────────────────
       Trois clés dédiées : images / vidéos / chat. Chaque outil a alors son
       propre budget et son propre rate limit chez le fournisseur, et la panne
       d'une clé n'arrête qu'un seul outil. Champ vide = utiliser la clé
       partagée (provider_api_key), elle-même remplacée par le secret serveur. */
    var TOOL_KEYS = [
        { key: 'provider_api_key_image', id: 'tool-key-image', label: 'Images' },
        { key: 'provider_api_key_video', id: 'tool-key-video', label: 'Vidéos' },
        { key: 'provider_api_key_chat', id: 'tool-key-chat', label: 'Chat IA' }
    ];

    function renderToolKeys() {
        var el = $('tool-keys-status');
        if (!el) return;
        if (!State.client || !State.isAdmin) {
            el.innerHTML = kvHTML([['Statut', '<span class="badge err">réservé à l\'administrateur</span>']]);
            return;
        }
        el.innerHTML = kvHTML([['Statut', '<span class="badge">lecture…</span>']]);
        Promise.all(TOOL_KEYS.map(function (t) {
            return State.client.from('app_settings').select('value').eq('key', t.key);
        })).then(function (results) {
            var lines = [];
            var count = 0;
            TOOL_KEYS.forEach(function (t, i) {
                var res = results[i];
                if (res && res.error) {
                    lines.push([t.label, '<span class="badge err">base non prête</span>']);
                    return;
                }
                var row = res && res.data && res.data[0];
                if (row && row.value) {
                    count++;
                    lines.push([t.label, '<span class="badge ok">configurée</span> · ••••••••' + esc(String(row.value).slice(-4)), true]);
                } else {
                    lines.push([t.label, '<span class="badge">vide</span> · clé partagée utilisée']);
                }
            });
            lines.unshift(['Clés dédiées actives', '<span class="badge ' + (count ? 'ok' : 'err') + '">' + count + ' / 3</span>']);
            el.innerHTML = kvHTML(lines);
            var cnt = $('tool-keys-count');
            if (cnt) cnt.textContent = count + ' / 3 actives';
        }).catch(function (e) {
            el.innerHTML = kvHTML([
                ['Statut', '<span class="badge err">lecture impossible</span>'],
                ['Détail', esc((e && e.message) || 'réseau'), true]
            ]);
        });
    }

    function initToolKeys() {
        var save = $('tool-keys-save');
        var clear = $('tool-keys-clear');
        if (!save || !clear) return;
        save.addEventListener('click', function () {
            if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return; }
            var now = new Date().toISOString();
            var rows = [];
            var bad = null;
            TOOL_KEYS.forEach(function (t) {
                var input = $(t.id);
                var v = (input && input.value || '').trim();
                if (!v) return;
                if (v.length < 8) { bad = t.label; return; }
                rows.push({ key: t.key, value: v, updated_at: now });
            });
            if (bad) { toast('Clé « ' + bad + ' » trop courte : 8 caractères minimum.', 'error'); return; }
            if (!rows.length) { toast('Aucune clé saisie : laisse vide pour utiliser la clé partagée.', 'error'); return; }
            save.disabled = true;
            State.client.from('app_settings')
                .upsert(rows, { onConflict: 'key' })
                .then(function (res) {
                    save.disabled = false;
                    if (res && res.error) { toast('Enregistrement impossible : ' + friendlyAuthError(res.error.message), 'error'); return; }
                    TOOL_KEYS.forEach(function (t) { var i = $(t.id); if (i) i.value = ''; });
                    toast(rows.length + ' clé(s) enregistrée(s) — prise en compte sous ~30 s.', 'success');
                    /* Journalise l'action SANS les valeurs des clés. */
                    logAdmin('cles_outils_modifiees', 'app_settings', {
                        cles: rows.map(function (r) { return r.key; }), longueurs: rows.map(function (r) { return r.value.length; })
                    });
                    renderToolKeys();
                })
                .catch(function (e) {
                    save.disabled = false;
                    toast('Enregistrement impossible : ' + ((e && e.message) || 'réseau'), 'error');
                });
        });
        clear.addEventListener('click', function () {
            if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return; }
            save.disabled = true;
            Promise.all(TOOL_KEYS.map(function (t) {
                return State.client.from('app_settings').delete().eq('key', t.key);
            })).then(function (results) {
                save.disabled = false;
                var err = results.filter(function (r) { return r && r.error; })[0];
                if (err) { toast('Retrait impossible : ' + friendlyAuthError(err.error.message), 'error'); return; }
                toast('Clés d\'outils retirées : la passerelle utilise la clé partagée.', 'success');
                logAdmin('cles_outils_retirees', 'app_settings', {});
                renderToolKeys();
            }).catch(function (e) {
                save.disabled = false;
                toast('Retrait impossible : ' + ((e && e.message) || 'réseau'), 'error');
            });
        });
    }

    /* ── Pool de clés interchangeables (provider_api_key_pool) ─────────────
       Au moins 4 clés du fournisseur Agnes, format JSON dans app_settings :
       [{"key":"sk-…","label":"Clé 1","active":true}, …].
       La passerelle tourne entre les clés actives : 429 → bascule 60 s,
       401/403 → pause 15 min (rotation côté serveur, jamais côté client).
       Jamais la valeur complète : ni affichée, ni journalisée — seuls le
       nombre, le libellé et les 4 derniers caractères. Nécessite
       supabase/upgrade-key-pool.sql (contrainte app_settings_key_check). */
    var POOL_SETTING_KEY = 'provider_api_key_pool';
    var POOL_MIN = 4;

    function parsePoolEntries(raw) {
        try {
            var data = JSON.parse(String(raw || ''));
            if (!Array.isArray(data)) return [];
            return data.filter(function (e) { return e && typeof e === 'object' && String(e.key || '').trim(); });
        } catch (e) { return []; }
    }

    function renderPoolKeys() {
        var el = $('pool-keys-status');
        var list = $('pool-keys-list');
        var cnt = $('pool-keys-count');
        if (!el || !list) return;
        if (!State.client || !State.isAdmin) {
            el.innerHTML = kvHTML([['Statut', '<span class="badge err">réservé à l\'administrateur</span>']]);
            if (cnt) cnt.textContent = '—';
            list.innerHTML = '';
            return;
        }
        el.innerHTML = kvHTML([['Statut', '<span class="badge">lecture…</span>']]);
        State.client.from('app_settings')
            .select('value, updated_at')
            .eq('key', POOL_SETTING_KEY)
            .then(function (res) {
                if (res && res.error) {
                    if (cnt) cnt.textContent = '—';
                    el.innerHTML = kvHTML([
                        ['Statut', '<span class="badge err">base non prête</span>'],
                        ['Cause', esc(friendlyAuthError(res.error.message)), true],
                        ['Action', 'exécuter supabase/upgrade-key-pool.sql']
                    ]);
                    list.innerHTML = '';
                    return;
                }
                var row = res && res.data && res.data[0];
                var entries = row ? parsePoolEntries(row.value) : [];
                State.pool = entries;
                var enough = entries.length >= POOL_MIN;
                if (cnt) {
                    cnt.textContent = entries.length + ' clé' + (entries.length > 1 ? 's' : '');
                    cnt.className = 'badge ' + (enough ? 'ok' : (entries.length ? '' : 'err'));
                }
                el.innerHTML = kvHTML([
                    ['Clés enregistrées', '<span class="badge ' + (enough ? 'ok' : (entries.length ? '' : 'err')) + '">' +
                        entries.length + (enough ? '' : ' / ' + POOL_MIN + ' minimum') + '</span>'],
                    ['Rotation passerelle', entries.length ? 'active (429 → 60 s, 401/403 → 15 min)' : 'inerte (repli clé partagée → secret serveur)'],
                    ['Modifié', row && row.updated_at ? fmtDateTime(row.updated_at) : '-']
                ]);
                renderPoolList(entries);
            })
            .catch(function (e) {
                if (cnt) cnt.textContent = '—';
                el.innerHTML = kvHTML([
                    ['Statut', '<span class="badge err">lecture impossible</span>'],
                    ['Détail', esc((e && e.message) || 'réseau'), true]
                ]);
            });
    }

    function renderPoolList(entries) {
        var list = $('pool-keys-list');
        if (!list) return;
        if (!entries.length) {
            list.innerHTML = '<div class="pool-empty">Aucune clé : ajoute au moins ' + POOL_MIN +
                ' clés pour activer la rotation côté serveur.</div>';
            return;
        }
        list.innerHTML = entries.map(function (e, i) {
            var k = String(e.key || '');
            var mask = '••••••••' + esc(k.slice(-4));
            var label = e.label ? esc(String(e.label)) : 'Clé ' + (i + 1);
            var off = e.active === false;
            return '<div class="pool-row' + (off ? ' is-off' : '') + '">' +
                '<span class="pool-mask">' + mask + '</span>' +
                '<span class="pool-label">' + label + '</span>' +
                (off ? '<span class="badge">inactif</span>' : '<span class="badge ok">active</span>') +
                '<button type="button" class="btn btn-ghost btn-sm" data-pool-del="' + i + '">' +
                '<span class="ms">delete</span> Retirer</button></div>';
        }).join('');
    }

    function savePool(entries, action, detail) {
        if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return Promise.resolve(false); }
        var value = JSON.stringify(entries);
        var req = entries.length
            ? State.client.from('app_settings')
                .upsert({ key: POOL_SETTING_KEY, value: value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
            : State.client.from('app_settings').delete().eq('key', POOL_SETTING_KEY);
        return Promise.resolve(req).then(function (res) {
            if (res && res.error) {
                toast('Enregistrement impossible : ' + friendlyAuthError(res.error.message) +
                    ' — exécute d\'abord supabase/upgrade-key-pool.sql.', 'error');
                return false;
            }
            /* Journalise l'action SANS les valeurs des clés. */
            logAdmin(action, POOL_SETTING_KEY, detail || { total: entries.length });
            renderPoolKeys();
            return true;
        }).catch(function (e) {
            toast('Enregistrement impossible : ' + ((e && e.message) || 'réseau'), 'error');
            return false;
        });
    }

    function initPoolKeys() {
        var add = $('pool-key-add');
        var clear = $('pool-key-clear');
        var list = $('pool-keys-list');
        if (!add || !clear) return;
        add.addEventListener('click', function () {
            var input = $('pool-key-input');
            var labelEl = $('pool-key-label');
            var v = (input.value || '').trim();
            if (v.length < 8) { toast('Clé trop courte : 8 caractères minimum.', 'error'); input.focus(); return; }
            var entries = State.pool || [];
            var dup = entries.some(function (e) { return String(e.key) === v; });
            if (dup) { toast('Cette clé est déjà dans le pool.', 'error'); input.focus(); return; }
            var label = ((labelEl && labelEl.value) || '').trim() || ('Clé ' + (entries.length + 1));
            entries = entries.concat([{ key: v, label: label, active: true }]);
            add.disabled = true;
            savePool(entries, 'cle_pool_ajoutee', { total: entries.length, longueur: v.length }).then(function (ok) {
                add.disabled = false;
                if (ok) {
                    input.value = '';
                    if (labelEl) labelEl.value = '';
                    var msg = 'Clé ajoutée au pool (' + entries.length + ').';
                    if (entries.length < POOL_MIN) msg += ' Il en manque encore ' + (POOL_MIN - entries.length) + '.';
                    toast(msg, 'success');
                }
            });
        });
        clear.addEventListener('click', function () {
            if (!(State.pool || []).length) { toast('Le pool est déjà vide.', 'error'); return; }
            clear.disabled = true;
            savePool([], 'cle_pool_ved', {}).then(function (ok) {
                clear.disabled = false;
                if (ok) toast('Pool vidé : la passerelle replie sur la clé partagée.', 'success');
            });
        });
        if (list) {
            list.addEventListener('click', function (e) {
                var btn = e.target && e.target.closest ? e.target.closest('[data-pool-del]') : null;
                if (!btn) return;
                var idx = Number(btn.getAttribute('data-pool-del'));
                var entries = (State.pool || []).slice();
                if (!(idx >= 0 && idx < entries.length)) return;
                var mask = '••••' + String(entries[idx].key).slice(-4);
                entries.splice(idx, 1);
                savePool(entries, 'cle_pool_retiree', { total: entries.length, retiree: mask }).then(function (ok) {
                    if (ok) toast('Clé retirée du pool (' + entries.length + ').', 'success');
                });
            });
        }
    }

    /* ── Clé Mistral (chat IA) ───────────────────────────────────────────────
       Fournisseur DISTINCT d'Agnes : la passerelle n'appelle api.mistral.ai
       que lorsque le modèle demandé commence par « mistral- », et elle y
       injecte CETTE clé-là. Aucun repli sur la clé partagée ni sur la clé
       d'outil : l'une ou l'autre donnerait un 401 chez Mistral, impossible
       à distinguer d'une panne. Nécessite supabase/upgrade-mistral.sql,
       sinon la contrainte app_settings_key_check refuse l'écriture. */
    function renderMistralKey() {
        var el = $('mistral-key-status');
        var cnt = $('mistral-key-count');
        if (!el) return;
        if (!State.client || !State.isAdmin) {
            el.innerHTML = kvHTML([['Statut', '<span class="badge err">réservé à l\'administrateur</span>']]);
            if (cnt) cnt.textContent = '—';
            return;
        }
        el.innerHTML = kvHTML([['Statut', '<span class="badge">lecture.</span>']]);
        State.client.from('app_settings')
            .select('value, updated_at')
            .eq('key', 'provider_api_key_mistral')
            .then(function (res) {
                if (res && res.error) {
                    if (cnt) cnt.textContent = '—';
                    el.innerHTML = kvHTML([
                        ['Statut', '<span class="badge err">base non prête</span>'],
                        ['Cause', esc(friendlyAuthError(res.error.message)), true],
                        ['Action', 'exécuter supabase/upgrade-mistral.sql']
                    ]);
                    return;
                }
                var row = res && res.data && res.data[0];
                if (!row || !row.value) {
                    if (cnt) cnt.textContent = 'vide';
                    el.innerHTML = kvHTML([
                        ['Statut', '<span class="badge">non configurée</span>'],
                        ['Effet', 'requêtes Mistral refusées (503) — le chat reste sur le standard'],
                        ['Source utilisée', 'secret serveur MISTRAL_API_KEY (si présent)']
                    ]);
                    return;
                }
                if (cnt) cnt.textContent = 'configurée';
                el.innerHTML = kvHTML([
                    ['Statut', '<span class="badge ok">configurée</span>'],
                    ['Clé', '••••••••' + esc(String(row.value).slice(-4)), true],
                    ['Modifiée', row.updated_at ? fmtDateTime(row.updated_at) : '-']
                ]);
            })
            .catch(function (e) {
                if (cnt) cnt.textContent = '—';
                el.innerHTML = kvHTML([
                    ['Statut', '<span class="badge err">lecture impossible</span>'],
                    ['Détail', esc((e && e.message) || 'réseau'), true]
                ]);
            });
    }

    function initMistralKey() {
        var save = $('mistral-key-save');
        var clear = $('mistral-key-clear');
        if (!save || !clear) return;
        save.addEventListener('click', function () {
            var input = $('mistral-key-input');
            var v = (input.value || '').trim();
            if (v.length < 8) { toast('Clé trop courte : 8 caractères minimum.', 'error'); input.focus(); return; }
            if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return; }
            save.disabled = true;
            State.client.from('app_settings')
                .upsert({ key: 'provider_api_key_mistral', value: v, updated_at: new Date().toISOString() }, { onConflict: 'key' })
                .then(function (res) {
                    save.disabled = false;
                    if (res && res.error) {
                        toast('Enregistrement impossible : ' + friendlyAuthError(res.error.message) +
                            ' — exécute d\'abord supabase/upgrade-mistral.sql.', 'error');
                        return;
                    }
                    input.value = '';
                    toast('Clé Mistral enregistrée - prise en compte sous ~30 s.', 'success');
                    /* Journalise l'action SANS la valeur de la clé. */
                    logAdmin('cle_mistral_modifiee', 'provider_api_key_mistral', { longueur: v.length });
                    renderMistralKey();
                })
                .catch(function (e) {
                    save.disabled = false;
                    toast('Enregistrement impossible : ' + ((e && e.message) || 'réseau'), 'error');
                });
        });
        clear.addEventListener('click', function () {
            if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return; }
            State.client.from('app_settings')
                .delete()
                .eq('key', 'provider_api_key_mistral')
                .then(function (res) {
                    if (res && res.error) { toast('Retrait impossible : ' + friendlyAuthError(res.error.message), 'error'); return; }
                    toast('Clé Mistral retirée : les requêtes vers Mistral seront refusées (503).', 'success');
                    logAdmin('cle_mistral_retiree', 'provider_api_key_mistral', {});
                    renderMistralKey();
                })
                .catch(function (e) {
                    toast('Retrait impossible : ' + ((e && e.message) || 'réseau'), 'error');
                });
        });
    }

    function renderSettings() {
        var c = window.LSV_CONFIG || {};
        var url = String(c.SUPABASE_URL || '');
        var meta = (State.user && State.user.user_metadata) || {};
        var fullName = meta.full_name || meta.name || '';
        $('settings-connection').innerHTML = kvHTML([
            ['Supabase configuré', isConfigured() ? '<span class="badge ok">oui</span>' : '<span class="badge err">non</span>'],
            ['URL', esc(url.replace(/^https?:\/\//, '')) || '—', true],
            ['Clé publique (anon)', isConfigured() ? esc(String(c.SUPABASE_ANON_KEY).slice(0, 10)) + '…' + esc(String(c.SUPABASE_ANON_KEY).slice(-4)) : '—', true],
            ['Bibliothèque Supabase', window.supabase ? '<span class="badge ok">chargée</span>' : '<span class="badge err">absente</span>'],
            ['Table', 'analytics_events', true]
        ]);
        $('settings-session').innerHTML = kvHTML([
            ['Compte', esc(fullName ? fullName + ' · ' + ((State.user && State.user.email) || '') : ((State.user && State.user.email) || '—'))],
            ['Liste blanche', State.isAdmin ? '<span class="badge ok">autorisé</span>' : '<span class="badge err">non</span>'],
            ['Identifiant', esc((State.user && State.user.id) || '—'), true],
            ['Session expire', State.session && State.session.expires_at
                ? fmtDateTime(new Date(State.session.expires_at * 1000).toISOString())
                : '—'],
            ['Événements chargés', num(State.rows.length)],
            ['Dernière synchro', State.syncedAt ? State.syncedAt.toLocaleTimeString('fr-FR') : '—']
        ]);
        renderKeyCard();
        renderPoolKeys();
        renderToolKeys();
        renderMistralKey();
    }

    /* ── Comptes (page Utilisateurs) ────────────────────────────────────────
       Source : table public.profiles (remplie par trigger Supabase à chaque
       inscription/connexion). Lecture réservée à la liste blanche via RLS :
       hors liste, la requête est refusée et la page reste vide. */
    function loadUsers(showToast) {
        if (!State.client || typeof State.client.from !== 'function') return Promise.resolve();
        var q;
        try {
            q = State.client.from('profiles')
                .select('id,email,full_name,created_at,last_sign_in_at')
                .order('created_at', { ascending: false })
                .limit(500);
        } catch (e) {
            State.users = [];
            renderUsers();
            return Promise.resolve();
        }
        return Promise.resolve(q).then(function (res) {
            var data = (res && res.data) || [];
            State.users = data;
            renderUsers();
            if (showToast) {
                if (res && res.error) toast('Lecture refusée : ' + res.error.message, 'error');
                else toast(num(data.length) + ' compte(s) chargé(s)', 'success');
            }
        }).catch(function () {
            State.users = [];
            renderUsers();
            if (showToast) toast('Comptes illisibles pour le moment.', 'error');
        });
    }

    function renderUsers() {
        if (!$('kpi-users')) return;
        var rows = State.users || [];
        var withName = rows.filter(function (r) { return !!r.full_name; }).length;
        var seen = rows.filter(function (r) { return !!r.last_sign_in_at; }).length;
        var week = Date.now() - 7 * 86400000;
        var fresh = rows.filter(function (r) { return r.created_at && new Date(r.created_at).getTime() >= week; }).length;
        $('kpi-users').innerHTML =
            kpi('Comptes', num(rows.length), rows.length ? 'inscrits sur LSV.ai' : 'aucun compte pour l instant', 'group', COLORS.chat) +
            kpi('Avec nom complet', num(withName), pct(withName, rows.length) + '% des comptes', 'badge', COLORS.image) +
            kpi('Déjà connectés', num(seen), 'dernière connexion enregistrée', 'login', COLORS.video) +
            kpi('Cette semaine', num(fresh), 'nouveaux comptes sur 7 jours', 'person_add', COLORS.project);
        $('users-table').innerHTML = tableHTML(
            [{ label: 'Nom complet' }, { label: 'E-mail' }, { label: 'Inscription' }, { label: 'Dernière connexion' }],
            rows.map(function (r) {
                return [
                    esc(r.full_name || '—'),
                    esc(r.email || '—'),
                    r.created_at ? esc(fmtDateTime(r.created_at)) : '—',
                    r.last_sign_in_at ? esc(fmtDateTime(r.last_sign_in_at)) : '—'
                ];
            })
        );
    }

    /* ── Actions par utilisateur ─────────────────────────────────────────────
       Source : analytics_events, filtrées sur user_id NOT NULL — seuls les
       événements produits par un compte connecté apparaissent. Agrégation
       côté client (les volumes restent faibles : MAX_ROWS lignes max).
       Les noms viennent de profiles (lecture admin). */
    var ACTION_EVENTS = {
        image_generated: 'images',
        video_generated: 'videos',
        chat_used: 'chats',
        project_created: 'projects',
        enhancer_used: 'enhancers',
        batch_completed: 'batches'
    };

    function loadActions(showToast) {
        if (!State.client || !State.user || State.loadingActions) return Promise.resolve();
        State.loadingActions = true;
        var start = rangeStart(State.range);
        var q = State.client.from('analytics_events')
            .select('user_id, event, created_at')
            .not('user_id', 'is', null)
            .order('created_at', { ascending: false })
            .limit(MAX_ROWS);
        if (start) q = q.gte('created_at', start.toISOString());

        return Promise.resolve(q).then(function (res) {
            State.loadingActions = false;
            if (res && res.error) {
                State.actions = [];
                renderActions();
                if (showToast) toast('Actions illisibles : ' + friendlyAuthError(res.error.message), 'error');
                return;
            }
            var events = (res && res.data) || [];
            return loadProfiles().then(function (byId) {
                var agg = {};
                events.forEach(function (e) {
                    if (!e.user_id) return;
                    var a = agg[e.user_id] || (agg[e.user_id] = {
                        user_id: e.user_id, images: 0, videos: 0, chats: 0,
                        projects: 0, enhancers: 0, batches: 0, errors: 0, last: null
                    });
                    var key = ACTION_EVENTS[e.event];
                    if (key) a[key]++;
                    else if (e.event === 'generation_error') a.errors++;
                    if (!a.last || e.created_at > a.last) a.last = e.created_at;
                });
                State.actions = Object.keys(agg).map(function (id) {
                    var a = agg[id];
                    var p = byId[id] || {};
                    a.full_name = p.full_name || '';
                    a.email = p.email || '';
                    a.total = a.images + a.videos + a.chats + a.projects + a.enhancers + a.batches;
                    return a;
                }).sort(function (x, y) { return y.total - x.total || (y.last || '').localeCompare(x.last || ''); });
                renderActions();
                if (showToast) toast(num(State.actions.length) + ' compte(s) actif(s)', 'success');
            });
        }).catch(function (e) {
            State.loadingActions = false;
            State.actions = [];
            renderActions();
            if (showToast) toast('Erreur réseau : ' + ((e && e.message) || ''), 'error');
        });
    }

    /* noms + e-mails des comptes (une seule lecture, mise en cache par page) */
    var profilesCache = null;
    function loadProfiles() {
        if (profilesCache) return Promise.resolve(profilesCache);
        try {
            return Promise.resolve(
                State.client.from('profiles').select('id,email,full_name').limit(1000)
            ).then(function (res) {
                var byId = {};
                ((res && res.data) || []).forEach(function (p) { byId[p.id] = p; });
                profilesCache = byId;
                return byId;
            }).catch(function () { return {}; });
        } catch (e) { return Promise.resolve({}); }
    }

    function renderActions() {
        if (!$('kpi-actions')) return;
        var rows = State.actions || [];
        var images = 0, videos = 0, chats = 0, projects = 0;
        rows.forEach(function (a) { images += a.images; videos += a.videos; chats += a.chats; projects += a.projects; });
        $('kpi-actions').innerHTML =
            kpi('Comptes actifs', num(rows.length), rows.length ? 'avec au moins une action' : 'aucune action sur la période', 'insights', COLORS.chat) +
            kpi('Images', num(images), 'générées par des comptes', 'image', COLORS.image) +
            kpi('Vidéos', num(videos), 'générées par des comptes', 'movie', COLORS.video) +
            kpi('Projets', num(projects), 'créés par des comptes', 'folder', COLORS.project);
        $('actions-table').innerHTML = tableHTML(
            [{ label: 'Nom complet' }, { label: 'E-mail' }, { label: 'Images' }, { label: 'Vidéos' },
             { label: 'Chat' }, { label: 'Projets' }, { label: 'Autres' }, { label: 'Erreurs' }, { label: 'Dernière action' }],
            rows.map(function (a) {
                return [
                    esc(a.full_name || '—'),
                    esc(a.email || '—'),
                    num(a.images),
                    num(a.videos),
                    num(a.chats),
                    num(a.projects),
                    num((a.enhancers || 0) + (a.batches || 0)),
                    a.errors ? '<span class="badge err">' + num(a.errors) + '</span>' : '0',
                    a.last ? esc(fmtDateTime(a.last)) : '—'
                ];
            })
        );
    }

    /* ── Journal d'audit ───────────────────────────────────────────────────
       Table admin_logs, écrite par les actions sensibles du back-office et
       lue ici. L'auteur est forcé côté serveur (trigger) : impossible de se
       faire passer pour un autre administrateur. */
    function logAdmin(action, target, detail) {
        if (!State.client || !State.isAdmin) return Promise.resolve();
        try {
            return Promise.resolve(
                State.client.from('admin_logs').insert({
                    action: String(action).slice(0, 60),
                    target: target ? String(target).slice(0, 160) : null,
                    detail: detail || {}
                })
            ).catch(function () {});
        } catch (e) { return Promise.resolve(); }
    }

    function loadLogs(showToast) {
        if (!State.client || !State.user || State.loadingLogs) return Promise.resolve();
        State.loadingLogs = true;
        var start = rangeStart(State.range);
        var q = State.client.from('admin_logs')
            .select('created_at, actor_email, action, target, detail')
            .order('created_at', { ascending: false })
            .limit(1000);
        if (start) q = q.gte('created_at', start.toISOString());

        return Promise.resolve(q).then(function (res) {
            State.loadingLogs = false;
            if (res && res.error) {
                State.logs = [];
                renderLogs();
                if (showToast) toast('Journal illisible : ' + friendlyAuthError(res.error.message), 'error');
                return;
            }
            State.logs = (res && res.data) || [];
            renderLogs();
            if (showToast) toast(num(State.logs.length) + ' entrée(s)', 'success');
        }).catch(function (e) {
            State.loadingLogs = false;
            State.logs = [];
            renderLogs();
            if (showToast) toast('Erreur réseau : ' + ((e && e.message) || ''), 'error');
        });
    }

    function renderLogs() {
        if (!$('kpi-logs')) return;
        var rows = State.logs || [];
        var actors = {};
        rows.forEach(function (r) { if (r.actor_email) actors[r.actor_email] = true; });
        var today = dayStart(new Date()).getTime();
        var todayCount = rows.filter(function (r) { return r.created_at && new Date(r.created_at).getTime() >= today; }).length;
        $('kpi-logs').innerHTML =
            kpi('Entrées', num(rows.length), 'sur la période choisie', 'history', COLORS.chat) +
            kpi('Aujourd\'hui', num(todayCount), 'actions enregistrées', 'today', COLORS.image) +
            kpi('Administrateurs', num(Object.keys(actors).length), 'actifs sur la période', 'admin_panel_settings', COLORS.video) +
            kpi('Écriture seule', 'ON', 'le journal n\'est jamais modifiable', 'lock', COLORS.project);
        $('logs-table').innerHTML = tableHTML(
            [{ label: 'Quand' }, { label: 'Administrateur' }, { label: 'Action' }, { label: 'Cible' }, { label: 'Détail' }],
            rows.map(function (r) {
                var d = r.detail || {};
                var detailTxt = Object.keys(d).map(function (k) { return k + '=' + d[k]; }).join(', ');
                return [
                    r.created_at ? esc(fmtDateTime(r.created_at)) : '—',
                    esc(r.actor_email || '—'),
                    '<span class="badge">' + esc(r.action || '—') + '</span>',
                    esc(r.target || '—'),
                    detailTxt ? esc(detailTxt.slice(0, 120)) : '—'
                ];
            })
        );
    }

    /* ── Limites et quotas ──────────────────────────────────────────────────
       Tout est stocké dans app_settings et lu par la passerelle (Edge
       Function lsv-gateway) qui vérifie le jeton du compte et appelle les
       fonctions SQL atomiques consume_quota / refund_quota / get_quota.
       Une valeur à 0 signifie « illimité ». Les images sont pondérées par
       résolution : 1K = 1 unité, 2K = 2, 3K = 3. */
    var QUOTA_GROUPS = {
        user: ['quota_image_daily', 'quota_video_daily', 'quota_chat_daily', 'quota_motion_daily'],
        admin: ['quota_admin_image_daily', 'quota_admin_video_daily', 'quota_admin_chat_daily'],
        global: ['quota_global_daily']
    };
    var ALL_QUOTA_KEYS = QUOTA_GROUPS.user.concat(QUOTA_GROUPS.admin, QUOTA_GROUPS.global,
        ['quota_enabled', 'quota_suspended']);

    function utcDay() { return new Date().toISOString().slice(0, 10); }

    function loadLimits(showToast) {
        if (!State.client || !State.user || State.loadingLimits) return Promise.resolve();
        State.loadingLimits = true;
        return Promise.resolve(
            State.client.from('app_settings').select('key,value').limit(100)
        ).then(function (res) {
            State.loadingLimits = false;
            if (res && res.error) {
                State.limits = {};
                renderLimits();
                if (showToast) toast('Réglages illisibles : ' + friendlyAuthError(res.error.message), 'error');
                return;
            }
            var map = {};
            ((res && res.data) || []).forEach(function (r) {
                if (ALL_QUOTA_KEYS.indexOf(r.key) !== -1) map[r.key] = String(r.value == null ? '' : r.value);
            });
            State.limits = map;
            renderLimits();
            return loadUsage(showToast);
        }).catch(function (e) {
            State.loadingLimits = false;
            State.limits = {};
            renderLimits();
            if (showToast) toast('Erreur réseau : ' + ((e && e.message) || ''), 'error');
        });
    }

    function renderLimits() {
        if (!$('limits-enabled-badge')) return;
        var m = State.limits || {};
        var enabled = m.quota_enabled === undefined ? true : m.quota_enabled === '1';
        var suspended = m.quota_suspended === '1';
        var badge = $('limits-enabled-badge');
        badge.textContent = enabled ? 'quotas actifs' : 'quotas désactivés';
        badge.className = 'badge ' + (enabled ? 'ok' : 'err');

        var fill = function (id, key) {
            var el = $(id);
            if (!el) return;
            el.value = m[key] === undefined ? '' : m[key];
        };
        fill('quota-image-daily', 'quota_image_daily');
        fill('quota-video-daily', 'quota_video_daily');
        fill('quota-chat-daily', 'quota_chat_daily');
        fill('quota-motion-daily', 'quota_motion_daily');
        fill('quota-admin-image-daily', 'quota_admin_image_daily');
        fill('quota-admin-video-daily', 'quota_admin_video_daily');
        fill('quota-admin-chat-daily', 'quota_admin_chat_daily');
        fill('quota-global-daily', 'quota_global_daily');

        $('limits-suspend-status').innerHTML = kvHTML([
            ['Générations', suspended ? '<span class="badge err">suspendues</span>' : '<span class="badge ok">actives</span>'],
            ['Quotas journaliers', enabled ? '<span class="badge ok">appliqués</span>' : '<span class="badge err">désactivés</span>'],
            ['Limite globale', m.quota_global_daily ? esc(m.quota_global_daily) + ' unités/jour' : 'illimitée'],
            ['Images', (m.quota_image_daily || '0') + ' unités/jour (1K = 1, 2K = 2, 3K = 3)']
        ]);
        renderUsage();
    }

    function readQuotaInput(id) {
        var el = $(id);
        if (!el) return '';
        var raw = String(el.value == null ? '' : el.value).trim();
        if (raw === '') return '';
        var n = parseInt(raw, 10);
        if (!Number.isFinite(n) || n < 0) return '';
        return String(n);
    }

    function saveQuotaKeys(keys, label, logAction) {
        if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return Promise.resolve(); }
        /* Les ids HTML suivent le motif quota-<nom sans préfixe> :
           quota_image_daily → quota-image-daily, quota_admin_image_daily →
           quota-admin-image-daily. Une valeur vide = « quota standard ». */
        var rows = keys.map(function (k) {
            var id = 'quota-' + k.replace(/^quota_/, '').replace(/_/g, '-');
            return { key: k, value: readQuotaInput(id), updated_at: new Date().toISOString() };
        });
        return Promise.resolve(
            State.client.from('app_settings').upsert(rows, { onConflict: 'key' })
        ).then(function (res) {
            if (res && res.error) { toast('Enregistrement impossible : ' + friendlyAuthError(res.error.message), 'error'); return; }
            toast(label + ' enregistré(s) — appliqué(s) sous ~30 s.', 'success');
            logAdmin(logAction, 'app_settings', {
                cles: keys.join(','),
                valeurs: rows.map(function (r) { return r.key + '=' + (r.value === '' ? 'vide' : r.value); }).join(' ')
            });
            return loadLimits(false);
        }).catch(function (e) {
            toast('Enregistrement impossible : ' + ((e && e.message) || 'réseau'), 'error');
        });
    }

    /* Consommation du jour : usage_counters croisé avec profiles. */
    function loadUsage(showToast) {
        if (!State.client || !State.user || State.loadingUsage) return Promise.resolve();
        State.loadingUsage = true;
        return Promise.resolve(
            State.client.from('usage_counters').select('user_id,kind,units,updated_at').limit(2000)
        ).then(function (res) {
            State.loadingUsage = false;
            if (res && res.error) {
                State.usage = [];
                renderUsage();
                if (showToast) toast('Consommation illisible : ' + friendlyAuthError(res.error.message), 'error');
                return;
            }
            var rows = ((res && res.data) || []).filter(function (r) { return r.user_id && r.user_id !== '00000000-0000-0000-0000-000000000000'; });
            return loadProfiles().then(function (byId) {
                var agg = {};
                rows.forEach(function (r) {
                    var a = agg[r.user_id] || (agg[r.user_id] = { user_id: r.user_id, image: 0, video: 0, chat: 0, motion: 0, global: 0, last: null });
                    if (a[r.kind] !== undefined) a[r.kind] += Number(r.units) || 0;
                    if (!a.last || (r.updated_at || '') > a.last) a.last = r.updated_at || null;
                });
                State.usage = Object.keys(agg).map(function (id) {
                    var a = agg[id];
                    var p = byId[id] || {};
                    a.full_name = p.full_name || '';
                    a.email = p.email || '';
                    a.total = a.image + a.video + a.chat + a.motion;
                    return a;
                }).sort(function (x, y) { return y.total - x.total || (y.last || '').localeCompare(x.last || ''); });
                renderUsage();
                if (showToast) toast(num(State.usage.length) + ' compte(s) aujourd\'hui', 'success');
            });
        }).catch(function (e) {
            State.loadingUsage = false;
            State.usage = [];
            renderUsage();
            if (showToast) toast('Erreur réseau : ' + ((e && e.message) || ''), 'error');
        });
    }

    function renderUsage() {
        if (!$('limits-table')) return;
        var rows = State.usage || [];
        var images = 0, videos = 0, chats = 0, motions = 0;
        rows.forEach(function (a) {
            images += a.image; videos += a.video; chats += a.chat;
            motions += a.motion || 0;
        });
        if ($('kpi-limits')) {
            $('kpi-limits').innerHTML =
                kpi('Comptes actifs', num(rows.length), 'aujourd\'hui (UTC)', 'group', COLORS.chat) +
                kpi('Images', num(images), 'unités consommées', 'image', COLORS.image) +
                kpi('Vidéos', num(videos), 'générées', 'movie', COLORS.video) +
                kpi('Chat', num(chats), 'messages', 'forum', COLORS.project) +
                kpi('Motion', num(motions), 'plans vidéo', 'animation', COLORS.motion);
        }
        $('limits-table').innerHTML = tableHTML(
            [{ label: 'Compte' }, { label: 'E-mail' }, { label: 'Images' }, { label: 'Vidéos' },
             { label: 'Chat' }, { label: 'Motion' }, { label: 'Total' }, { label: 'Dernière activité' }],
            rows.map(function (a) {
                return [
                    esc(a.full_name || '—'),
                    esc(a.email || '—'),
                    num(a.image),
                    num(a.video),
                    num(a.chat),
                    num(a.motion || 0),
                    num(a.total),
                    a.last ? esc(fmtDateTime(a.last)) : '—'
                ];
            })
        );
    }

    function setSuspended(on) {
        if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return; }
        Promise.resolve(
            State.client.from('app_settings').upsert({
                key: 'quota_suspended', value: on ? '1' : '0', updated_at: new Date().toISOString()
            }, { onConflict: 'key' })
        ).then(function (res) {
            if (res && res.error) { toast('Action impossible : ' + friendlyAuthError(res.error.message), 'error'); return; }
            toast(on ? 'Générations suspendues pour tout le monde.' : 'Générations réactivées.', on ? 'error' : 'success');
            logAdmin(on ? 'generations_suspendues' : 'generations_reactivees', 'quota_suspended', {});
            return loadLimits(false);
        }).catch(function (e) {
            toast('Action impossible : ' + ((e && e.message) || 'réseau'), 'error');
        });
    }

    function initQuotaActions() {
        var bind = function (id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); };
        bind('quota-save-user', function () { saveQuotaKeys(QUOTA_GROUPS.user, 'Quotas utilisateur', 'quotas_utilisateur_modifies'); });
        bind('quota-save-admin', function () { saveQuotaKeys(QUOTA_GROUPS.admin, 'Quotas administrateur', 'quotas_admin_modifies'); });
        bind('quota-clear-admin', function () {
            if (!State.client || !State.isAdmin) { toast('Réservé à l\'administrateur.', 'error'); return; }
            var rows = QUOTA_GROUPS.admin.map(function (k) {
                return { key: k, value: '', updated_at: new Date().toISOString() };
            });
            Promise.resolve(State.client.from('app_settings').upsert(rows, { onConflict: 'key' }))
                .then(function (res) {
                    if (res && res.error) { toast('Action impossible : ' + friendlyAuthError(res.error.message), 'error'); return; }
                    toast('Quotas administrateurs : valeurs standards rétablies.', 'success');
                    logAdmin('quotas_admin_reinitialises', 'app_settings', {});
                    return loadLimits(false);
                }).catch(function () { toast('Action impossible.', 'error'); });
        });
        bind('quota-save-global', function () { saveQuotaKeys(QUOTA_GROUPS.global, 'Limite globale', 'limite_globale_modifiee'); });
        bind('quota-suspend-on', function () { setSuspended(true); });
        bind('quota-suspend-off', function () { setSuspended(false); });
        bind('limits-refresh', function () { loadLimits(true); });
    }

    function renderAll() {
        try {
        if (State.page === 'overview') renderOverview();
        else if (State.page === 'images' || State.page === 'videos' || State.page === 'chat' || State.page === 'motion') {
            renderFeaturePage(State.page === 'images' ? 'image' : State.page === 'videos' ? 'video' : State.page);
        }
        else if (State.page === 'activity') renderActivity();
        else if (State.page === 'errors') renderErrors();
        else if (State.page === 'users') renderUsers();
        else if (State.page === 'actions') renderActions();
        else if (State.page === 'limits') renderLimits();
        else if (State.page === 'logs') renderLogs();
        else if (State.page === 'settings') renderSettings();
        } catch (e) { if (window.console) console.error(e); toast('Erreur de rendu : ' + e.message, 'error'); }
    }

    /* ── Navigation ─────────────────────────────────────────────────────── */
    function switchPage(page) {
        State.page = page;
        document.querySelectorAll('.nav-item').forEach(function (n) {
            n.classList.toggle('active', n.dataset.page === page);
        });
        document.querySelectorAll('.page').forEach(function (p) {
            p.classList.toggle('active', p.id === 'page-' + page);
        });
        var meta = PAGE_META[page] || { title: page, sub: '' };
        $('page-title').textContent = meta.title;
        $('page-sub').textContent = meta.sub;
        if (window.innerWidth <= 860) $('sidebar').classList.remove('open');
        renderAll();
        if (page === 'users') loadUsers(false);
        if (page === 'actions') loadActions(false);
        if (page === 'limits') loadLimits(false);
        if (page === 'logs') loadLogs(false);
    }

    function setRange(range) {
        State.range = range;
        document.querySelectorAll('.range-btn').forEach(function (b) {
            b.classList.toggle('active', b.dataset.range === range);
        });
        State.activityLimit = 50;
        load(false);
    }

    function startAutoRefresh() {
        stopAutoRefresh();
        if (State.refreshSec > 0) {
            State.refreshTimer = setInterval(function () { load(false); }, State.refreshSec * 1000);
        }
    }
    function stopAutoRefresh() {
        if (State.refreshTimer) { clearInterval(State.refreshTimer); State.refreshTimer = null; }
    }

    /* ── Écouteurs ──────────────────────────────────────────────────────── */
    function bindUI() {
        document.querySelectorAll('.nav-item').forEach(function (n) {
            n.addEventListener('click', function () { switchPage(n.dataset.page); });
        });
        document.querySelectorAll('[data-goto]').forEach(function (b) {
            b.addEventListener('click', function () { switchPage(b.dataset.goto); });
        });
        document.querySelectorAll('.range-btn').forEach(function (b) {
            b.addEventListener('click', function () { setRange(b.dataset.range); });
        });
        $('refresh-btn').addEventListener('click', function () { load(true); });
        var usersBtn = $('users-refresh');
        if (usersBtn) usersBtn.addEventListener('click', function () { loadUsers(true); });
        var actionsBtn = $('actions-refresh');
        if (actionsBtn) actionsBtn.addEventListener('click', function () { loadActions(true); });
        var logsBtn = $('logs-refresh');
        if (logsBtn) logsBtn.addEventListener('click', function () { loadLogs(true); });
        $('sidebar-toggle').addEventListener('click', function () { $('sidebar').classList.toggle('open'); });

        document.querySelectorAll('#activity-filters .chip').forEach(function (c) {
            c.addEventListener('click', function () {
                document.querySelectorAll('#activity-filters .chip').forEach(function (x) { x.classList.remove('active'); });
                c.classList.add('active');
                State.activityFilter = c.dataset.filter;
                State.activityLimit = 50;
                renderActivity();
            });
        });
        $('activity-more').addEventListener('click', function () {
            State.activityLimit += 50;
            renderActivity();
        });
        $('autorefresh-select').addEventListener('change', function (e) {
            State.refreshSec = parseInt(e.target.value, 10) || 0;
            startAutoRefresh();
            toast(State.refreshSec ? 'Actualisation automatique activée' : 'Actualisation automatique désactivée', 'success');
        });

        initQuotaActions();
    }

    /* ── Thème clair / sombre ──────────────────────────────────────────────
       Le thème est appliqué AVANT le premier rendu par le script inline en
       <head> de admin/index.html : aucun clignotement blanc en démarrant.
       Le choix est mémorisé dans localStorage (clé lsv_admin_theme) et, à la
       première visite, on suit la préférence du système. */
    var THEME_KEY = 'lsv_admin_theme';

    function currentTheme() {
        return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }

    function applyTheme(theme) {
        var dark = theme === 'dark';
        document.documentElement.classList.toggle('dark', dark);
        /* Plusieurs boutons peuvent coexister (écran de connexion + topbar). */
        var btns = document.querySelectorAll('.theme-toggle');
        for (var i = 0; i < btns.length; i++) {
            var icon = btns[i].querySelector('.ms');
            if (icon) icon.textContent = dark ? 'light_mode' : 'dark_mode';
            btns[i].title = dark ? 'Passer en mode clair' : 'Passer en mode sombre';
            btns[i].setAttribute('aria-label', btns[i].title);
        }
    }

    function initTheme() {
        applyTheme(currentTheme());
        var btns = document.querySelectorAll('.theme-toggle');
        for (var i = 0; i < btns.length; i++) {
            btns[i].addEventListener('click', function () {
                var next = currentTheme() === 'dark' ? 'light' : 'dark';
                try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* mode privé */ }
                applyTheme(next);
            });
        }
    }

    /* ── Démarrage ──────────────────────────────────────────────────────── */
    function bootstrap() {
        initAuth();
        initTheme();
        bindUI();

        if (!window.supabase) {
            showLogin('Bibliothèque Supabase introuvable (CDN inaccessible). Réessaie plus tard.', 'error');
            return;
        }
        if (!isConfigured()) {
            showLogin('Configuration Supabase absente : renseigne shared/config.js (URL + clé anon).', 'error');
            return;
        }
        try {
            State.client = window.supabase.createClient(
                window.LSV_CONFIG.SUPABASE_URL,
                window.LSV_CONFIG.SUPABASE_ANON_KEY,
                { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
            );
        } catch (e) {
            showLogin('Initialisation impossible : ' + e.message, 'error');
            return;
        }

        showLogin();
        State.client.auth.getSession().then(function (res) {
            var session = res && res.data ? res.data.session : null;
            if (session) {
                State.session = session;
                State.user = session.user;
                onSignedIn();
            }
        }).catch(function (e) {
            showLogin('Session illisible : ' + e.message, 'error');
        });

        State.client.auth.onAuthStateChange(function (event, session) {
            State.session = session || null;
            if (event === 'SIGNED_IN' && session) {
                State.user = session.user;
                if ($('admin-app').classList.contains('hidden')) onSignedIn();
            } else if (event === 'SIGNED_OUT') {
                State.user = null;
                showLogin('Session terminée.');
            } else if (event === 'TOKEN_REFRESHED') {
                if (session) State.user = session.user;
            }
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap);
    else bootstrap();
})();

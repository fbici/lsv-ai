-- ═══════════════════════════════════════════════════════════════════════════
-- LSV.ai — migration « durcissement RLS » (v3.28.1)
-- ───────────────────────────────────────────────────────────────────────────
-- À exécuter dans Supabase → SQL Editor → New query → Run.
-- Idempotent : exécutable plusieurs fois sans effet de bord.
--
-- Rappel du modèle (la clé anon est publique dans le navigateur : elle
-- n'ouvre QUE ce que les policies autorisent) :
--   1. RLS activée sur les 8 tables du projet (aucune table oubliée) ;
--   2. chaque compte authentifié ne lit que SES propres lignes
--      (profiles.id, analytics_events.user_id, usage_counters.user_id) ;
--   3. la liste blanche (is_admin()) lit les données globales ;
--   4. la clé service_role reste côté serveur uniquement (edge functions),
--      jamais dans le navigateur — vérifié par tests/public.test.js.
--
-- Tables : analytics_events, admin_emails, app_settings, admin_logs,
--          profiles, usage_counters, deleted_emails, contact_messages.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. RLS sur toutes les tables (no-op si déjà active).
alter table public.analytics_events    enable row level security;
alter table public.admin_emails        enable row level security;
alter table public.app_settings        enable row level security;
alter table public.admin_logs          enable row level security;
alter table public.profiles            enable row level security;
alter table public.usage_counters      enable row level security;
alter table public.deleted_emails      enable row level security;
alter table public.contact_messages    enable row level security;

-- 2. Lecture « lignes propres » pour les comptes (nouvelles policies).
drop policy if exists "authenticated_select_own_events" on public.analytics_events;
create policy "authenticated_select_own_events"
    on public.analytics_events
    for select
    to authenticated
    using (user_id = auth.uid());

drop policy if exists "usage_select_own" on public.usage_counters;
create policy "usage_select_own"
    on public.usage_counters
    for select
    to authenticated
    using (user_id = auth.uid());

-- 3. Aucun droit anon sur les tables fermées (ré-affirmation idempotente).
--    analytics_events N'EST PAS listée : anon y a un INSERT volontaire
--    (voir policy anon_insert_events, avec check strict).
revoke all on public.admin_emails     from anon, authenticated;
revoke all on public.admin_logs       from anon;
revoke all on public.app_settings     from anon;
revoke all on public.profiles         from anon;
revoke all on public.usage_counters   from anon;
revoke all on public.deleted_emails   from anon, authenticated;
revoke all on public.contact_messages from anon, authenticated;

-- Fin de la migration.

-- 0003_mega_upgrade.sql
-- Adds member status_tags, profiles.last_seen_at, cus_templates, cus_events,
-- ttv_monthly_snapshots, chat_messages (Realtime), and get_public_clan_report RPC.

-- 1. Member status tags
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS status_tags text[] NOT NULL DEFAULT '{}'::text[];

-- 2. Profiles presence tracking & active-staff read policy for BQT chat
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;

DROP POLICY IF EXISTS profiles_select_active_staff ON public.profiles;
CREATE POLICY profiles_select_active_staff
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (status = 'active' AND public.is_active_staff());

-- 3. Custom Match Templates
CREATE TABLE IF NOT EXISTS public.cus_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  title text NOT NULL,
  open_time text NOT NULL DEFAULT '20h45',
  start_time text NOT NULL DEFAULT '21h',
  map_name text NOT NULL DEFAULT 'Miramar (M)',
  mode text NOT NULL DEFAULT 'DUO',
  match_rule text NOT NULL DEFAULT 'BẮN TỰ DO',
  ban_rule text NOT NULL DEFAULT '',
  penalty_text text NOT NULL DEFAULT '200.000đ / 1 lần vi phạm',
  prize1 text NOT NULL DEFAULT '160',
  prize2 text NOT NULL DEFAULT '120',
  prize3 text NOT NULL DEFAULT '80',
  prize_special text NOT NULL DEFAULT '',
  enable_bounty boolean NOT NULL DEFAULT true,
  bounty_target text NOT NULL DEFAULT '',
  bounty_reason text NOT NULL DEFAULT '',
  bounty_contact text NOT NULL DEFAULT '',
  bounty_reward_hint text NOT NULL DEFAULT '',
  reward_contact text NOT NULL DEFAULT '',
  include_rules boolean NOT NULL DEFAULT true,
  rules_text text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cus_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cus_templates_select_staff ON public.cus_templates;
CREATE POLICY cus_templates_select_staff
  ON public.cus_templates FOR SELECT TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS cus_templates_insert_staff ON public.cus_templates;
CREATE POLICY cus_templates_insert_staff
  ON public.cus_templates FOR INSERT TO authenticated
  WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS cus_templates_update_staff ON public.cus_templates;
CREATE POLICY cus_templates_update_staff
  ON public.cus_templates FOR UPDATE TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS cus_templates_delete_staff ON public.cus_templates;
CREATE POLICY cus_templates_delete_staff
  ON public.cus_templates FOR DELETE TO authenticated
  USING (public.is_active_staff());

-- 4. Custom Match Events & Settlement History
CREATE TABLE IF NOT EXISTS public.cus_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_date date NOT NULL,
  title text NOT NULL,
  map_name text NOT NULL,
  mode text NOT NULL,
  match_rule text NOT NULL DEFAULT 'BẮN TỰ DO',
  top1_team text NOT NULL DEFAULT '',
  top2_team text NOT NULL DEFAULT '',
  top3_team text NOT NULL DEFAULT '',
  prize1_amount bigint NOT NULL DEFAULT 0,
  prize2_amount bigint NOT NULL DEFAULT 0,
  prize3_amount bigint NOT NULL DEFAULT 0,
  penalties jsonb NOT NULL DEFAULT '[]'::jsonb,
  bounty_notes text,
  is_settled boolean NOT NULL DEFAULT false,
  settled_at timestamptz,
  settled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cus_events_event_date ON public.cus_events (event_date DESC);

ALTER TABLE public.cus_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cus_events_select_staff ON public.cus_events;
CREATE POLICY cus_events_select_staff
  ON public.cus_events FOR SELECT TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS cus_events_insert_staff ON public.cus_events;
CREATE POLICY cus_events_insert_staff
  ON public.cus_events FOR INSERT TO authenticated
  WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS cus_events_update_staff ON public.cus_events;
CREATE POLICY cus_events_update_staff
  ON public.cus_events FOR UPDATE TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS cus_events_delete_staff ON public.cus_events;
CREATE POLICY cus_events_delete_staff
  ON public.cus_events FOR DELETE TO authenticated
  USING (public.is_active_staff());

-- 5. Monthly TTV Podium Snapshots
CREATE TABLE IF NOT EXISTS public.ttv_monthly_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL,
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  rank integer NOT NULL CHECK (rank BETWEEN 1 AND 3),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  member_name text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  reward_paid boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  archived_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (year, month, rank)
);

CREATE INDEX IF NOT EXISTS idx_ttv_snapshots_year_month ON public.ttv_monthly_snapshots (year DESC, month DESC);

ALTER TABLE public.ttv_monthly_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ttv_snapshots_select_staff ON public.ttv_monthly_snapshots;
CREATE POLICY ttv_snapshots_select_staff
  ON public.ttv_monthly_snapshots FOR SELECT TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS ttv_snapshots_insert_perm ON public.ttv_monthly_snapshots;
CREATE POLICY ttv_snapshots_insert_perm
  ON public.ttv_monthly_snapshots FOR INSERT TO authenticated
  WITH CHECK (public.has_perm('can_manage_ttv'));

DROP POLICY IF EXISTS ttv_snapshots_update_perm ON public.ttv_monthly_snapshots;
CREATE POLICY ttv_snapshots_update_perm
  ON public.ttv_monthly_snapshots FOR UPDATE TO authenticated
  USING (public.has_perm('can_manage_ttv'))
  WITH CHECK (public.has_perm('can_manage_ttv'));

DROP POLICY IF EXISTS ttv_snapshots_delete_perm ON public.ttv_monthly_snapshots;
CREATE POLICY ttv_snapshots_delete_perm
  ON public.ttv_monthly_snapshots FOR DELETE TO authenticated
  USING (public.has_perm('can_manage_ttv'));

-- 6. Real-time BQT Chat Messages
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_name text NOT NULL,
  sender_role text NOT NULL,
  content text NOT NULL CHECK (length(trim(content)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON public.chat_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender_id ON public.chat_messages (sender_id);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_messages_select_staff ON public.chat_messages;
CREATE POLICY chat_messages_select_staff
  ON public.chat_messages FOR SELECT TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS chat_messages_insert_self ON public.chat_messages;
CREATE POLICY chat_messages_insert_self
  ON public.chat_messages FOR INSERT TO authenticated
  WITH CHECK (public.is_active_staff() AND sender_id = (SELECT auth.uid()));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;
END $$;

-- 7. Public Read-Only Clan Transparency RPC
CREATE OR REPLACE FUNCTION public.get_public_clan_report(p_year integer, p_month integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'settings', (
      SELECT jsonb_build_object(
        'monthly_fund_amount', cs.monthly_fund_amount,
        'opening_balance', cs.opening_balance
      )
      FROM public.clan_settings cs
      LIMIT 1
    ),
    'members', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'ingame_name', m.ingame_name,
          'clan_role', m.clan_role,
          'is_active', m.is_active,
          'joined_at', m.joined_at,
          'status_tags', m.status_tags
        )
        ORDER BY m.sort_order ASC, m.ingame_name ASC
      )
      FROM public.members m
      WHERE m.is_active = true
    ), '[]'::jsonb),
    'fund_entries', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'member_id', fe.member_id,
          'entry_type', fe.entry_type,
          'month', fe.month,
          'amount', fe.amount
        )
      )
      FROM public.fund_entries fe
      WHERE fe.year = p_year
    ), '[]'::jsonb),
    'expenses', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'month', e.month,
          'title', e.title,
          'category', e.category,
          'amount', e.amount,
          'spent_at', e.spent_at
        )
        ORDER BY e.spent_at DESC, e.created_at DESC
      )
      FROM public.expenses e
      WHERE e.year = p_year
    ), '[]'::jsonb),
    'ttv_records', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'member_id', tr.member_id,
          'count', tr.count
        )
      )
      FROM public.ttv_records tr
      WHERE tr.year = p_year AND tr.month = p_month
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.get_public_clan_report(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_clan_report(integer, integer) TO anon, authenticated;

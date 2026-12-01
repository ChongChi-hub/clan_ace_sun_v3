-- 0006_multi_branch.sql
-- Adds multi-branch support (Nhanh 1 / Nhanh 2):
-- 1. Shared treasury wallet (KPIs & expenses) across both branches
-- 2. Unified TTV leaderboard across both branches
-- 3. Strict branch isolation for QTV/Co-Leader via RLS; Leader has full access across all branches

-- 1. Add branch column to members and profiles
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS branch text NOT NULL DEFAULT 'nhanh_1'
  CHECK (branch IN ('nhanh_1', 'nhanh_2'));

CREATE INDEX IF NOT EXISTS idx_members_branch ON public.members (branch);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS branch text NOT NULL DEFAULT 'nhanh_1'
  CHECK (branch IN ('all', 'nhanh_1', 'nhanh_2'));

UPDATE public.profiles
SET branch = 'all'
WHERE role = 'leader' AND branch <> 'all';

-- 2. Branch access helper functions
CREATE OR REPLACE FUNCTION public.can_access_branch(target_branch text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.status = 'active'
      AND (
        p.role = 'leader'
        OR p.branch = 'all'
        OR p.branch = target_branch
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_branch(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_branch(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_access_branch(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_access_member_branch(p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.members m
    WHERE m.id = p_member_id
      AND public.can_access_branch(m.branch)
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_member_branch(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_member_branch(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_access_member_branch(uuid) TO authenticated;

-- 3. Enforce branch isolation in members RLS
DROP POLICY IF EXISTS members_select_staff ON public.members;
CREATE POLICY members_select_staff
  ON public.members FOR SELECT TO authenticated
  USING (public.is_active_staff() AND public.can_access_branch(branch));

DROP POLICY IF EXISTS members_insert_perm ON public.members;
CREATE POLICY members_insert_perm
  ON public.members FOR INSERT TO authenticated
  WITH CHECK (public.has_perm('can_manage_members') AND public.can_access_branch(branch));

DROP POLICY IF EXISTS members_update_perm ON public.members;
CREATE POLICY members_update_perm
  ON public.members FOR UPDATE TO authenticated
  USING (public.has_perm('can_manage_members') AND public.can_access_branch(branch))
  WITH CHECK (public.has_perm('can_manage_members') AND public.can_access_branch(branch));

-- 4. Enforce branch isolation in fund_entries RLS
DROP POLICY IF EXISTS fund_entries_select_staff ON public.fund_entries;
CREATE POLICY fund_entries_select_staff
  ON public.fund_entries FOR SELECT TO authenticated
  USING (public.is_active_staff() AND public.can_access_member_branch(member_id));

DROP POLICY IF EXISTS fund_entries_insert_perm ON public.fund_entries;
CREATE POLICY fund_entries_insert_perm
  ON public.fund_entries FOR INSERT TO authenticated
  WITH CHECK (public.has_perm('can_create_fund') AND public.can_access_member_branch(member_id));

DROP POLICY IF EXISTS fund_entries_update_perm ON public.fund_entries;
CREATE POLICY fund_entries_update_perm
  ON public.fund_entries FOR UPDATE TO authenticated
  USING (public.has_perm('can_edit_delete_fund') AND public.can_access_member_branch(member_id))
  WITH CHECK (public.has_perm('can_edit_delete_fund') AND public.can_access_member_branch(member_id));

DROP POLICY IF EXISTS fund_entries_delete_perm ON public.fund_entries;
CREATE POLICY fund_entries_delete_perm
  ON public.fund_entries FOR DELETE TO authenticated
  USING (public.has_perm('can_edit_delete_fund') AND public.can_access_member_branch(member_id));

-- 5. Shared Treasury Totals RPC (1 shared wallet across all branches without exposing other branch rows)
CREATE OR REPLACE FUNCTION public.get_shared_treasury_totals(p_year integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year_income bigint := 0;
  v_year_expense bigint := 0;
  v_all_time_income bigint := 0;
  v_all_time_expense bigint := 0;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN year = p_year THEN amount ELSE 0 END), 0),
    COALESCE(SUM(amount), 0)
  INTO v_year_income, v_all_time_income
  FROM public.fund_entries;

  SELECT
    COALESCE(SUM(CASE WHEN year = p_year THEN amount ELSE 0 END), 0),
    COALESCE(SUM(amount), 0)
  INTO v_year_expense, v_all_time_expense
  FROM public.expenses;

  RETURN jsonb_build_object(
    'year_income', v_year_income,
    'year_expense', v_year_expense,
    'all_time_income', v_all_time_income,
    'all_time_expense', v_all_time_expense
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_treasury_totals(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_shared_treasury_totals(integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_shared_treasury_totals(integer) TO authenticated;

-- 6. Shared Unified TTV Leaderboard RPC across both branches
CREATE OR REPLACE FUNCTION public.get_shared_ttv_leaderboard(p_year integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  RETURN jsonb_build_object(
    'members', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'ingame_name', m.ingame_name,
          'clan_role', m.clan_role,
          'branch', m.branch,
          'is_active', m.is_active,
          'sort_order', m.sort_order
        )
        ORDER BY m.sort_order ASC, m.ingame_name ASC
      )
      FROM public.members m
      WHERE m.is_active = true
    ), '[]'::jsonb),
    'ttv_records', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', tr.id,
          'member_id', tr.member_id,
          'year', tr.year,
          'month', tr.month,
          'count', tr.count,
          'note', tr.note,
          'updated_by', tr.updated_by,
          'updated_at', tr.updated_at
        )
      )
      FROM public.ttv_records tr
      WHERE tr.year = p_year
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_ttv_leaderboard(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_shared_ttv_leaderboard(integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_shared_ttv_leaderboard(integer) TO authenticated;

-- 7. Include branch in public portal report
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
          'branch', m.branch,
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

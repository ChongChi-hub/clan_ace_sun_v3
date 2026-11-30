-- Harden SECURITY DEFINER execute grants, RLS initplan, and FK indexes

REVOKE ALL ON FUNCTION public.audit_log_trigger() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.audit_log_trigger() FROM anon;
REVOKE ALL ON FUNCTION public.audit_log_trigger() FROM authenticated;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;

REVOKE ALL ON FUNCTION public.is_active_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_staff() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated;

REVOKE ALL ON FUNCTION public.is_leader() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_leader() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_leader() TO authenticated;

REVOKE ALL ON FUNCTION public.has_perm(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_perm(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.has_perm(text) TO authenticated;

ALTER POLICY profiles_select_self_or_leader
  ON public.profiles
  USING ((select auth.uid()) = id OR public.is_leader());

CREATE INDEX IF NOT EXISTS idx_expenses_created_by ON public.expenses (created_by);
CREATE INDEX IF NOT EXISTS idx_fund_entries_updated_by ON public.fund_entries (updated_by);
CREATE INDEX IF NOT EXISTS idx_members_recruited_by ON public.members (recruited_by_member_id);
CREATE INDEX IF NOT EXISTS idx_ttv_records_updated_by ON public.ttv_records (updated_by);

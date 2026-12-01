-- 0005_staff_presence.sql
-- Dedicated staff_presence table so all BQT (Leader, Co-Leader, QTV) can update their own last_seen_at
-- without triggering audit_logs or hitting Leader-only UPDATE RLS on profiles.

CREATE TABLE IF NOT EXISTS public.staff_presence (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.staff_presence ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_presence_select_staff ON public.staff_presence;
CREATE POLICY staff_presence_select_staff
  ON public.staff_presence FOR SELECT TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS staff_presence_insert_self ON public.staff_presence;
CREATE POLICY staff_presence_insert_self
  ON public.staff_presence FOR INSERT TO authenticated
  WITH CHECK (public.is_active_staff() AND user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS staff_presence_update_self ON public.staff_presence;
CREATE POLICY staff_presence_update_self
  ON public.staff_presence FOR UPDATE TO authenticated
  USING (public.is_active_staff() AND user_id = (SELECT auth.uid()))
  WITH CHECK (public.is_active_staff() AND user_id = (SELECT auth.uid()));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'staff_presence'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_presence;
  END IF;
END $$;

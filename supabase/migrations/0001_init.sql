-- CLAN ACE SUN — Initial PostgreSQL Schema, RLS, Triggers & Storage Policies
-- Run this script in Supabase SQL Editor (or via Supabase CLI migrations).

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE public.clan_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  monthly_fund_amount bigint NOT NULL DEFAULT 50000 CHECK (monthly_fund_amount > 0),
  opening_balance bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.clan_settings (id, monthly_fund_amount, opening_balance)
VALUES (1, 50000, 0)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'qtv' CHECK (role IN ('leader', 'co_leader', 'qtv')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'disabled')),
  can_manage_members boolean NOT NULL DEFAULT false,
  can_create_fund boolean NOT NULL DEFAULT false,
  can_edit_delete_fund boolean NOT NULL DEFAULT false,
  can_manage_expenses boolean NOT NULL DEFAULT false,
  can_manage_ttv boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ingame_name text NOT NULL,
  game_id text UNIQUE NOT NULL,
  facebook_name text,
  facebook_url text,
  clan_role text NOT NULL DEFAULT 'Thành viên'
    CHECK (clan_role IN ('Leader', 'Co-Leader', 'QTV', 'Thành viên chính thức', 'Thành viên')),
  recruited_by_member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  joined_at date NOT NULL DEFAULT CURRENT_DATE,
  is_active boolean NOT NULL DEFAULT true,
  left_at date,
  active_until date,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_members_active ON public.members (is_active, active_until);
CREATE INDEX idx_members_sort_order ON public.members (sort_order, ingame_name);

CREATE TABLE public.fund_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  year int NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('monthly', 'donation', 'fine')),
  month smallint CHECK (month BETWEEN 1 AND 12),
  amount bigint NOT NULL CHECK (amount > 0),
  note text,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_fund_entries_month_by_type CHECK (
    (entry_type = 'monthly' AND month IS NOT NULL)
    OR (entry_type IN ('donation', 'fine') AND month IS NULL)
  )
);

CREATE UNIQUE INDEX idx_fund_entries_monthly_unique
  ON public.fund_entries (member_id, year, month)
  WHERE entry_type = 'monthly';

CREATE INDEX idx_fund_entries_year_type ON public.fund_entries (year, entry_type);
CREATE INDEX idx_fund_entries_member ON public.fund_entries (member_id);

CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year int NOT NULL,
  month smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
  title text NOT NULL,
  category text NOT NULL CHECK (
    category IN ('Giải đấu', 'Thưởng Đua Top TTV', 'Thẻ phòng / Sự kiện', 'Khác')
  ),
  amount bigint NOT NULL CHECK (amount > 0),
  spent_at date NOT NULL DEFAULT CURRENT_DATE,
  note text,
  bill_image_path text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_expenses_year_month ON public.expenses (year, month);

CREATE TABLE public.ttv_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  year int NOT NULL,
  month smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
  count int NOT NULL DEFAULT 0 CHECK (count >= 0),
  note text,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (member_id, year, month)
);

CREATE INDEX idx_ttv_records_year_month ON public.ttv_records (year, month);

CREATE TABLE public.audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid,
  actor_display text NOT NULL,
  action text NOT NULL,
  target_label text,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_created_at ON public.audit_logs (created_at DESC);

-- ============================================================================
-- 2. UTILITY & SECURITY DEFINER FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_leader()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
      AND role = 'leader'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_perm(perm_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = auth.uid()
    AND status = 'active';

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_profile.role = 'leader' THEN
    RETURN true;
  END IF;

  RETURN CASE perm_name
    WHEN 'can_manage_members' THEN v_profile.can_manage_members
    WHEN 'can_create_fund' THEN v_profile.can_create_fund
    WHEN 'can_edit_delete_fund' THEN v_profile.can_edit_delete_fund
    WHEN 'can_manage_expenses' THEN v_profile.can_manage_expenses
    WHEN 'can_manage_ttv' THEN v_profile.can_manage_ttv
    ELSE false
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username text;
  v_display_name text;
BEGIN
  v_username := lower(
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data ->> 'username'), ''),
      split_part(COALESCE(NEW.email, NEW.id::text), '@', 1)
    )
  );
  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    v_username
  );

  INSERT INTO public.profiles (
    id,
    username,
    display_name,
    role,
    status,
    can_manage_members,
    can_create_fund,
    can_edit_delete_fund,
    can_manage_expenses,
    can_manage_ttv
  )
  VALUES (
    NEW.id,
    v_username,
    v_display_name,
    'qtv',
    'pending',
    false,
    false,
    false,
    false,
    false
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.soft_leave_member(
  p_member_id uuid,
  p_left_at date DEFAULT CURRENT_DATE
)
RETURNS public.members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_leave_date date;
  v_year int;
  v_month int;
  v_monthly_amount bigint;
  v_paid_amount bigint;
  v_active_until date;
  v_updated public.members;
BEGIN
  IF NOT public.has_perm('can_manage_members') THEN
    RAISE EXCEPTION 'Permission denied: can_manage_members required'
      USING ERRCODE = '42501';
  END IF;

  v_leave_date := COALESCE(p_left_at, CURRENT_DATE);
  v_year := EXTRACT(YEAR FROM v_leave_date)::int;
  v_month := EXTRACT(MONTH FROM v_leave_date)::int;

  SELECT monthly_fund_amount
  INTO v_monthly_amount
  FROM public.clan_settings
  WHERE id = 1;

  v_monthly_amount := COALESCE(v_monthly_amount, 50000);

  SELECT COALESCE(SUM(amount), 0)
  INTO v_paid_amount
  FROM public.fund_entries
  WHERE member_id = p_member_id
    AND year = v_year
    AND month = v_month
    AND entry_type = 'monthly';

  IF v_paid_amount >= v_monthly_amount THEN
    v_active_until := (date_trunc('month', v_leave_date) + interval '1 month - 1 day')::date;
  ELSE
    v_active_until := NULL;
  END IF;

  UPDATE public.members
  SET is_active = false,
      left_at = v_leave_date,
      active_until = v_active_until
  WHERE id = p_member_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member % not found', p_member_id
      USING ERRCODE = 'P0002';
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.soft_leave_member(uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.soft_leave_member(uuid, date) FROM anon;
GRANT EXECUTE ON FUNCTION public.soft_leave_member(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_member_delete_with_funds()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.fund_entries
    WHERE member_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Không thể xoá cứng thành viên đã có lịch sử thu quỹ. Hãy dùng báo rời clan (xoá mềm).'
      USING ERRCODE = '23503';
  END IF;

  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_log_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_name text;
  v_actor_role text;
  v_actor_display text;
  v_action text;
  v_target_label text;
  v_old_json jsonb;
  v_new_json jsonb;
  v_member_id uuid;
  v_member_name text;
  v_entry_type text;
  v_month smallint;
  v_year int;
  v_entry_label text;
BEGIN
  v_actor_id := auth.uid();

  IF v_actor_id IS NOT NULL THEN
    SELECT display_name, role
    INTO v_actor_name, v_actor_role
    FROM public.profiles
    WHERE id = v_actor_id;

    IF FOUND THEN
      v_actor_display := v_actor_name || ' (' || CASE v_actor_role
        WHEN 'leader' THEN 'Leader'
        WHEN 'co_leader' THEN 'Co-Leader'
        ELSE 'QTV'
      END || ')';
    END IF;
  END IF;

  IF v_actor_display IS NULL THEN
    IF TG_TABLE_NAME = 'profiles' AND TG_OP = 'INSERT' THEN
      v_actor_display := COALESCE(NEW.display_name, NEW.username, 'Tài khoản mới') || ' (Đăng ký)';
    ELSE
      v_actor_display := 'Hệ thống';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_old_json := NULL;
    v_new_json := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_old_json := to_jsonb(OLD);
    v_new_json := to_jsonb(NEW);
    IF (v_old_json - 'updated_at') IS NOT DISTINCT FROM (v_new_json - 'updated_at') THEN
      RETURN NEW;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_old_json := to_jsonb(OLD);
    v_new_json := NULL;
  END IF;

  IF TG_TABLE_NAME = 'members' THEN
    IF TG_OP = 'INSERT' THEN
      v_action := 'Thêm thành viên';
      v_target_label := NEW.ingame_name || ' (' || NEW.game_id || ')';
    ELSIF TG_OP = 'UPDATE' THEN
      IF OLD.is_active = true AND NEW.is_active = false THEN
        v_action := 'Báo rời clan';
      ELSIF OLD.is_active = false AND NEW.is_active = true THEN
        v_action := 'Khôi phục thành viên';
      ELSE
        v_action := 'Cập nhật thành viên';
      END IF;
      v_target_label := NEW.ingame_name || ' (' || NEW.game_id || ')';
    ELSE
      v_action := 'Xoá thành viên';
      v_target_label := OLD.ingame_name || ' (' || OLD.game_id || ')';
    END IF;

  ELSIF TG_TABLE_NAME = 'fund_entries' THEN
    IF TG_OP = 'DELETE' THEN
      v_member_id := OLD.member_id;
      v_entry_type := OLD.entry_type;
      v_month := OLD.month;
    ELSE
      v_member_id := NEW.member_id;
      v_entry_type := NEW.entry_type;
      v_month := NEW.month;
    END IF;

    SELECT ingame_name INTO v_member_name FROM public.members WHERE id = v_member_id;
    v_target_label := COALESCE(v_member_name, v_member_id::text);

    v_entry_label := CASE v_entry_type
      WHEN 'monthly' THEN 'Tháng ' || COALESCE(v_month::text, '?')
      WHEN 'donation' THEN 'Ủng hộ'
      WHEN 'fine' THEN 'Tiền phạt'
      ELSE COALESCE(v_entry_type, 'Khác')
    END;

    v_action := CASE TG_OP
      WHEN 'INSERT' THEN 'Điền quỹ (' || v_entry_label || ')'
      WHEN 'UPDATE' THEN 'Cập nhật quỹ (' || v_entry_label || ')'
      ELSE 'Xoá quỹ (' || v_entry_label || ')'
    END;

  ELSIF TG_TABLE_NAME = 'expenses' THEN
    v_action := CASE TG_OP
      WHEN 'INSERT' THEN 'Thêm khoản chi'
      WHEN 'UPDATE' THEN 'Cập nhật khoản chi'
      ELSE 'Xoá khoản chi'
    END;
    v_target_label := CASE WHEN TG_OP = 'DELETE' THEN OLD.title ELSE NEW.title END;

  ELSIF TG_TABLE_NAME = 'ttv_records' THEN
    IF TG_OP = 'DELETE' THEN
      v_member_id := OLD.member_id;
      v_month := OLD.month;
      v_year := OLD.year;
    ELSE
      v_member_id := NEW.member_id;
      v_month := NEW.month;
      v_year := NEW.year;
    END IF;

    SELECT ingame_name INTO v_member_name FROM public.members WHERE id = v_member_id;
    v_target_label := COALESCE(v_member_name, v_member_id::text);
    v_action := CASE TG_OP
      WHEN 'DELETE' THEN 'Xoá Đua Top TTV (T' || v_month::text || '/' || v_year::text || ')'
      ELSE 'Cập nhật Đua Top TTV (T' || v_month::text || '/' || v_year::text || ')'
    END;

  ELSIF TG_TABLE_NAME = 'profiles' THEN
    v_action := CASE TG_OP
      WHEN 'INSERT' THEN 'Đăng ký tài khoản BQT'
      WHEN 'UPDATE' THEN 'Cập nhật phân quyền'
      ELSE 'Xoá tài khoản BQT'
    END;
    v_target_label := CASE WHEN TG_OP = 'DELETE'
      THEN OLD.display_name || ' (@' || OLD.username || ')'
      ELSE NEW.display_name || ' (@' || NEW.username || ')'
    END;

  ELSIF TG_TABLE_NAME = 'clan_settings' THEN
    v_action := 'Cập nhật cài đặt quỹ';
    v_target_label := 'Cấu hình Clan';

  ELSE
    v_action := TG_OP || ' ' || TG_TABLE_NAME;
    v_target_label := NULL;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_display,
    action,
    target_label,
    old_value,
    new_value
  )
  VALUES (
    v_actor_id,
    v_actor_display,
    v_action,
    v_target_label,
    v_old_json,
    v_new_json
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- ============================================================================
-- 3. TRIGGERS
-- ============================================================================

CREATE TRIGGER trg_clan_settings_updated_at
  BEFORE UPDATE ON public.clan_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_members_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_fund_entries_updated_at
  BEFORE UPDATE ON public.fund_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_ttv_records_updated_at
  BEFORE UPDATE ON public.ttv_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_members_prevent_hard_delete
  BEFORE DELETE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.prevent_member_delete_with_funds();

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TRIGGER trg_audit_clan_settings
  AFTER INSERT OR UPDATE OR DELETE ON public.clan_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_trigger();

CREATE TRIGGER trg_audit_profiles
  AFTER INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_trigger();

CREATE TRIGGER trg_audit_members
  AFTER INSERT OR UPDATE OR DELETE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_trigger();

CREATE TRIGGER trg_audit_fund_entries
  AFTER INSERT OR UPDATE OR DELETE ON public.fund_entries
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_trigger();

CREATE TRIGGER trg_audit_expenses
  AFTER INSERT OR UPDATE OR DELETE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_trigger();

CREATE TRIGGER trg_audit_ttv_records
  AFTER INSERT OR UPDATE OR DELETE ON public.ttv_records
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_trigger();

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS)
-- ============================================================================

ALTER TABLE public.clan_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fund_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ttv_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- clan_settings
CREATE POLICY clan_settings_select_staff
  ON public.clan_settings FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY clan_settings_update_leader
  ON public.clan_settings FOR UPDATE
  TO authenticated
  USING (public.is_leader())
  WITH CHECK (public.is_leader());

-- profiles
CREATE POLICY profiles_select_self_or_leader
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_leader());

CREATE POLICY profiles_update_leader
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.is_leader())
  WITH CHECK (public.is_leader());

-- members
CREATE POLICY members_select_staff
  ON public.members FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY members_insert_perm
  ON public.members FOR INSERT
  TO authenticated
  WITH CHECK (public.has_perm('can_manage_members'));

CREATE POLICY members_update_perm
  ON public.members FOR UPDATE
  TO authenticated
  USING (public.has_perm('can_manage_members'))
  WITH CHECK (public.has_perm('can_manage_members'));

CREATE POLICY members_delete_leader_no_funds
  ON public.members FOR DELETE
  TO authenticated
  USING (
    public.is_leader()
    AND NOT EXISTS (
      SELECT 1 FROM public.fund_entries fe
      WHERE fe.member_id = members.id
    )
  );

-- fund_entries
CREATE POLICY fund_entries_select_staff
  ON public.fund_entries FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY fund_entries_insert_perm
  ON public.fund_entries FOR INSERT
  TO authenticated
  WITH CHECK (public.has_perm('can_create_fund'));

CREATE POLICY fund_entries_update_perm
  ON public.fund_entries FOR UPDATE
  TO authenticated
  USING (public.has_perm('can_edit_delete_fund'))
  WITH CHECK (public.has_perm('can_edit_delete_fund'));

CREATE POLICY fund_entries_delete_perm
  ON public.fund_entries FOR DELETE
  TO authenticated
  USING (public.has_perm('can_edit_delete_fund'));

-- expenses
CREATE POLICY expenses_select_staff
  ON public.expenses FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY expenses_insert_perm
  ON public.expenses FOR INSERT
  TO authenticated
  WITH CHECK (public.has_perm('can_manage_expenses'));

CREATE POLICY expenses_update_perm
  ON public.expenses FOR UPDATE
  TO authenticated
  USING (public.has_perm('can_manage_expenses'))
  WITH CHECK (public.has_perm('can_manage_expenses'));

CREATE POLICY expenses_delete_perm
  ON public.expenses FOR DELETE
  TO authenticated
  USING (public.has_perm('can_manage_expenses'));

-- ttv_records
CREATE POLICY ttv_records_select_staff
  ON public.ttv_records FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY ttv_records_insert_perm
  ON public.ttv_records FOR INSERT
  TO authenticated
  WITH CHECK (public.has_perm('can_manage_ttv'));

CREATE POLICY ttv_records_update_perm
  ON public.ttv_records FOR UPDATE
  TO authenticated
  USING (public.has_perm('can_manage_ttv'))
  WITH CHECK (public.has_perm('can_manage_ttv'));

CREATE POLICY ttv_records_delete_perm
  ON public.ttv_records FOR DELETE
  TO authenticated
  USING (public.has_perm('can_manage_ttv'));

-- audit_logs (read-only for active staff; populated solely by triggers)
CREATE POLICY audit_logs_select_staff
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

-- ============================================================================
-- 5. SUPABASE STORAGE: expense-bills (PRIVATE BUCKET)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'expense-bills',
  'expense-bills',
  false,
  5242880,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS expense_bills_select_staff ON storage.objects;
CREATE POLICY expense_bills_select_staff
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'expense-bills'
    AND public.is_active_staff()
  );

DROP POLICY IF EXISTS expense_bills_insert_perm ON storage.objects;
CREATE POLICY expense_bills_insert_perm
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'expense-bills'
    AND public.has_perm('can_manage_expenses')
  );

DROP POLICY IF EXISTS expense_bills_update_perm ON storage.objects;
CREATE POLICY expense_bills_update_perm
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'expense-bills'
    AND public.has_perm('can_manage_expenses')
  )
  WITH CHECK (
    bucket_id = 'expense-bills'
    AND public.has_perm('can_manage_expenses')
  );

DROP POLICY IF EXISTS expense_bills_delete_perm ON storage.objects;
CREATE POLICY expense_bills_delete_perm
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'expense-bills'
    AND public.has_perm('can_manage_expenses')
  );

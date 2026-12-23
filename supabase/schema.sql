-- ============================================================
-- ARCTIC CHAT v2 — CONSOLIDATED SUPABASE SCHEMA, E2EE & RLS
-- Safe to run in Supabase SQL Editor on a fresh project OR
-- to upgrade an existing v2 database without losing data.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── 1. TABLES ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.whitelist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  added_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  pfp_url TEXT NOT NULL DEFAULT '',
  public_key TEXT,
  role TEXT NOT NULL DEFAULT 'staff'
    CHECK (role IN ('god', 'management', 'developer', 'staff', 'trial_staff', 'normal_user')),
  role_weight INT NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'banned', 'timeout')),
  timeout_until TIMESTAMPTZ,
  last_seen TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Separate private key backup table (strictly accessible only by owner auth.uid())
CREATE TABLE IF NOT EXISTS public.user_key_backups (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  encrypted_private_key TEXT NOT NULL,
  key_salt TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('dm', 'group')),
  name TEXT,
  description TEXT,
  pfp_url TEXT,
  last_message TEXT,
  last_message_time TIMESTAMPTZ,
  pinned_message_id UUID,
  slowmode_seconds INT NOT NULL DEFAULT 0,
  key_version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chat_participants (
  chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  group_role TEXT NOT NULL DEFAULT 'member'
    CHECK (group_role IN ('owner', 'admin', 'member')),
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  nickname TEXT,
  encrypted_chat_key TEXT,
  key_version INT NOT NULL DEFAULT 1,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, user_id)
);

-- Historical wrapped room keys per user & version (supports group key rotation + new devices)
CREATE TABLE IF NOT EXISTS public.chat_key_backups (
  chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key_version INT NOT NULL DEFAULT 1,
  encrypted_chat_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, user_id, key_version)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  media_url TEXT,
  is_disappearing BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  edited_at TIMESTAMPTZ,
  reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
  mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  assigned_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  assigned_to_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  target_role_weight INT NOT NULL DEFAULT 20,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'in_review', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.task_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Upgrade existing tables safely if already created without E2EE columns
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS public_key TEXT;
ALTER TABLE public.chats ADD COLUMN IF NOT EXISTS key_version INT NOT NULL DEFAULT 1;
ALTER TABLE public.chat_participants ADD COLUMN IF NOT EXISTS encrypted_chat_key TEXT;
ALTER TABLE public.chat_participants ADD COLUMN IF NOT EXISTS key_version INT NOT NULL DEFAULT 1;

-- ── 2. INDEXES ──────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_messages_chat_created ON public.messages (chat_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_participants_user ON public.chat_participants (user_id);
CREATE INDEX IF NOT EXISTS idx_chats_last_msg_time ON public.chats (last_message_time DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_tasks_role_weight ON public.tasks (target_role_weight, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_task_comments_task ON public.task_comments (task_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_key_backups_user ON public.chat_key_backups (chat_id, user_id, key_version);

-- ── 3. SECURITY DEFINER HELPERS (Prevent RLS recursion) ─────

CREATE OR REPLACE FUNCTION public.is_chat_member(p_chat_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.chat_participants
    WHERE chat_id = p_chat_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_chat_admin(p_chat_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.chat_participants
    WHERE chat_id = p_chat_id
      AND user_id = auth.uid()
      AND group_role IN ('owner', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_weight()
RETURNS INT
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT COALESCE((SELECT role_weight FROM public.users WHERE id = auth.uid()), 0);
$$;

CREATE OR REPLACE FUNCTION public.current_user_active()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT status = 'active' OR (status = 'timeout' AND timeout_until < now())
     FROM public.users WHERE id = auth.uid()),
    false
  );
$$;

-- ── 4. SCHEMA & TABLE GRANTS (Required by Postgres + PostgREST) ──

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

-- ── 5. ENABLE RLS & POLICIES ────────────────────────────────

ALTER TABLE public.whitelist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_key_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_key_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

-- Whitelist: admins (weight >= 80) can read/manage; public check goes via /api/auth/whitelist-check
DROP POLICY IF EXISTS "whitelist_admin_all" ON public.whitelist;
CREATE POLICY "whitelist_admin_all" ON public.whitelist
  FOR ALL USING (public.current_user_weight() >= 80);

-- Users: authenticated users can read directory; users can insert/update own profile safely; admins can update any
DROP POLICY IF EXISTS "users_select_auth" ON public.users;
CREATE POLICY "users_select_auth" ON public.users
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "users_insert_own" ON public.users;
CREATE POLICY "users_insert_own" ON public.users
  FOR INSERT WITH CHECK (
    auth.uid() = id
    AND role = 'staff'
    AND role_weight = 50
    AND status = 'active'
  );

DROP POLICY IF EXISTS "users_update_own_or_admin" ON public.users;
CREATE POLICY "users_update_own_or_admin" ON public.users
  FOR UPDATE USING (auth.uid() = id OR public.current_user_weight() >= 80);

-- User key backups: ONLY the owning user can read/write their encrypted private key backup
DROP POLICY IF EXISTS "user_key_backups_own" ON public.user_key_backups;
CREATE POLICY "user_key_backups_own" ON public.user_key_backups
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Prevent non-admins from escalating their own role/status via direct client update
CREATE OR REPLACE FUNCTION public.guard_user_role_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (auth.role() = 'authenticated') AND (public.current_user_weight() < 80) THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.role_weight IS DISTINCT FROM OLD.role_weight
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.timeout_until IS DISTINCT FROM OLD.timeout_until THEN
      RAISE EXCEPTION 'Only administrators can change role or account status';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_role_update ON public.users;
CREATE TRIGGER trg_guard_user_role_update
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_role_update();

-- Chats: members can read & update metadata
DROP POLICY IF EXISTS "chats_select_member" ON public.chats;
CREATE POLICY "chats_select_member" ON public.chats
  FOR SELECT USING (public.is_chat_member(id));

DROP POLICY IF EXISTS "chats_update_member" ON public.chats;
CREATE POLICY "chats_update_member" ON public.chats
  FOR UPDATE USING (public.is_chat_member(id));

-- Chat Participants: members can read; admins can manage; users can update own pin/nickname
DROP POLICY IF EXISTS "participants_select_member" ON public.chat_participants;
CREATE POLICY "participants_select_member" ON public.chat_participants
  FOR SELECT USING (public.is_chat_member(chat_id));

DROP POLICY IF EXISTS "participants_update_self_or_admin" ON public.chat_participants;
CREATE POLICY "participants_update_self_or_admin" ON public.chat_participants
  FOR UPDATE USING (user_id = auth.uid() OR public.is_chat_admin(chat_id));

DROP POLICY IF EXISTS "participants_insert_admin" ON public.chat_participants;
CREATE POLICY "participants_insert_admin" ON public.chat_participants
  FOR INSERT WITH CHECK (public.is_chat_admin(chat_id));

DROP POLICY IF EXISTS "participants_delete_self_or_admin" ON public.chat_participants;
CREATE POLICY "participants_delete_self_or_admin" ON public.chat_participants
  FOR DELETE USING (user_id = auth.uid() OR public.is_chat_admin(chat_id));

-- Chat key backups: members can read only their own wrapped historical keys
DROP POLICY IF EXISTS "chat_key_backups_select_own" ON public.chat_key_backups;
CREATE POLICY "chat_key_backups_select_own" ON public.chat_key_backups
  FOR SELECT USING (user_id = auth.uid() AND public.is_chat_member(chat_id));

-- Messages: members can read; active members can insert own messages; sender or chat admin can update (edit/delete)
DROP POLICY IF EXISTS "messages_select_member" ON public.messages;
CREATE POLICY "messages_select_member" ON public.messages
  FOR SELECT USING (public.is_chat_member(chat_id));

DROP POLICY IF EXISTS "messages_insert_member" ON public.messages;
CREATE POLICY "messages_insert_member" ON public.messages
  FOR INSERT WITH CHECK (
    public.is_chat_member(chat_id)
    AND sender_id = auth.uid()
    AND public.current_user_active()
  );

DROP POLICY IF EXISTS "messages_update_sender_or_admin" ON public.messages;
CREATE POLICY "messages_update_sender_or_admin" ON public.messages
  FOR UPDATE USING (
    public.is_chat_member(chat_id)
    AND (sender_id = auth.uid() OR public.is_chat_admin(chat_id))
  );

-- Tasks: visible if user weight >= target_role_weight (or assigned to user)
DROP POLICY IF EXISTS "tasks_select_role" ON public.tasks;
CREATE POLICY "tasks_select_role" ON public.tasks
  FOR SELECT USING (
    public.current_user_weight() >= 20
    AND (
      public.current_user_weight() >= target_role_weight
      OR assigned_to_user_id = auth.uid()
      OR assigned_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "tasks_insert_staff" ON public.tasks;
CREATE POLICY "tasks_insert_staff" ON public.tasks
  FOR INSERT WITH CHECK (
    public.current_user_weight() >= 20
    AND assigned_by = auth.uid()
  );

DROP POLICY IF EXISTS "tasks_update_visible" ON public.tasks;
CREATE POLICY "tasks_update_visible" ON public.tasks
  FOR UPDATE USING (
    assigned_by = auth.uid()
    OR assigned_to_user_id = auth.uid()
    OR public.current_user_weight() >= 80
  );

DROP POLICY IF EXISTS "tasks_delete_owner_or_higher" ON public.tasks;
CREATE POLICY "tasks_delete_owner_or_higher" ON public.tasks
  FOR DELETE USING (
    assigned_by = auth.uid()
    OR public.current_user_weight() >= 80
  );

-- Task Comments
DROP POLICY IF EXISTS "task_comments_select" ON public.task_comments;
CREATE POLICY "task_comments_select" ON public.task_comments
  FOR SELECT USING (public.current_user_weight() >= 20);

DROP POLICY IF EXISTS "task_comments_insert" ON public.task_comments;
CREATE POLICY "task_comments_insert" ON public.task_comments
  FOR INSERT WITH CHECK (
    public.current_user_weight() >= 20
    AND user_id = auth.uid()
  );

-- Feedback: users insert own; admins read all
DROP POLICY IF EXISTS "feedback_insert_own" ON public.feedback;
CREATE POLICY "feedback_insert_own" ON public.feedback
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "feedback_select_admin" ON public.feedback;
CREATE POLICY "feedback_select_admin" ON public.feedback
  FOR SELECT USING (public.current_user_weight() >= 80);

-- ── 6. RPCs FOR ATOMIC CHAT CREATION & E2EE KEY MANAGEMENT ──

CREATE OR REPLACE FUNCTION public.create_dm_chat(p_target_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_existing UUID;
  v_new_id UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_caller = p_target_user_id THEN
    RAISE EXCEPTION 'Cannot create DM with yourself';
  END IF;

  SELECT cp1.chat_id INTO v_existing
  FROM public.chat_participants cp1
  JOIN public.chat_participants cp2 ON cp1.chat_id = cp2.chat_id
  JOIN public.chats c ON c.id = cp1.chat_id
  WHERE c.type = 'dm'
    AND cp1.user_id = v_caller
    AND cp2.user_id = p_target_user_id
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  INSERT INTO public.chats (type, key_version) VALUES ('dm', 1) RETURNING id INTO v_new_id;
  INSERT INTO public.chat_participants (chat_id, user_id, group_role, key_version)
  VALUES
    (v_new_id, v_caller, 'member', 1),
    (v_new_id, p_target_user_id, 'member', 1);

  RETURN v_new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_group_chat(
  p_name TEXT,
  p_description TEXT DEFAULT NULL,
  p_member_ids UUID[] DEFAULT '{}'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_new_id UUID;
  v_member UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  INSERT INTO public.chats (type, name, description, key_version)
  VALUES ('group', trim(p_name), NULLIF(trim(COALESCE(p_description, '')), ''), 1)
  RETURNING id INTO v_new_id;

  INSERT INTO public.chat_participants (chat_id, user_id, group_role, key_version)
  VALUES (v_new_id, v_caller, 'owner', 1);

  FOREACH v_member IN ARRAY p_member_ids LOOP
    IF v_member <> v_caller THEN
      INSERT INTO public.chat_participants (chat_id, user_id, group_role, key_version)
      VALUES (v_new_id, v_member, 'member', 1)
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  RETURN v_new_id;
END;
$$;

-- Atomically distribute wrapped room keys (or rotate group key when p_rotate = true)
-- p_keys format: [{"user_id": "...", "encrypted_chat_key": "w1:..."}]
CREATE OR REPLACE FUNCTION public.distribute_chat_keys(
  p_chat_id UUID,
  p_keys JSONB,
  p_rotate BOOLEAN DEFAULT false
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_cur_ver INT;
  v_target_ver INT;
  v_item JSONB;
  v_uid UUID;
  v_key TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT public.is_chat_member(p_chat_id) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  -- Row lock prevents race conditions when two members provision a chat simultaneously
  SELECT key_version INTO v_cur_ver
  FROM public.chats
  WHERE id = p_chat_id
  FOR UPDATE;

  IF v_cur_ver IS NULL THEN
    RAISE EXCEPTION 'Chat not found';
  END IF;

  IF p_rotate THEN
    IF NOT public.is_chat_admin(p_chat_id) THEN
      RAISE EXCEPTION 'Only group admins can rotate encryption keys';
    END IF;
    v_target_ver := v_cur_ver + 1;
    UPDATE public.chats SET key_version = v_target_ver WHERE id = p_chat_id;
    UPDATE public.chat_participants
    SET encrypted_chat_key = NULL, key_version = v_target_ver
    WHERE chat_id = p_chat_id;
  ELSE
    v_target_ver := v_cur_ver;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_keys, '[]'::jsonb)) LOOP
    v_uid := (v_item->>'user_id')::UUID;
    v_key := v_item->>'encrypted_chat_key';

    IF v_uid IS NOT NULL AND v_key IS NOT NULL AND v_key <> '' THEN
      UPDATE public.chat_participants
      SET encrypted_chat_key = v_key,
          key_version = v_target_ver
      WHERE chat_id = p_chat_id
        AND user_id = v_uid
        AND (p_rotate OR encrypted_chat_key IS NULL OR key_version < v_target_ver);

      IF FOUND THEN
        INSERT INTO public.chat_key_backups (chat_id, user_id, key_version, encrypted_chat_key)
        VALUES (p_chat_id, v_uid, v_target_ver, v_key)
        ON CONFLICT (chat_id, user_id, key_version) DO UPDATE
        SET encrypted_chat_key = EXCLUDED.encrypted_chat_key;
      END IF;
    END IF;
  END LOOP;

  RETURN v_target_ver;
END;
$$;

-- Add a member to a group and optionally attach their wrapped room key
CREATE OR REPLACE FUNCTION public.add_group_member(
  p_chat_id UUID,
  p_user_id UUID,
  p_encrypted_chat_key TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cur_ver INT;
BEGIN
  IF NOT public.is_chat_admin(p_chat_id) THEN
    RAISE EXCEPTION 'Only group admins can add members';
  END IF;

  SELECT key_version INTO v_cur_ver
  FROM public.chats
  WHERE id = p_chat_id AND type = 'group'
  FOR UPDATE;

  IF v_cur_ver IS NULL THEN
    RAISE EXCEPTION 'Group not found';
  END IF;

  INSERT INTO public.chat_participants (chat_id, user_id, group_role, encrypted_chat_key, key_version)
  VALUES (p_chat_id, p_user_id, 'member', p_encrypted_chat_key, v_cur_ver)
  ON CONFLICT (chat_id, user_id) DO NOTHING;

  IF p_encrypted_chat_key IS NOT NULL AND p_encrypted_chat_key <> '' THEN
    INSERT INTO public.chat_key_backups (chat_id, user_id, key_version, encrypted_chat_key)
    VALUES (p_chat_id, p_user_id, v_cur_ver, p_encrypted_chat_key)
    ON CONFLICT (chat_id, user_id, key_version) DO NOTHING;
  END IF;
END;
$$;

-- Remove a member from a group and rotate the group key so they cannot decrypt future messages
CREATE OR REPLACE FUNCTION public.remove_group_member_and_rotate(
  p_chat_id UUID,
  p_user_id UUID,
  p_new_keys JSONB DEFAULT '[]'::jsonb
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_target_role TEXT;
  v_cur_ver INT;
  v_next_ver INT;
  v_item JSONB;
  v_uid UUID;
  v_key TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT (v_caller = p_user_id OR public.is_chat_admin(p_chat_id)) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT group_role INTO v_target_role
  FROM public.chat_participants
  WHERE chat_id = p_chat_id AND user_id = p_user_id;

  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Member not found in group';
  END IF;

  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'Group owner cannot be removed';
  END IF;

  IF v_target_role = 'admin' AND v_caller <> p_user_id THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.chat_participants
      WHERE chat_id = p_chat_id AND user_id = v_caller AND group_role = 'owner'
    ) THEN
      RAISE EXCEPTION 'Only group owner can remove an admin';
    END IF;
  END IF;

  SELECT key_version INTO v_cur_ver
  FROM public.chats
  WHERE id = p_chat_id AND type = 'group'
  FOR UPDATE;

  DELETE FROM public.chat_participants
  WHERE chat_id = p_chat_id AND user_id = p_user_id;

  -- If admin provided rotated keys for remaining members, advance key_version
  IF public.is_chat_admin(p_chat_id) AND jsonb_array_length(COALESCE(p_new_keys, '[]'::jsonb)) > 0 THEN
    v_next_ver := v_cur_ver + 1;
    UPDATE public.chats SET key_version = v_next_ver WHERE id = p_chat_id;
    UPDATE public.chat_participants
    SET encrypted_chat_key = NULL, key_version = v_next_ver
    WHERE chat_id = p_chat_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_new_keys) LOOP
      v_uid := (v_item->>'user_id')::UUID;
      v_key := v_item->>'encrypted_chat_key';
      IF v_uid IS NOT NULL AND v_key IS NOT NULL AND v_key <> '' THEN
        UPDATE public.chat_participants
        SET encrypted_chat_key = v_key, key_version = v_next_ver
        WHERE chat_id = p_chat_id AND user_id = v_uid;

        IF FOUND THEN
          INSERT INTO public.chat_key_backups (chat_id, user_id, key_version, encrypted_chat_key)
          VALUES (p_chat_id, v_uid, v_next_ver, v_key)
          ON CONFLICT (chat_id, user_id, key_version) DO UPDATE
          SET encrypted_chat_key = EXCLUDED.encrypted_chat_key;
        END IF;
      END IF;
    END LOOP;

    RETURN v_next_ver;
  END IF;

  RETURN v_cur_ver;
END;
$$;

-- Clear current user's wrapped keys when resetting forgotten PIN/keys so teammates re-share
CREATE OR REPLACE FUNCTION public.reset_my_participant_keys()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.chat_participants
  SET encrypted_chat_key = NULL
  WHERE user_id = auth.uid();
END;
$$;

-- ── 7. REALTIME PUBLICATION ─────────────────────────────────

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chats;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_participants;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.users;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.task_comments;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

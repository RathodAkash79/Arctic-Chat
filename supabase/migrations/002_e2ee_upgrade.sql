-- ============================================================
-- ARCTIC CHAT v2 — E2EE UPGRADE MIGRATION (run on existing v2 DB)
-- ============================================================

-- 1. Columns & Tables
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS public_key TEXT;
ALTER TABLE public.chats ADD COLUMN IF NOT EXISTS key_version INT NOT NULL DEFAULT 1;
ALTER TABLE public.chat_participants ADD COLUMN IF NOT EXISTS encrypted_chat_key TEXT;
ALTER TABLE public.chat_participants ADD COLUMN IF NOT EXISTS key_version INT NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS public.user_key_backups (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  encrypted_private_key TEXT NOT NULL,
  key_salt TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chat_key_backups (
  chat_id UUID NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key_version INT NOT NULL DEFAULT 1,
  encrypted_chat_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, user_id, key_version)
);

CREATE INDEX IF NOT EXISTS idx_chat_key_backups_user
  ON public.chat_key_backups (chat_id, user_id, key_version);

-- 2. Grants & RLS
GRANT ALL ON public.user_key_backups TO authenticated, service_role;
GRANT ALL ON public.chat_key_backups TO authenticated, service_role;

ALTER TABLE public.user_key_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_key_backups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_key_backups_own" ON public.user_key_backups;
CREATE POLICY "user_key_backups_own" ON public.user_key_backups
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "chat_key_backups_select_own" ON public.chat_key_backups;
CREATE POLICY "chat_key_backups_select_own" ON public.chat_key_backups
  FOR SELECT USING (user_id = auth.uid() AND public.is_chat_member(chat_id));

-- 3. E2EE Key Management RPCs
CREATE OR REPLACE FUNCTION public.distribute_chat_keys(
  p_chat_id UUID,
  p_keys JSONB,
  p_rotate BOOLEAN DEFAULT false
)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cur_ver INT;
  v_target_ver INT;
  v_item JSONB;
  v_uid UUID;
  v_key TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.is_chat_member(p_chat_id) THEN RAISE EXCEPTION 'Forbidden'; END IF;

  SELECT key_version INTO v_cur_ver FROM public.chats WHERE id = p_chat_id FOR UPDATE;
  IF v_cur_ver IS NULL THEN RAISE EXCEPTION 'Chat not found'; END IF;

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
      SET encrypted_chat_key = v_key, key_version = v_target_ver
      WHERE chat_id = p_chat_id AND user_id = v_uid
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

CREATE OR REPLACE FUNCTION public.add_group_member(
  p_chat_id UUID,
  p_user_id UUID,
  p_encrypted_chat_key TEXT DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cur_ver INT;
BEGIN
  IF NOT public.is_chat_admin(p_chat_id) THEN
    RAISE EXCEPTION 'Only group admins can add members';
  END IF;
  SELECT key_version INTO v_cur_ver FROM public.chats WHERE id = p_chat_id AND type = 'group' FOR UPDATE;
  IF v_cur_ver IS NULL THEN RAISE EXCEPTION 'Group not found'; END IF;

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

CREATE OR REPLACE FUNCTION public.remove_group_member_and_rotate(
  p_chat_id UUID,
  p_user_id UUID,
  p_new_keys JSONB DEFAULT '[]'::jsonb
)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_target_role TEXT;
  v_cur_ver INT;
  v_next_ver INT;
  v_item JSONB;
  v_uid UUID;
  v_key TEXT;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT (v_caller = p_user_id OR public.is_chat_admin(p_chat_id)) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT group_role INTO v_target_role
  FROM public.chat_participants
  WHERE chat_id = p_chat_id AND user_id = p_user_id;

  IF v_target_role IS NULL THEN RAISE EXCEPTION 'Member not found in group'; END IF;
  IF v_target_role = 'owner' THEN RAISE EXCEPTION 'Group owner cannot be removed'; END IF;
  IF v_target_role = 'admin' AND v_caller <> p_user_id THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.chat_participants
      WHERE chat_id = p_chat_id AND user_id = v_caller AND group_role = 'owner'
    ) THEN
      RAISE EXCEPTION 'Only group owner can remove an admin';
    END IF;
  END IF;

  SELECT key_version INTO v_cur_ver FROM public.chats WHERE id = p_chat_id AND type = 'group' FOR UPDATE;
  DELETE FROM public.chat_participants WHERE chat_id = p_chat_id AND user_id = p_user_id;

  IF public.is_chat_admin(p_chat_id) AND jsonb_array_length(COALESCE(p_new_keys, '[]'::jsonb)) > 0 THEN
    v_next_ver := v_cur_ver + 1;
    UPDATE public.chats SET key_version = v_next_ver WHERE id = p_chat_id;
    UPDATE public.chat_participants SET encrypted_chat_key = NULL, key_version = v_next_ver WHERE chat_id = p_chat_id;
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_new_keys) LOOP
      v_uid := (v_item->>'user_id')::UUID;
      v_key := v_item->>'encrypted_chat_key';
      IF v_uid IS NOT NULL AND v_key IS NOT NULL AND v_key <> '' THEN
        UPDATE public.chat_participants SET encrypted_chat_key = v_key, key_version = v_next_ver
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

CREATE OR REPLACE FUNCTION public.reset_my_participant_keys()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  UPDATE public.chat_participants SET encrypted_chat_key = NULL WHERE user_id = auth.uid();
END;
$$;

-- 4. Function Grants & Realtime
GRANT EXECUTE ON FUNCTION public.distribute_chat_keys(UUID, JSONB, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_group_member(UUID, UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_group_member_and_rotate(UUID, UUID, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reset_my_participant_keys() TO authenticated, service_role;

DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_participants; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.users; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

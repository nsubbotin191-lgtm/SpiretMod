-- SpiretMod security hardening phase 1
-- Applied to Supabase project adbrpjvdxkwbsgfolmiw.
-- Keep this migration in source control so new environments receive the same protections.

REVOKE UPDATE ON TABLE public.profiles FROM authenticated;
GRANT UPDATE (username, display_name, avatar_url, banner_url, profile_background,
              privacy_last_seen, privacy_messages, last_seen_at)
ON TABLE public.profiles TO authenticated;
REVOKE SELECT (privacy_last_seen, privacy_messages)
ON TABLE public.profiles FROM authenticated;

CREATE OR REPLACE FUNCTION public.set_my_last_seen()
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_seen timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles SET last_seen_at = v_seen WHERE id = auth.uid();
  RETURN v_seen;
END;
$$;
REVOKE ALL ON FUNCTION public.set_my_last_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_last_seen() TO authenticated;

-- Backward-compatible presence writes: old clients may still issue a direct
-- self-update, but the database always replaces the supplied value with now().
CREATE OR REPLACE FUNCTION private.protect_profile_last_seen_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $
BEGIN
  IF NEW.last_seen_at IS DISTINCT FROM OLD.last_seen_at THEN
    NEW.last_seen_at := now();
  END IF;
  RETURN NEW;
END;
$;
DROP TRIGGER IF EXISTS protect_profile_last_seen_before_update ON public.profiles;
CREATE TRIGGER protect_profile_last_seen_before_update
BEFORE UPDATE OF last_seen_at ON public.profiles
FOR EACH ROW EXECUTE FUNCTION private.protect_profile_last_seen_update();

CREATE OR REPLACE FUNCTION private.protect_message_receipt_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.message_id IS DISTINCT FROM OLD.message_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Receipt identity is immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.delivered_at IS NOT NULL THEN
    NEW.delivered_at := OLD.delivered_at;
  ELSIF NEW.delivered_at IS NOT NULL OR NEW.read_at IS NOT NULL THEN
    NEW.delivered_at := now();
  END IF;
  IF OLD.read_at IS NOT NULL THEN
    NEW.read_at := OLD.read_at;
  ELSIF NEW.read_at IS NOT NULL THEN
    NEW.read_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_message_receipt_update_before_update ON public.message_receipts;
CREATE TRIGGER protect_message_receipt_update_before_update
BEFORE UPDATE ON public.message_receipts
FOR EACH ROW EXECUTE FUNCTION private.protect_message_receipt_update();

CREATE OR REPLACE FUNCTION public.manage_spiret_member(
  p_conversation_id uuid, p_user_id uuid, p_role text DEFAULT NULL,
  p_can_send_messages boolean DEFAULT NULL, p_can_add_members boolean DEFAULT NULL,
  p_can_pin_messages boolean DEFAULT NULL, p_remove boolean DEFAULT false
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_actor_role text; v_target_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT cm.role INTO v_actor_role FROM public.conversation_members cm
   WHERE cm.conversation_id = p_conversation_id AND cm.user_id = auth.uid();
  IF v_actor_role IS NULL OR v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only room owner or admin can manage members' USING ERRCODE = '42501';
  END IF;
  SELECT cm.role INTO v_target_role FROM public.conversation_members cm
   WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_user_id;
  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'Owner cannot be changed' USING ERRCODE = '42501';
  END IF;
  IF v_actor_role = 'admin' AND v_target_role = 'admin' THEN
    RAISE EXCEPTION 'Only owner can manage admins' USING ERRCODE = '42501';
  END IF;
  IF p_remove THEN
    DELETE FROM public.conversation_members
     WHERE conversation_id = p_conversation_id AND user_id = p_user_id;
    RETURN true;
  END IF;
  IF p_role IS NOT NULL THEN
    IF p_role NOT IN ('admin', 'moderator', 'member') THEN
      RAISE EXCEPTION 'Invalid role' USING ERRCODE = '22023';
    END IF;
    IF v_actor_role <> 'owner' AND p_role = 'admin' THEN
      RAISE EXCEPTION 'Only owner can appoint admins' USING ERRCODE = '42501';
    END IF;
  END IF;
  UPDATE public.conversation_members
     SET role = coalesce(p_role, role),
         can_send_messages = coalesce(p_can_send_messages, can_send_messages),
         can_add_members = coalesce(p_can_add_members, can_add_members),
         can_pin_messages = coalesce(p_can_pin_messages, can_pin_messages)
   WHERE conversation_id = p_conversation_id AND user_id = p_user_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.manage_spiret_member(uuid, uuid, text, boolean, boolean, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_spiret_member(uuid, uuid, text, boolean, boolean, boolean, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_spiret_invite(p_conversation_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_uid uuid := auth.uid(); v_role text; v_can_add boolean; v_token uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Нужно войти в аккаунт' USING ERRCODE = '42501';
  END IF;
  SELECT cm.role, cm.can_add_members INTO v_role, v_can_add
    FROM public.conversation_members cm
    JOIN public.conversations c ON c.id = cm.conversation_id
   WHERE cm.conversation_id = p_conversation_id AND cm.user_id = v_uid
     AND c.is_group = true AND c.is_channel = false;
  IF v_role IS NULL OR NOT (v_role IN ('owner', 'admin') OR coalesce(v_can_add, false)) THEN
    RAISE EXCEPTION 'Нет разрешения создавать приглашения' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.spiret_room_invites(conversation_id, created_by, revoked_at)
  VALUES (p_conversation_id, v_uid, NULL)
  ON CONFLICT (conversation_id) DO UPDATE
     SET token = gen_random_uuid(), created_by = EXCLUDED.created_by,
         created_at = now(), revoked_at = NULL
  RETURNING token INTO v_token;
  RETURN v_token;
END;
$$;
REVOKE ALL ON FUNCTION public.create_spiret_invite(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_spiret_invite_code(p_conversation_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_token uuid; v_code text;
BEGIN
  v_token := public.create_spiret_invite(p_conversation_id);
  LOOP
    v_code := encode(extensions.gen_random_bytes(12), 'hex');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.spiret_room_invites WHERE short_code = v_code);
  END LOOP;
  UPDATE public.spiret_room_invites SET short_code = v_code WHERE token = v_token;
  RETURN v_code;
END;
$$;
REVOKE ALL ON FUNCTION public.create_spiret_invite_code(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_spiret_invite_code(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_spiret_invite(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.join_spiret_invite(uuid) FROM PUBLIC, anon, authenticated;

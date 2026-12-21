-- Keep the exposed RPC invoker-only. The narrowly scoped helper lives in
-- the non-exposed private schema and performs the authenticated atomic claim.
CREATE OR REPLACE FUNCTION private.claim_spiret_e2ee_prekey(p_device_id uuid)
RETURNS TABLE(device_id uuid, prekey_id integer, public_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.spiret_e2ee_devices target
    JOIN public.conversation_members peer ON peer.user_id = target.user_id
    JOIN public.conversation_members mine ON mine.conversation_id = peer.conversation_id
    JOIN public.conversations c ON c.id = mine.conversation_id
    WHERE target.id = p_device_id AND target.revoked_at IS NULL
      AND mine.user_id = v_uid AND COALESCE(c.is_channel, false) = false
  ) THEN
    RAISE EXCEPTION 'Device is not available in a shared encrypted conversation'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH candidate AS (
    SELECT p.device_id, p.prekey_id
    FROM public.spiret_e2ee_one_time_prekeys p
    WHERE p.device_id = p_device_id AND p.claimed_at IS NULL
    ORDER BY p.prekey_id LIMIT 1 FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.spiret_e2ee_one_time_prekeys p SET claimed_at = now()
    FROM candidate c
    WHERE p.device_id = c.device_id AND p.prekey_id = c.prekey_id
    RETURNING p.device_id, p.prekey_id, p.public_key
  )
  SELECT claimed.device_id, claimed.prekey_id, claimed.public_key FROM claimed;
END;
$$;
REVOKE ALL ON FUNCTION private.claim_spiret_e2ee_prekey(uuid) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.claim_spiret_e2ee_prekey(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_spiret_e2ee_prekey(p_device_id uuid)
RETURNS TABLE(device_id uuid, prekey_id integer, public_key text)
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  SELECT * FROM private.claim_spiret_e2ee_prekey(p_device_id);
$$;
REVOKE ALL ON FUNCTION public.claim_spiret_e2ee_prekey(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_spiret_e2ee_prekey(uuid) TO authenticated;

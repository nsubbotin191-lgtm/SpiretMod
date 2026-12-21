-- SpiretMod E2EE device registry and versioned message envelopes.
-- Additive only: legacy messages and the existing message send path remain unchanged.

CREATE TABLE IF NOT EXISTS public.spiret_e2ee_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_label text NOT NULL DEFAULT 'Устройство',
  platform text NOT NULL CHECK (platform IN ('web', 'android', 'ios', 'desktop')),
  registration_id integer NOT NULL CHECK (registration_id > 0),
  identity_public_key text NOT NULL CHECK (char_length(identity_public_key) BETWEEN 32 AND 512),
  signed_prekey_id integer NOT NULL CHECK (signed_prekey_id > 0),
  signed_prekey_public text NOT NULL CHECK (char_length(signed_prekey_public) BETWEEN 32 AND 512),
  signed_prekey_signature text NOT NULL CHECK (char_length(signed_prekey_signature) BETWEEN 32 AND 1024),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT spiret_e2ee_device_label_length CHECK (char_length(device_label) BETWEEN 1 AND 80)
);

CREATE INDEX IF NOT EXISTS spiret_e2ee_devices_user_active_idx
  ON public.spiret_e2ee_devices(user_id, created_at)
  WHERE revoked_at IS NULL;

ALTER TABLE public.spiret_e2ee_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.spiret_e2ee_devices FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.spiret_e2ee_devices TO authenticated;

DROP POLICY IF EXISTS "Users can view own and chat peers E2EE devices" ON public.spiret_e2ee_devices;
CREATE POLICY "Users can view own and chat peers E2EE devices"
ON public.spiret_e2ee_devices FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1
    FROM public.conversation_members mine
    JOIN public.conversation_members peer
      ON peer.conversation_id = mine.conversation_id
    JOIN public.conversations c
      ON c.id = mine.conversation_id
    WHERE mine.user_id = (SELECT auth.uid())
      AND peer.user_id = spiret_e2ee_devices.user_id
      AND COALESCE(c.is_channel, false) = false
  )
);

DROP POLICY IF EXISTS "Users can register own E2EE devices" ON public.spiret_e2ee_devices;
CREATE POLICY "Users can register own E2EE devices"
ON public.spiret_e2ee_devices FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can update own E2EE devices" ON public.spiret_e2ee_devices;
CREATE POLICY "Users can update own E2EE devices"
ON public.spiret_e2ee_devices FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION private.guard_spiret_e2ee_device_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.identity_public_key IS DISTINCT FROM OLD.identity_public_key
     OR NEW.registration_id IS DISTINCT FROM OLD.registration_id
     OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'E2EE device identity is immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'A revoked E2EE device cannot be reactivated' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_spiret_e2ee_device_identity_before_update ON public.spiret_e2ee_devices;
CREATE TRIGGER guard_spiret_e2ee_device_identity_before_update
BEFORE UPDATE ON public.spiret_e2ee_devices
FOR EACH ROW EXECUTE FUNCTION private.guard_spiret_e2ee_device_identity();

CREATE TABLE IF NOT EXISTS public.spiret_e2ee_one_time_prekeys (
  device_id uuid NOT NULL REFERENCES public.spiret_e2ee_devices(id) ON DELETE CASCADE,
  prekey_id integer NOT NULL CHECK (prekey_id > 0),
  public_key text NOT NULL CHECK (char_length(public_key) BETWEEN 32 AND 512),
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  PRIMARY KEY (device_id, prekey_id)
);

CREATE INDEX IF NOT EXISTS spiret_e2ee_one_time_prekeys_available_idx
  ON public.spiret_e2ee_one_time_prekeys(device_id, prekey_id)
  WHERE claimed_at IS NULL;

ALTER TABLE public.spiret_e2ee_one_time_prekeys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.spiret_e2ee_one_time_prekeys FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.spiret_e2ee_one_time_prekeys TO authenticated;

DROP POLICY IF EXISTS "Users can view own E2EE prekeys" ON public.spiret_e2ee_one_time_prekeys;
CREATE POLICY "Users can view own E2EE prekeys"
ON public.spiret_e2ee_one_time_prekeys FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.spiret_e2ee_devices d
    WHERE d.id = spiret_e2ee_one_time_prekeys.device_id
      AND d.user_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "Users can publish own E2EE prekeys" ON public.spiret_e2ee_one_time_prekeys;
CREATE POLICY "Users can publish own E2EE prekeys"
ON public.spiret_e2ee_one_time_prekeys FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.spiret_e2ee_devices d
    WHERE d.id = spiret_e2ee_one_time_prekeys.device_id
      AND d.user_id = (SELECT auth.uid())
      AND d.revoked_at IS NULL
  )
);

DROP POLICY IF EXISTS "Users can delete own E2EE prekeys" ON public.spiret_e2ee_one_time_prekeys;
CREATE POLICY "Users can delete own E2EE prekeys"
ON public.spiret_e2ee_one_time_prekeys FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.spiret_e2ee_devices d
    WHERE d.id = spiret_e2ee_one_time_prekeys.device_id
      AND d.user_id = (SELECT auth.uid())
  )
);

CREATE OR REPLACE FUNCTION public.claim_spiret_e2ee_prekey(p_device_id uuid)
RETURNS TABLE(device_id uuid, prekey_id integer, public_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.spiret_e2ee_devices target
    JOIN public.conversation_members peer
      ON peer.user_id = target.user_id
    JOIN public.conversation_members mine
      ON mine.conversation_id = peer.conversation_id
    JOIN public.conversations c
      ON c.id = mine.conversation_id
    WHERE target.id = p_device_id
      AND target.revoked_at IS NULL
      AND mine.user_id = v_uid
      AND COALESCE(c.is_channel, false) = false
  ) THEN
    RAISE EXCEPTION 'Device is not available in a shared encrypted conversation'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH candidate AS (
    SELECT p.device_id, p.prekey_id
    FROM public.spiret_e2ee_one_time_prekeys p
    WHERE p.device_id = p_device_id
      AND p.claimed_at IS NULL
    ORDER BY p.prekey_id
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.spiret_e2ee_one_time_prekeys p
       SET claimed_at = now()
      FROM candidate c
     WHERE p.device_id = c.device_id
       AND p.prekey_id = c.prekey_id
    RETURNING p.device_id, p.prekey_id, p.public_key
  )
  SELECT claimed.device_id, claimed.prekey_id, claimed.public_key
  FROM claimed;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_spiret_e2ee_prekey(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_spiret_e2ee_prekey(uuid) TO authenticated;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS encryption_version smallint,
  ADD COLUMN IF NOT EXISTS encrypted_payload jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'messages_encryption_envelope_consistent'
      AND conrelid = 'public.messages'::regclass
  ) THEN
    ALTER TABLE public.messages
      ADD CONSTRAINT messages_encryption_envelope_consistent
      CHECK (
        (encryption_version IS NULL AND encrypted_payload IS NULL)
        OR (
          encryption_version > 0
          AND encrypted_payload IS NOT NULL
          AND jsonb_typeof(encrypted_payload) = 'object'
          AND content = ''
        )
      );
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS messages_encrypted_conversation_idx
  ON public.messages(conversation_id, created_at)
  WHERE encryption_version IS NOT NULL;

COMMENT ON TABLE public.spiret_e2ee_devices IS
  'Public per-device E2EE identity and signed-prekey material only. Private keys must never be stored here.';
COMMENT ON TABLE public.spiret_e2ee_one_time_prekeys IS
  'Public one-time prekeys. Authenticated peers claim one atomically through claim_spiret_e2ee_prekey().';
COMMENT ON COLUMN public.messages.encrypted_payload IS
  'Versioned client-generated E2EE envelope. Plaintext legacy messages keep both encryption columns NULL.';

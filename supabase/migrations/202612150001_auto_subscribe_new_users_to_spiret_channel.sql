-- Automatically subscribe every newly registered SpiretMod account to the official SPIRET channel.
-- Also backfill existing accounts so the channel appears consistently for everyone.

CREATE OR REPLACE FUNCTION public.auto_join_spiret_channel_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_channel_id uuid;
BEGIN
  SELECT c.id
    INTO v_channel_id
    FROM public.conversations AS c
   WHERE c.is_channel IS TRUE
     AND lower(btrim(c.title)) = 'spiret'
   ORDER BY c.created_at ASC, c.id ASC
   LIMIT 1;

  IF v_channel_id IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.conversation_members (conversation_id, user_id, role)
  VALUES (v_channel_id, NEW.id, 'member')
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.auto_join_spiret_channel_on_signup() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_auto_join_spiret ON auth.users;
CREATE TRIGGER on_auth_user_auto_join_spiret
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.auto_join_spiret_channel_on_signup();

-- Backfill all accounts that existed before this migration.
DO $$
DECLARE
  v_channel_id uuid;
BEGIN
  SELECT c.id
    INTO v_channel_id
    FROM public.conversations AS c
   WHERE c.is_channel IS TRUE
     AND lower(btrim(c.title)) = 'spiret'
   ORDER BY c.created_at ASC, c.id ASC
   LIMIT 1;

  IF v_channel_id IS NOT NULL THEN
    INSERT INTO public.conversation_members (conversation_id, user_id, role)
    SELECT v_channel_id, u.id, 'member'
      FROM auth.users AS u
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
  END IF;
END;
$$;

-- Make the envelope constraint NULL-safe: SQL CHECK accepts UNKNOWN,
-- so an explicit IS NOT NULL guard is required for the encrypted branch.
ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_encryption_envelope_consistent;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_encryption_envelope_consistent
  CHECK (
    (encryption_version IS NULL AND encrypted_payload IS NULL)
    OR (
      encryption_version IS NOT NULL
      AND encryption_version > 0
      AND encrypted_payload IS NOT NULL
      AND jsonb_typeof(encrypted_payload) = 'object'
      AND content = ''
    )
  );

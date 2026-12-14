-- Allow authenticated users to read their own not-yet-attached profile media.
-- This is needed to verify uploaded avatar/banner images before writing their paths
-- to profiles. Other users still read profile media only through the referenced-media policy.

DROP POLICY IF EXISTS "Users read own pending Spiret profile media" ON storage.objects;

CREATE POLICY "Users read own pending Spiret profile media"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'spiret-media'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND (storage.foldername(name))[2] = 'profile'
);

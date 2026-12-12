-- Atomic security migration consolidating the three previously standalone,
-- unapplied migrations. Archived source copies are under supabase/archive/.
-- Apply as one transaction so policy and ACL changes cannot be partially
-- deployed.

BEGIN;

-- 1. Comment RLS policies: public submissions remain pending/unpublished,
-- must target a published post, and replies must point to an approved,
-- published parent on the same post.
ALTER TABLE public.blog_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public to insert comments"
  ON public.blog_comments;

CREATE POLICY "Allow public to insert pending comments"
  ON public.blog_comments
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    is_approved IS FALSE
    AND is_published IS FALSE
    AND EXISTS (
      SELECT 1
      FROM public.blog_posts AS post
      WHERE post.id = blog_comments.blog_id
        AND post.status = 'published'
    )
    AND (
      parent_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.blog_comments AS parent
        WHERE parent.id = blog_comments.parent_id
          AND parent.blog_id = blog_comments.blog_id
          AND parent.is_approved IS TRUE
          AND parent.is_published IS TRUE
      )
    )
  );

DROP POLICY IF EXISTS "Allow public to read published comments"
  ON public.blog_comments;

CREATE POLICY "Allow public to read approved published comments"
  ON public.blog_comments
  FOR SELECT
  TO anon, authenticated
  USING (is_approved IS TRUE AND is_published IS TRUE);

-- 2. Least-privilege comment grants. The public submission route inserts the
-- seven listed fields without requesting a returned row. Parent validation
-- needs SELECT on the four fields below. service_role and postgres are not
-- revoked from or otherwise modified by these statements.
REVOKE ALL PRIVILEGES ON TABLE public.blog_comments FROM anon, authenticated;
REVOKE MAINTAIN ON TABLE public.blog_comments FROM anon, authenticated;
REVOKE ALL PRIVILEGES (email) ON TABLE public.blog_comments
  FROM anon, authenticated;

GRANT INSERT (
  blog_id,
  parent_id,
  name,
  email,
  message,
  is_approved,
  is_published
) ON TABLE public.blog_comments TO anon, authenticated;

GRANT SELECT (
  id,
  blog_id,
  is_approved,
  is_published
) ON TABLE public.blog_comments TO anon, authenticated;

-- UUID/default-generated ids need no sequence grant. If id uses a serial or
-- identity sequence, USAGE permits the insert default's nextval call.
DO $migration$
DECLARE
  comment_id_sequence text;
BEGIN
  comment_id_sequence := pg_get_serial_sequence('public.blog_comments', 'id');
  IF comment_id_sequence IS NOT NULL THEN
    EXECUTE format(
      'GRANT USAGE ON SEQUENCE %s TO anon, authenticated',
      comment_id_sequence::regclass
    );
  END IF;
END
$migration$;

-- 3. Public post reads. Production audit confirmed blog_posts RLS is already
-- enabled. Replace only the named public policy; preserve the existing
-- "Content managers can manage blog posts" policy and all table privileges.

DROP POLICY IF EXISTS "Anyone can read blog posts"
  ON public.blog_posts;

CREATE POLICY "Anyone can read blog posts"
  ON public.blog_posts
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

NOTIFY pgrst, 'reload schema';

COMMIT;

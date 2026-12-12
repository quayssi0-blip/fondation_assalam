-- Least-privilege grants for the public blog comment flow.
--
-- The browser submits through POST /api/blog-comments using the anon key.
-- Public blog retrieval and moderation use the server-side service-role key.
-- The INSERT policy from 20261211000000 validates the post and reply parent;
-- its parent subquery needs SELECT on these four columns. No public SELECT
-- grant is needed for displaying comments, and email is never selectable.
--
-- This migration intentionally leaves service_role and the postgres owner
-- untouched. PostgreSQL table REVOKE ALL includes SELECT/INSERT/UPDATE/DELETE,
-- TRUNCATE, REFERENCES, and TRIGGER. MAINTAIN is included where supported.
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

-- Needed so the INSERT policy can validate a reply's parent row. The public
-- roles can therefore select these four fields for approved/published rows
-- allowed by the SELECT policy, but cannot select message, name, or email.
-- Public display retrieval still goes through the service-role API path.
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

NOTIFY pgrst, 'reload schema';

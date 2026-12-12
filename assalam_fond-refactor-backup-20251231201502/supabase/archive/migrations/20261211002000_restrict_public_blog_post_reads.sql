-- Public blog reads must not expose drafts or other unpublished posts.
-- Preserve the existing "Content managers can manage blog posts" policy.
-- Table privileges are unchanged by this policy-only migration.

DROP POLICY IF EXISTS "Anyone can read blog posts"
  ON public.blog_posts;

CREATE POLICY "Anyone can read blog posts"
  ON public.blog_posts
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

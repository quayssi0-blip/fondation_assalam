-- Public comments must remain unapproved and unpublished until moderated.
-- The deployed blog_comments schema uses booleans, not a status column.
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

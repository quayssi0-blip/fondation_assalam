-- Older BlogForm saves could leave tags as a JSON scalar string. Normalize
-- those rows to the JSON array shape expected by the current form.
UPDATE public.blog_posts AS post
SET tags = COALESCE(
  (
    SELECT jsonb_agg(to_jsonb(btrim(split_tag)))
    FROM regexp_split_to_table(post.tags #>> '{}', '[,،]') AS tags(split_tag)
    WHERE btrim(split_tag) <> ''
  ),
  '[]'::jsonb
)
WHERE jsonb_typeof(post.tags) = 'string';

CREATE OR REPLACE FUNCTION public.save_blog_post_with_translations(
  p_blog_id uuid,
  p_blog_data jsonb,
  p_translations jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  saved_post public.blog_posts%ROWTYPE;
  translation jsonb;
  translation_blocks jsonb;
BEGIN
  IF p_blog_id IS NULL THEN
    INSERT INTO public.blog_posts (
      title,
      slug,
      excerpt,
      content,
      category,
      status,
      share_on_social,
      views,
      image,
      published_at,
      tags,
      content_blocks
    ) VALUES (
      p_blog_data->>'title',
      p_blog_data->>'slug',
      p_blog_data->>'excerpt',
      p_blog_data->>'content',
      p_blog_data->>'category',
      COALESCE(p_blog_data->>'status', 'draft'),
      COALESCE((p_blog_data->>'share_on_social')::boolean, false),
      COALESCE((p_blog_data->>'views')::integer, 0),
      p_blog_data->>'image',
      NULLIF(p_blog_data->>'published_at', '')::timestamptz,
      COALESCE(p_blog_data->'tags', '[]'::jsonb),
      p_blog_data->'content_blocks'
    )
    RETURNING * INTO saved_post;
  ELSE
    UPDATE public.blog_posts
    SET
      title = p_blog_data->>'title',
      slug = p_blog_data->>'slug',
      excerpt = p_blog_data->>'excerpt',
      content = p_blog_data->>'content',
      category = p_blog_data->>'category',
      status = p_blog_data->>'status',
      share_on_social = COALESCE((p_blog_data->>'share_on_social')::boolean, false),
      image = p_blog_data->>'image',
      published_at = NULLIF(p_blog_data->>'published_at', '')::timestamptz,
      tags = COALESCE(p_blog_data->'tags', '[]'::jsonb),
      content_blocks = p_blog_data->'content_blocks'
    WHERE id = p_blog_id
    RETURNING * INTO saved_post;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Blog post not found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  FOR translation IN
    SELECT value FROM jsonb_array_elements(COALESCE(p_translations, '[]'::jsonb))
  LOOP
    translation_blocks := COALESCE(translation->'content_blocks', '[]'::jsonb);

    IF COALESCE(translation->>'title', '') = ''
      AND COALESCE(translation->>'excerpt', '') = ''
      AND COALESCE(translation->>'content', '') = ''
      AND jsonb_array_length(translation_blocks) = 0
    THEN
      DELETE FROM public.blogs_translation
      WHERE blog_id = saved_post.id
        AND lang = translation->>'lang';
    ELSE
      INSERT INTO public.blogs_translation (
        blog_id,
        lang,
        title,
        excerpt,
        content,
        content_blocks
      ) VALUES (
        saved_post.id,
        translation->>'lang',
        translation->>'title',
        translation->>'excerpt',
        translation->>'content',
        translation_blocks
      )
      ON CONFLICT (blog_id, lang) DO UPDATE SET
        title = EXCLUDED.title,
        excerpt = EXCLUDED.excerpt,
        content = EXCLUDED.content,
        content_blocks = EXCLUDED.content_blocks;
    END IF;
  END LOOP;

  RETURN to_jsonb(saved_post);
END;
$$;

REVOKE ALL ON FUNCTION public.save_blog_post_with_translations(uuid, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_blog_post_with_translations(uuid, jsonb, jsonb)
  TO service_role;

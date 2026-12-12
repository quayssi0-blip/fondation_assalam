CREATE TABLE IF NOT EXISTS public.blogs_translation (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    blog_id UUID NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
    lang VARCHAR(2) NOT NULL CHECK (lang IN ('en', 'ar')),
    title TEXT,
    excerpt TEXT,
    content TEXT,
    content_blocks JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE(blog_id, lang)
);

ALTER TABLE public.blog_posts
    ADD COLUMN IF NOT EXISTS content_blocks JSONB;

ALTER TABLE public.blogs_translation
    ADD COLUMN IF NOT EXISTS content_blocks JSONB;

CREATE INDEX IF NOT EXISTS idx_blogs_translation_blog_id
    ON public.blogs_translation(blog_id);

CREATE INDEX IF NOT EXISTS idx_blogs_translation_lang
    ON public.blogs_translation(lang);

ALTER TABLE public.blogs_translation ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'blogs_translation'
          AND policyname = 'Authenticated users manage blog translations'
    ) THEN
        CREATE POLICY "Authenticated users manage blog translations"
            ON public.blogs_translation
            FOR ALL TO authenticated
            USING (true)
            WITH CHECK (true);
    END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = TIMEZONE('utc'::text, NOW());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_blogs_translation_updated_at
    ON public.blogs_translation;

CREATE TRIGGER update_blogs_translation_updated_at
    BEFORE UPDATE ON public.blogs_translation
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.blog_content_to_blocks(source_content TEXT)
RETURNS JSONB
LANGUAGE SQL
IMMUTABLE
AS $$
    WITH html_text AS (
        SELECT regexp_replace(
            regexp_replace(
                regexp_replace(
                    COALESCE(source_content, ''),
                    '<br\s*/?>',
                    E'\n',
                    'gi'
                ),
                '<li[^>]*>',
                E'\n• ',
                'gi'
            ),
            '</(p|div|section|h[1-6]|blockquote|li)>',
            E'\n\n',
            'gi'
        ) AS value
    ),
    plain_text AS (
        SELECT regexp_replace(value, '<[^>]*>', '', 'g') AS value
        FROM html_text
    ),
    decoded_text AS (
        SELECT replace(
            replace(
                replace(
                    replace(
                        replace(
                            replace(value, '&nbsp;', ' '),
                            '&lt;',
                            '<'
                        ),
                        '&gt;',
                        '>'
                    ),
                    '&quot;',
                    '"'
                ),
                '&#39;',
                chr(39)
            ),
            '&amp;',
            '&'
        ) AS value
        FROM plain_text
    ),
    paragraphs AS (
        SELECT parts.ordinal AS position,
               btrim(parts.paragraph) AS text
        FROM decoded_text
        CROSS JOIN LATERAL
             regexp_split_to_table(value, E'\n[[:space:]]*\n+') WITH ORDINALITY
                 AS parts(paragraph, ordinal)
        WHERE btrim(parts.paragraph) <> ''
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id',
                'legacy-' || position,
                'type',
                'paragraph',
                'text',
                text
            )
            ORDER BY position
        ),
        '[]'::jsonb
    )
    FROM paragraphs;
$$;

UPDATE public.blog_posts
SET content_blocks = public.blog_content_to_blocks(content)
WHERE content_blocks IS NULL;

UPDATE public.blogs_translation
SET content_blocks = public.blog_content_to_blocks(content)
WHERE content_blocks IS NULL;

DROP FUNCTION public.blog_content_to_blocks(TEXT);

NOTIFY pgrst, 'reload schema';

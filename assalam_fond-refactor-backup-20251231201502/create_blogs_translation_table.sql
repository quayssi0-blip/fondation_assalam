-- Create the blogs_translation table for multilingual blog posts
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

ALTER TABLE public.blog_comments
    ADD COLUMN IF NOT EXISTS parent_id UUID
    REFERENCES public.blog_comments(id) ON DELETE CASCADE;

NOTIFY pgrst, 'reload schema';

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_blogs_translation_blog_id ON public.blogs_translation(blog_id);
CREATE INDEX IF NOT EXISTS idx_blogs_translation_lang ON public.blogs_translation(lang);

-- Enable Row Level Security (RLS)
ALTER TABLE public.blogs_translation ENABLE ROW LEVEL SECURITY;

-- Create a policy for authenticated users (admins) only if it does not exist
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

-- Create updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = TIMEZONE('utc'::text, NOW());
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_blogs_translation_updated_at
    ON public.blogs_translation;

CREATE TRIGGER update_blogs_translation_updated_at
    BEFORE UPDATE ON public.blogs_translation
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Keep the project translation schema aligned with fields edited in the admin.
ALTER TABLE public.project_translations
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS goals jsonb NOT NULL DEFAULT '[]'::jsonb;


-- Use one canonical value for active projects throughout the app and database.
UPDATE public.projects
SET status = 'published'
WHERE lower(btrim(status)) = 'actif';

ALTER TABLE public.projects
  ALTER COLUMN status SET DEFAULT 'published';

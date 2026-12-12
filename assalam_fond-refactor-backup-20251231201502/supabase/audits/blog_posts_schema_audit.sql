-- Read-only inventory of columns used by Blog Management.
-- Run this in the Supabase SQL editor to compare the deployed schema with the
-- fields read or written by the application. It does not change database data.

WITH expected(table_name, column_name) AS (
  VALUES
    ('blog_posts', 'id'),
    ('blog_posts', 'slug'),
    ('blog_posts', 'title'),
    ('blog_posts', 'excerpt'),
    ('blog_posts', 'content'),
    ('blog_posts', 'category'),
    ('blog_posts', 'status'),
    ('blog_posts', 'share_on_social'),
    ('blog_posts', 'published_at'),
    ('blog_posts', 'tags'),
    ('blog_posts', 'image'),
    ('blog_posts', 'views'),
    ('blog_posts', 'content_blocks'),
    ('blog_posts', 'created_at'),
    ('blog_posts', 'updated_at'),
    ('blogs_translation', 'id'),
    ('blogs_translation', 'blog_id'),
    ('blogs_translation', 'lang'),
    ('blogs_translation', 'title'),
    ('blogs_translation', 'excerpt'),
    ('blogs_translation', 'content'),
    ('blogs_translation', 'content_blocks'),
    ('blogs_translation', 'created_at'),
    ('blogs_translation', 'updated_at')
)
SELECT
  expected.table_name,
  expected.column_name,
  actual.data_type,
  actual.udt_name,
  actual.is_nullable,
  actual.column_default,
  actual.column_name IS NULL AS missing
FROM expected
LEFT JOIN information_schema.columns AS actual
  ON actual.table_schema = 'public'
 AND actual.table_name = expected.table_name
 AND actual.column_name = expected.column_name
ORDER BY expected.table_name, expected.column_name;

-- The translation upsert depends on a unique constraint over (blog_id, lang).
SELECT
  constraint_name,
  constraint_type,
  pg_get_constraintdef(constraint_row.oid) AS definition
FROM pg_constraint AS constraint_row
JOIN pg_class AS table_row ON table_row.oid = constraint_row.conrelid
JOIN pg_namespace AS schema_row ON schema_row.oid = table_row.relnamespace
WHERE schema_row.nspname = 'public'
  AND table_row.relname IN ('blog_posts', 'blogs_translation')
ORDER BY constraint_name;

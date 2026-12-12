-- READ-ONLY post-migration checks for public.blog_comments.
-- Run after applying 20261211003000_secure_blog_comments_and_public_posts.sql.
-- Queries inspect PostgreSQL metadata and effective privileges only.

-- 1. Effective table-level privileges, including privileges that bypass RLS.
WITH expected_roles(role_name) AS (
  VALUES ('anon'), ('authenticated'), ('service_role'), ('postgres')
),
privileges(privilege_name) AS (
  VALUES
    ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
    ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')
)
SELECT
  roles.role_name,
  privileges.privilege_name,
  CASE WHEN pg_roles.rolname IS NULL THEN NULL
       ELSE has_table_privilege(roles.role_name, 'public.blog_comments', privileges.privilege_name)
  END AS effective_table_privilege,
  pg_roles.rolname IS NOT NULL AS role_exists,
  pg_roles.rolsuper AS is_superuser,
  pg_roles.rolbypassrls AS bypasses_rls
FROM expected_roles AS roles
LEFT JOIN pg_roles ON pg_roles.rolname = roles.role_name
CROSS JOIN privileges
ORDER BY roles.role_name, privileges.privilege_name;

-- 2. Effective column privileges for email and every INSERT field used by
-- POST /api/blog-comments. Also reports columns that must remain ungrantable
-- for submission, so the expected INSERT footprint is visible in one result.
WITH checked_columns(column_name, needs_insert) AS (
  VALUES
    ('blog_id', true),
    ('parent_id', true),
    ('name', true),
    ('email', true),
    ('message', true),
    ('is_approved', true),
    ('is_published', true),
    ('id', false),
    ('created_at', false)
),
expected_roles(role_name) AS (
  VALUES ('anon'), ('authenticated'), ('service_role'), ('postgres')
)
SELECT
  roles.role_name,
  columns.column_name,
  has_column_privilege(roles.role_name, 'public.blog_comments', columns.column_name, 'SELECT')
    AS effective_select,
  has_column_privilege(roles.role_name, 'public.blog_comments', columns.column_name, 'INSERT')
    AS effective_insert,
  columns.needs_insert AS expected_insert_column
FROM expected_roles AS roles
CROSS JOIN checked_columns AS columns
JOIN pg_roles ON pg_roles.rolname = roles.role_name
ORDER BY roles.role_name, columns.column_name;

-- 3. Current table/column ACL rows, including grants inherited through PUBLIC.
SELECT
  'table' AS acl_level,
  NULL::text AS column_name,
  CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE grantee.rolname END AS grantee,
  grantor.rolname AS grantor,
  acl.privilege_type,
  acl.is_grantable
FROM pg_class AS relation
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
CROSS JOIN LATERAL aclexplode(COALESCE(relation.relacl, acldefault('r', relation.relowner))) AS acl
LEFT JOIN pg_roles AS grantee ON grantee.oid = acl.grantee
LEFT JOIN pg_roles AS grantor ON grantor.oid = acl.grantor
WHERE namespace.nspname = 'public'
  AND relation.relname = 'blog_comments'
UNION ALL
SELECT
  'column',
  attribute.attname,
  CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE grantee.rolname END,
  grantor.rolname,
  acl.privilege_type,
  acl.is_grantable
FROM pg_attribute AS attribute
JOIN pg_class AS relation ON relation.oid = attribute.attrelid
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
CROSS JOIN LATERAL aclexplode(attribute.attacl) AS acl
LEFT JOIN pg_roles AS grantee ON grantee.oid = acl.grantee
LEFT JOIN pg_roles AS grantor ON grantor.oid = acl.grantor
WHERE namespace.nspname = 'public'
  AND relation.relname = 'blog_comments'
  AND attribute.attnum > 0
  AND NOT attribute.attisdropped
  AND attribute.attacl IS NOT NULL
ORDER BY 1, 2, 3, 5;

-- 4. RLS state and all policies on blog_comments, including the pre-existing
-- admin policy so its role-check expression can be reviewed after migration.
SELECT
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS rls_forced,
  pg_get_userbyid(relation.relowner) AS owner
FROM pg_class AS relation
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relname = 'blog_comments';

SELECT
  policy.polname AS policy_name,
  CASE policy.polcmd
    WHEN 'r' THEN 'SELECT'
    WHEN 'a' THEN 'INSERT'
    WHEN 'w' THEN 'UPDATE'
    WHEN 'd' THEN 'DELETE'
    WHEN '*' THEN 'ALL'
    ELSE policy.polcmd::text
  END AS command,
  CASE WHEN policy.polpermissive THEN 'PERMISSIVE' ELSE 'RESTRICTIVE' END AS policy_mode,
  ARRAY(
    SELECT CASE WHEN role_oid = 0 THEN 'PUBLIC' ELSE role_info.rolname END
    FROM unnest(policy.polroles) AS role_list(role_oid)
    LEFT JOIN pg_roles AS role_info ON role_info.oid = role_oid
    ORDER BY 1
  ) AS roles,
  pg_get_expr(policy.polqual, policy.polrelid, true) AS using_expression,
  pg_get_expr(policy.polwithcheck, policy.polrelid, true) AS with_check_expression
FROM pg_policy AS policy
JOIN pg_class AS relation ON relation.oid = policy.polrelid
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relname = 'blog_comments'
ORDER BY policy.polname;

-- 5. Sequence used by id, if any, and effective USAGE for public roles.
WITH id_sequence AS (
  SELECT pg_get_serial_sequence('public.blog_comments', 'id') AS sequence_name
)
SELECT
  id_sequence.sequence_name,
  role_info.rolname AS role_name,
  CASE WHEN id_sequence.sequence_name IS NULL THEN NULL
       ELSE has_sequence_privilege(role_info.rolname, id_sequence.sequence_name, 'USAGE')
  END AS effective_sequence_usage
FROM id_sequence
CROSS JOIN pg_roles AS role_info
WHERE role_info.rolname IN ('anon', 'authenticated', 'service_role', 'postgres')
ORDER BY role_info.rolname;

-- 6. Public SELECT privilege on blog_posts and all blog_posts policies. Confirm
-- the public policy uses status = 'published' and the existing content-manager
-- policy remains present with its original role/expression.
SELECT
  role_info.rolname AS role_name,
  has_table_privilege(role_info.rolname, 'public.blog_posts', 'SELECT')
    AS effective_select
FROM pg_roles AS role_info
WHERE role_info.rolname IN ('anon', 'authenticated')
ORDER BY role_info.rolname;

-- Service-role and postgres effective table privileges on blog_posts. These
-- should remain compatible with server-side public reads and admin management.
WITH expected_roles(role_name) AS (
  VALUES ('service_role'), ('postgres')
),
privileges(privilege_name) AS (
  VALUES
    ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
    ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')
)
SELECT
  roles.role_name,
  privileges.privilege_name,
  has_table_privilege(roles.role_name, 'public.blog_posts', privileges.privilege_name)
    AS effective_table_privilege
FROM expected_roles AS roles
CROSS JOIN privileges
ORDER BY roles.role_name, privileges.privilege_name;

SELECT
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS rls_forced,
  pg_get_userbyid(relation.relowner) AS owner
FROM pg_class AS relation
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relname = 'blog_posts';

SELECT
  policy.polname AS policy_name,
  CASE policy.polcmd
    WHEN 'r' THEN 'SELECT'
    WHEN 'a' THEN 'INSERT'
    WHEN 'w' THEN 'UPDATE'
    WHEN 'd' THEN 'DELETE'
    WHEN '*' THEN 'ALL'
    ELSE policy.polcmd::text
  END AS command,
  CASE WHEN policy.polpermissive THEN 'PERMISSIVE' ELSE 'RESTRICTIVE' END AS policy_mode,
  ARRAY(
    SELECT CASE WHEN role_oid = 0 THEN 'PUBLIC' ELSE role_info.rolname END
    FROM unnest(policy.polroles) AS role_list(role_oid)
    LEFT JOIN pg_roles AS role_info ON role_info.oid = role_oid
    ORDER BY 1
  ) AS roles,
  pg_get_expr(policy.polqual, policy.polrelid, true) AS using_expression,
  pg_get_expr(policy.polwithcheck, policy.polrelid, true) AS with_check_expression
FROM pg_policy AS policy
JOIN pg_class AS relation ON relation.oid = policy.polrelid
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relname = 'blog_posts'
ORDER BY policy.polname;

-- Explicit pass/fail presence check for the named policies being preserved or
-- replaced. Review the preceding policy definitions for the exact expressions.
WITH expected(policy_name, expected_command) AS (
  VALUES
    ('Anyone can read blog posts', 'r'),
    ('Content managers can manage blog posts', '*')
)
SELECT
  expected.policy_name,
  expected.expected_command,
  policy.oid IS NOT NULL AS policy_exists,
  CASE WHEN policy.oid IS NULL THEN NULL ELSE policy.polcmd::text END AS actual_command
FROM expected
LEFT JOIN pg_namespace AS namespace ON namespace.nspname = 'public'
LEFT JOIN pg_class AS relation
  ON relation.relnamespace = namespace.oid
  AND relation.relname = 'blog_posts'
LEFT JOIN pg_policy AS policy
  ON policy.polrelid = relation.oid
  AND policy.polname = expected.policy_name
ORDER BY expected.policy_name;

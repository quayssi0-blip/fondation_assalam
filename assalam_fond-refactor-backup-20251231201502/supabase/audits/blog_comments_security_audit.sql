-- READ-ONLY audit for public.blog_comments and related blog tables.
-- Every executable statement is a SELECT against PostgreSQL catalog or
-- information_schema views. No row data, email addresses, or comment content
-- is selected. Run before deciding whether either proposed migration is safe.

SELECT '01 - Target relation existence' AS audit_section;
SELECT
  target.table_name,
  to_regclass(format('%I.%I', 'public', target.table_name)) IS NOT NULL AS exists,
  relation.relkind AS relation_kind,
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS rls_forced
FROM (VALUES ('blog_comments'), ('blog_posts')) AS target(table_name)
LEFT JOIN pg_class AS relation
  ON relation.oid = to_regclass(format('%I.%I', 'public', target.table_name));

SELECT '02 - Actual columns and types' AS audit_section;
SELECT
  columns.table_schema,
  columns.table_name,
  columns.ordinal_position,
  columns.column_name,
  columns.data_type,
  columns.udt_schema,
  columns.udt_name,
  columns.is_nullable,
  columns.column_default
FROM information_schema.columns AS columns
WHERE columns.table_schema = 'public'
  AND columns.table_name IN ('blog_comments', 'blog_posts')
ORDER BY columns.table_name, columns.ordinal_position;

SELECT '03 - Required comment columns (presence and actual type)' AS audit_section;
WITH required_columns(table_name, column_name) AS (
  VALUES
    ('blog_comments', 'is_approved'),
    ('blog_comments', 'is_published'),
    ('blog_comments', 'email'),
    ('blog_comments', 'blog_id'),
    ('blog_comments', 'parent_id'),
    ('blog_posts', 'id'),
    ('blog_posts', 'status')
)
SELECT
  required.table_name,
  required.column_name,
  columns.data_type,
  columns.udt_schema,
  columns.udt_name,
  columns.is_nullable,
  columns.column_default,
  columns.column_name IS NOT NULL AS column_exists
FROM required_columns AS required
LEFT JOIN information_schema.columns AS columns
  ON columns.table_schema = 'public'
  AND columns.table_name = required.table_name
  AND columns.column_name = required.column_name
ORDER BY required.table_name, required.column_name;

SELECT '04 - Constraints and relationships' AS audit_section;
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
  constraint_info.conname AS constraint_name,
  CASE constraint_info.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'c' THEN 'CHECK'
    WHEN 'x' THEN 'EXCLUSION'
    ELSE constraint_info.contype::text
  END AS constraint_type,
  pg_get_constraintdef(constraint_info.oid, true) AS definition,
  referenced_namespace.nspname AS referenced_schema,
  referenced_relation.relname AS referenced_table
FROM pg_constraint AS constraint_info
JOIN pg_class AS relation ON relation.oid = constraint_info.conrelid
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
LEFT JOIN pg_class AS referenced_relation ON referenced_relation.oid = constraint_info.confrelid
LEFT JOIN pg_namespace AS referenced_namespace ON referenced_namespace.oid = referenced_relation.relnamespace
WHERE namespace.nspname = 'public'
  AND relation.relname IN ('blog_comments', 'blog_posts')
ORDER BY relation.relname, constraint_info.contype, constraint_info.conname;

SELECT '05 - Indexes on blog_comments and blog_posts' AS audit_section;
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
  index_relation.relname AS index_name,
  index_info.indisprimary AS is_primary,
  index_info.indisunique AS is_unique,
  index_info.indisvalid AS is_valid,
  pg_get_indexdef(index_info.indexrelid) AS definition
FROM pg_index AS index_info
JOIN pg_class AS relation ON relation.oid = index_info.indrelid
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
JOIN pg_class AS index_relation ON index_relation.oid = index_info.indexrelid
WHERE namespace.nspname = 'public'
  AND relation.relname IN ('blog_comments', 'blog_posts')
ORDER BY relation.relname, index_relation.relname;

SELECT '06 - RLS state for blog tables and policy-referenced relations' AS audit_section;
WITH RECURSIVE policy_relations(relation_oid) AS (
  SELECT to_regclass('public.blog_comments')::oid
  WHERE to_regclass('public.blog_comments') IS NOT NULL
  UNION
  SELECT to_regclass('public.blog_posts')::oid
  WHERE to_regclass('public.blog_posts') IS NOT NULL
  UNION
  SELECT dependency.refobjid
  FROM policy_relations AS current_relation
  JOIN pg_policy AS policy ON policy.polrelid = current_relation.relation_oid
  JOIN pg_depend AS dependency
    ON dependency.classid = 'pg_policy'::regclass
    AND dependency.objid = policy.oid
    AND dependency.refclassid = 'pg_class'::regclass
  JOIN pg_class AS referenced_relation ON referenced_relation.oid = dependency.refobjid
  WHERE referenced_relation.relkind IN ('r', 'p', 'v', 'm', 'f')
)
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
  relation.relrowsecurity AS rls_enabled,
  relation.relforcerowsecurity AS rls_forced
FROM policy_relations
JOIN pg_class AS relation ON relation.oid = policy_relations.relation_oid
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
ORDER BY namespace.nspname, relation.relname;

SELECT '07 - All public policies and directly referenced relation policies' AS audit_section;
WITH RECURSIVE policy_relations(relation_oid) AS (
  SELECT to_regclass('public.blog_comments')::oid
  WHERE to_regclass('public.blog_comments') IS NOT NULL
  UNION
  SELECT to_regclass('public.blog_posts')::oid
  WHERE to_regclass('public.blog_posts') IS NOT NULL
  UNION
  SELECT dependency.refobjid
  FROM policy_relations AS current_relation
  JOIN pg_policy AS policy ON policy.polrelid = current_relation.relation_oid
  JOIN pg_depend AS dependency
    ON dependency.classid = 'pg_policy'::regclass
    AND dependency.objid = policy.oid
    AND dependency.refclassid = 'pg_class'::regclass
  JOIN pg_class AS referenced_relation ON referenced_relation.oid = dependency.refobjid
  WHERE referenced_relation.relkind IN ('r', 'p', 'v', 'm', 'f')
),
selected_policies AS (
  SELECT policy.*
  FROM pg_policy AS policy
  JOIN pg_class AS relation ON relation.oid = policy.polrelid
  JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
     OR policy.polrelid IN (SELECT relation_oid FROM policy_relations)
)
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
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
FROM selected_policies AS policy
JOIN pg_class AS relation ON relation.oid = policy.polrelid
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
ORDER BY namespace.nspname, relation.relname, policy.polname;

SELECT '08 - Relation and function dependencies of blog comment/blog post policies' AS audit_section;
SELECT
  policy_namespace.nspname AS policy_schema,
  policy_relation.relname AS policy_table,
  policy.polname AS policy_name,
  CASE
    WHEN referenced_class.oid = 'pg_class'::regclass THEN 'relation'
    WHEN referenced_class.oid = 'pg_proc'::regclass THEN 'function'
    ELSE referenced_class.relname
  END AS referenced_object_type,
  referenced_namespace.nspname AS referenced_schema,
  COALESCE(referenced_relation.relname, referenced_function.proname) AS referenced_object
FROM pg_policy AS policy
JOIN pg_class AS policy_relation ON policy_relation.oid = policy.polrelid
JOIN pg_namespace AS policy_namespace ON policy_namespace.oid = policy_relation.relnamespace
JOIN pg_depend AS dependency
  ON dependency.classid = 'pg_policy'::regclass
  AND dependency.objid = policy.oid
JOIN pg_class AS referenced_class ON referenced_class.oid = dependency.refclassid
LEFT JOIN pg_class AS referenced_relation
  ON dependency.refclassid = 'pg_class'::regclass
  AND referenced_relation.oid = dependency.refobjid
LEFT JOIN pg_proc AS referenced_function
  ON dependency.refclassid = 'pg_proc'::regclass
  AND referenced_function.oid = dependency.refobjid
LEFT JOIN pg_namespace AS referenced_namespace
  ON referenced_namespace.oid = COALESCE(referenced_relation.relnamespace, referenced_function.pronamespace)
WHERE policy_relation.oid IN (
  to_regclass('public.blog_comments'),
  to_regclass('public.blog_posts')
)
ORDER BY policy_relation.relname, policy.polname, referenced_object_type, referenced_object;

SELECT '09 - Audit role existence and RLS bypass attributes' AS audit_section;
SELECT
  expected.role_name,
  role_info.rolname IS NOT NULL AS role_exists,
  role_info.rolsuper AS is_superuser,
  role_info.rolbypassrls AS bypasses_rls
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS expected(role_name)
LEFT JOIN pg_roles AS role_info ON role_info.rolname = expected.role_name
ORDER BY expected.role_name;

SELECT '10 - Effective table-level privileges' AS audit_section;
WITH target_relations AS (
  SELECT to_regclass('public.blog_comments') AS relation_oid, 'public.blog_comments' AS relation_name
  UNION ALL
  SELECT to_regclass('public.blog_posts'), 'public.blog_posts'
),
expected_roles AS (
  SELECT role_info.rolname
  FROM pg_roles AS role_info
  WHERE role_info.rolname IN ('anon', 'authenticated', 'service_role')
),
privileges(privilege_name) AS (
  VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')
)
SELECT
  target_relations.relation_name,
  expected_roles.rolname AS role_name,
  privileges.privilege_name,
  has_table_privilege(expected_roles.rolname, target_relations.relation_oid, privileges.privilege_name) AS effective_privilege
FROM target_relations
CROSS JOIN expected_roles
CROSS JOIN privileges
WHERE target_relations.relation_oid IS NOT NULL
ORDER BY target_relations.relation_name, expected_roles.rolname, privileges.privilege_name;

SELECT '11 - Explicit table ACL entries, including PUBLIC' AS audit_section;
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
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
  AND relation.relname IN ('blog_comments', 'blog_posts')
ORDER BY relation.relname, grantee, acl.privilege_type;

SELECT '12 - Effective per-column privileges: column-level DELETE is not supported by PostgreSQL' AS audit_section;
WITH target_columns AS (
  SELECT
    columns.table_schema,
    columns.table_name,
    columns.column_name,
    to_regclass(format('%I.%I', columns.table_schema, columns.table_name)) AS relation_oid
  FROM information_schema.columns AS columns
  WHERE columns.table_schema = 'public'
    AND columns.table_name IN ('blog_comments', 'blog_posts')
),
expected_roles AS (
  SELECT role_info.rolname
  FROM pg_roles AS role_info
  WHERE role_info.rolname IN ('anon', 'authenticated', 'service_role')
),
privileges(privilege_name) AS (
  VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')
)
SELECT
  target_columns.table_schema,
  target_columns.table_name,
  target_columns.column_name,
  expected_roles.rolname AS role_name,
  privileges.privilege_name,
  CASE
    WHEN privileges.privilege_name = 'DELETE' THEN NULL::boolean
    ELSE has_column_privilege(
      expected_roles.rolname,
      target_columns.relation_oid,
      target_columns.column_name,
      privileges.privilege_name
    )
  END AS effective_privilege,
  CASE WHEN privileges.privilege_name = 'DELETE' THEN 'NOT SUPPORTED AT COLUMN LEVEL' END AS note
FROM target_columns
CROSS JOIN expected_roles
CROSS JOIN privileges
ORDER BY target_columns.table_name, target_columns.column_name, expected_roles.rolname, privileges.privilege_name;

SELECT '13 - Explicit per-column ACL entries' AS audit_section;
SELECT
  namespace.nspname AS schema_name,
  relation.relname AS table_name,
  attribute.attname AS column_name,
  CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE grantee.rolname END AS grantee,
  grantor.rolname AS grantor,
  acl.privilege_type,
  acl.is_grantable
FROM pg_attribute AS attribute
JOIN pg_class AS relation ON relation.oid = attribute.attrelid
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
CROSS JOIN LATERAL aclexplode(attribute.attacl) AS acl
LEFT JOIN pg_roles AS grantee ON grantee.oid = acl.grantee
LEFT JOIN pg_roles AS grantor ON grantor.oid = acl.grantor
WHERE namespace.nspname = 'public'
  AND relation.relname IN ('blog_comments', 'blog_posts')
  AND attribute.attnum > 0
  AND NOT attribute.attisdropped
  AND attribute.attacl IS NOT NULL
ORDER BY relation.relname, attribute.attname, grantee, acl.privilege_type;

SELECT '14 - Role memberships that can affect effective privileges' AS audit_section;
SELECT
  member_role.rolname AS member_role,
  granted_role.rolname AS granted_role,
  membership.admin_option
FROM pg_auth_members AS membership
JOIN pg_roles AS granted_role ON granted_role.oid = membership.roleid
JOIN pg_roles AS member_role ON member_role.oid = membership.member
WHERE member_role.rolname IN ('anon', 'authenticated', 'service_role')
   OR granted_role.rolname IN ('anon', 'authenticated', 'service_role')
ORDER BY member_role.rolname, granted_role.rolname;


SELECT '15 - Policy names referenced by the pending policy migration' AS audit_section;
WITH migration_policy_names(migration_action, table_name, policy_name) AS (
  VALUES
    ('DROP', 'blog_comments', 'Allow public to insert comments'),
    ('CREATE', 'blog_comments', 'Allow public to insert pending comments'),
    ('DROP', 'blog_comments', 'Allow public to read published comments'),
    ('CREATE', 'blog_comments', 'Allow public to read approved published comments')
)
SELECT
  migration_policy_names.migration_action,
  'public' AS schema_name,
  migration_policy_names.table_name,
  migration_policy_names.policy_name,
  existing_policy.polname IS NOT NULL AS currently_exists,
  CASE
    WHEN migration_policy_names.migration_action = 'DROP'
      THEN 'The migration drops this exact name only: inspect all policy rows in section 07 for additional permissive policies.'
    ELSE 'The migration creates this name: any pre-existing same-name policy must be reviewed before applying.'
  END AS review_note
FROM migration_policy_names
LEFT JOIN pg_namespace AS namespace ON namespace.nspname = 'public'
LEFT JOIN pg_class AS relation
  ON relation.relnamespace = namespace.oid
  AND relation.relname = migration_policy_names.table_name
LEFT JOIN pg_policy AS existing_policy
  ON existing_policy.polrelid = relation.oid
  AND existing_policy.polname = migration_policy_names.policy_name
ORDER BY migration_policy_names.table_name, migration_policy_names.migration_action, migration_policy_names.policy_name;

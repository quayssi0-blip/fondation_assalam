# Blog comments Supabase security audit

This audit is intended to collect the deployed schema, RLS policies, and effective privileges needed to review the consolidated blog comments and public blog post migration. It does not apply any migration. The three original standalone files are archived under `supabase/archive/migrations/`, outside the active Supabase migration directory.

## Run the audit

1. Sign in to the Supabase Dashboard and open the project that hosts the blog database.
2. Open **SQL Editor** and start a new query.
3. Open `supabase/audits/blog_comments_security_audit.sql` from this repository, copy its full contents into the editor, and run it.
4. Confirm the editor reports successful completion. The script emits numbered result sections; it does not query comment rows or print email addresses or comment contents.

The script consists only of `SELECT` statements over PostgreSQL catalog and `information_schema` metadata. It does not write data, alter schema or privileges, change policies, or apply migrations. Run it with an account that can inspect PostgreSQL catalog metadata; if a section errors due to limited catalog access, share the error rather than substituting write-capable SQL.

## Share results safely

Please copy and share the results for sections **01–14**, especially:

- **01–05**: relation existence, schema, required columns, constraints, and indexes.
- **06–08**: RLS state, all relevant public policies, and policy dependencies.
- **09–14**: audit-role attributes, effective table and column privileges, explicit ACL entries, and role memberships.

The result set contains metadata, not user email addresses or comment content. Before sharing, still review it for project-specific schema names, policy expressions, internal function names, or other infrastructure details you do not want to disclose. Never share passwords, API keys, service-role keys, access tokens, database connection strings, or screenshots that show them. Do not run migration SQL as part of this audit.

## Verify after manual migration

After reviewing and manually applying the consolidated migration, run `supabase/audits/blog_comments_post_migration_verify.sql`. It is read-only and reports effective table and column privileges for `anon`, `authenticated`, `service_role`, and `postgres`, plus the deployed comment and post policies, owner/RLS flags, and any sequence used by the comment `id` default. Verify that anon/authenticated have no table-level comment SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, or MAINTAIN; comment INSERT is limited to the seven submission columns; email SELECT is false; blog_posts RLS is enabled and its public policy checks for published status; and the content-manager policy remains present. The service-role and postgres results should match existing production requirements and owner state.

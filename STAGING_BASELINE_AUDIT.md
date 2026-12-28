# Staging Baseline Compatibility Audit

## Status: Blocked before database inspection

A safely verified read-only database session could not be established in this audit. No database connection completed, so the current Staging schema and its compatibility with local migrations are **not verified**. This report records the available facts and the limits of the audit; it is not a deployment approval.

## Target and safety

- Intended Staging project reference, as supplied: `metmntptaoxonrbnkqcu`.
- Production project reference, as supplied: `mjwgrgkljkvzlflnxbzq`.
- Prior local Supabase CLI metadata inspection showed the linked project reference is Production. It must not be used as an implicit target.
- The Supabase CLI was unavailable (`supabase: command not found`). A local `psql` executable was present.
- An attempted explicit Staging `psql` command remained at a shell quote-continuation prompt before `psql` started; it was canceled. No database connection or query occurred, and server identity/read-only mode were therefore not verified.
- No SQL, DDL, DML, migration command, or database write was executed. No credentials were inspected or printed.

## Local migration facts

The locally listed migration sequence begins with `20261215000000_eventify_auth_profiles.sql`. The full migration contents and dependency chain were not audited because the required Staging read-only inspection was blocked. The initial expected schema therefore cannot be established from this audit.

The prepared migration is `supabase/migrations/20261223110000_fix_community_message_select_policy_recursion.sql`. Static inspection from the prior preflight shows it:

- Replaces `public.is_super_admin_with_reported_community_message(uuid)` as a `SECURITY DEFINER` function with an empty search path and row security disabled; it calls `auth.uid()`, `public.is_super_admin()`, and reads `public.community_message_reports`.
- Reads existing `pg_catalog.pg_policies` records for `public.community_messages` with command `SELECT` or `ALL`.
- Drops those policies; for an `ALL` policy, creates separate `INSERT`, `UPDATE`, and `DELETE` policies preserving roles and policy expressions.
- Creates a single authenticated `SELECT` policy using `public.can_access_community_channel(channel_id)` or the helper above, revokes helper execution from `public` and `anon`, grants it to `authenticated`, and notifies PostgREST to reload its schema.

These are static observations only. They do not prove that the migration's referenced objects exist on Staging, that its dynamic policy transformations preserve Staging's intended permissions, or that it can be applied safely there.

The regression test is `supabase/tests/community_message_rls.sql`. It was located during the earlier preflight; it was not run and does not provide a Staging schema inventory.

## Current schema inventory

| Object category | Staging result |
| --- | --- |
| Schemas and tables | Not inspected |
| Columns and types | Not inspected |
| Indexes and constraints | Not inspected |
| Functions and triggers | Not inspected |
| RLS enablement and policies | Not inspected |
| Extensions | Not inspected |
| Migration ledger | Not independently queried; the user reported that the CLI history showed all local migrations as pending |

Staging cannot be classified as empty, partially initialized, or containing an application schema based on the evidence available here.

## Compatibility and risks

- Whether migrations can safely be applied in chronological order is undetermined. The full migration dependency chain, destructive operations, and live schema drift were not compared.
- The earliest migration's expected initial schema has not been derived from its contents.
- The RLS fix depends on existing community-message, message-report, channel-access, and super-admin objects. Their presence and definitions on Staging are unknown.
- The fix dynamically transforms existing `SELECT`/`ALL` policies. Without the live policy set, the resulting permissions and safety of the transformation cannot be assessed.
- The user-reported all-pending migration history implies that a normal migration push could attempt unrelated migrations as well as the RLS fix. This was not independently queried.
- No conclusion can be made about testing only this fix on the current Staging database without applying unrelated migrations.

## Recommended next steps

1. Establish a direct read-only connection using Staging-only credentials in the user's environment; do not share credentials. First verify server identity, project/host, database, role, and that the transaction is read-only.
2. If and only if that identity check confirms Staging and read-only mode, collect catalog-only inventories for schemas, relations, columns, indexes, functions, triggers, extensions, RLS states/policies, and the migration ledger.
3. Compare those results against every local migration in chronological order, including destructive and conditional operations, before proposing any deployment plan.
4. Do not apply migrations, insert fake migration records, reset either database, or rely on the local linked project. Keep Production reference `mjwgrgkljkvzlflnxbzq` excluded from all remote commands.

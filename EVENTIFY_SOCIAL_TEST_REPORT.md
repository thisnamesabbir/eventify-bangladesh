# EVENTIFY Social Test Report

Date: 2026-12-21
Server: Existing `http://localhost:3000`

## Executed Tests

| Area | Result | Evidence |
|---|---|---|
| Complete source audit | PASS | Final audit created with affected files, root causes, database dependencies, security impact, and gaps. |
| Create Post source control | PASS | Explicit Create Post button, composer expansion, focus, Cancel, and Publish controls exist. |
| Composer attachment preview/removal | PASS | Source compiles and build succeeds; live file upload not executed. |
| Post edit owner row check | PASS | Source action now requires returned owner row; live database mutation blocked. |
| Post delete Storage cleanup | PASS | Source action loads and removes referenced Storage paths; live Storage behavior blocked. |
| TypeScript | PASS | `npm run typecheck` returned no errors. |
| Production build | PASS | `npm run build` completed successfully. |
| Workspace diagnostics | PASS | No diagnostics in changed Social files. |
| Protected routes | PASS | `/feed`, `/explore`, `/saved` returned `307` to `/login` unauthenticated. |
| Live posts schema probe | FAIL | Read-only PostgREST request returned `404`: `Could not find the table 'public.posts' in the schema cache`. Related Social-core relations returned the same error. |
| Homepage sections query | PASS | Read-only query filtered by `is_published` and `enabled`, ordered by `position`, returned `200`; `/` returned `200`. No request-failure event or matching fresh server log was observed. |
| Target project | PASS | User confirmed project ref `mjwgrgkljkvzlflnxbzq`; `.env.local` resolves to the same ref. |
| Supabase CLI / linked migration history | BLOCKED | Supabase CLI is not installed; `supabase migration list --linked` could not run. No project link config or privileged DB connection is available. |
| Backup verification | BLOCKED | No local backup artifact found; remote backup status cannot be checked without owner/dashboard access. |
| Migration dry run / application | BLOCKED | Stopped before link/push because migration history and recoverable backup could not be verified. No SQL applied. |
| Migration idempotency review | FAIL | New policy creation statements are not all preceded by drops for their own names; manually rerunning the file would fail. Review/fix before application. |
| Focused ESLint | BLOCKED | Local tool resolved ESLint 6.4.0 and could not find flat-config support. |
| Text/image/video database publishing | BLOCKED | No authenticated account or isolated database credentials. |
| Likes/comments/saves persistence | BLOCKED | No authenticated database session. |
| Follow/friends | BLOCKED | No authenticated account or second account. |
| Messaging/Realtime | BLOCKED | No two authenticated accounts or live Realtime session. |
| Notifications | BLOCKED | No authenticated recipient and live trigger verification unavailable. |
| Profile privacy/media | BLOCKED | Live private/follower/direct-URL behavior unavailable. |
| Theme browser persistence | BLOCKED | Authenticated browser session unavailable. |
| Mobile responsiveness | BLOCKED | Live authenticated viewport E2E unavailable. |

## Live Blocker

The shared browser is unauthenticated. No authorized test account credentials or second account were provided. Supabase Auth was reachable, but no deliverable test inbox or credentials were available.

The configured Supabase project returns a schema-cache 404 for `public.posts` and the other Social-core tables. The publishable key cannot inspect PostgreSQL catalogs or the migration ledger. Thus the probe confirms PostgREST cannot resolve the relations, but cannot distinguish physically missing relations from stale schema cache. The user confirmed the project reference, but the required CLI, migration-history check, backup verification, and safe dry run remain unavailable. Do not mark the database integration fixed.

## No Unsafe Actions

- No historical migrations changed.
- No migrations applied. `20261221000000_restore_social_core_schema.sql` is prepared but blocked pending CLI/ledger/backup checks and migration idempotency review.
- No production rows modified.
- No test records or Storage objects were created successfully.

## Required Next Step

Provide two authorized isolated accounts and approval to create/remove test data, then rerun database-backed browser E2E against the existing `localhost:3000` server.

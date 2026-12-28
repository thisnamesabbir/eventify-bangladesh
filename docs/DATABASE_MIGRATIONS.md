# Database Migration Instructions

Eventify migrations are forward-only SQL files in `supabase/migrations/`. Apply **every** file in ascending filename order. Older files create legacy social tables, but they remain unchanged for existing installations; the later migrations remove social networking and restore the separate organized-community system.

## Social cleanup and community restoration

`20261222000000_remove_social_features.sql` removes social posts, follows, comments, reactions, legacy social communities, friendships, direct messages, related reports, social-only notifications/preferences, profile and campus-ambassador social links, CMS social-preview images, and their functions, policies, indexes, and Realtime publication memberships.

`20261222100000_restore_community_system.sql` then creates the organized community feature: communities and roles, private join requests, official announcements, activities and participants, RLS/RPC authorization, a public community image bucket, and a `community_id` link to the existing events and registration system. It does not restore posts, likes, comments, follows, or social feeds. Eventify Auth users, profiles and profile media, existing events and registrations, teams and team chat, official announcements, core notifications, CMS, opportunities, certificates, and admin controls remain in place. Profiles with the retired `followers` visibility are changed to `private`.

`20261222105000_community_legacy_schema_bridge.sql` supplies the old privacy/status columns expected by pre-existing community policies and keeps their values initialized from the restored visibility/active fields. Apply it after the restoration migration and before the compatibility migration.

`20261222110000_community_short_description_compat.sql` repairs deployments where `communities` still has the earlier schema. It adds and backfills the short-description and discovery fields, maps legacy privacy/status fields to the current visibility/active fields, keeps those values synchronized for existing database policies, and adds the foreign-key link from events to communities. It grants the required column-level access and requests a PostgREST schema-cache reload. The migration is additive and preserves existing community, member, and event records.

`20261222120000_community_assets_storage.sql` idempotently creates or updates the public `community-assets` bucket (10 MiB maximum; JPEG, PNG, WebP, and AVIF only) and installs Storage policies for public viewing and active authenticated users' own-folder uploads, updates, and deletes. It never grants access to another user's folder.

`20261222130000_community_workspace_schema_repair.sql` restores the organized-community tables, role constraints, authorization RPCs, and RLS policies when a deployment still has only the legacy community/chat schema. It adds these structures without dropping legacy channels, messages, memberships, or community records, and notifies PostgREST to reload its schema cache.

`20261222140000_community_event_and_input_compat.sql` aligns legacy community name/description limits with current validation and grants community administrators the same event-management integration as the application expects, while preserving the existing event-admin and ordinary event-creation rules.

`20261222150000_community_schema_edge_compat.sql` keeps private-community ban checks when the legacy ban table exists, while allowing restored installations where social cleanup removed that legacy table.

The cleanup migration removes the `community-uploads`, `post-attachments`, and `direct-message-uploads` Storage bucket records only when their buckets are empty. It does not delete Storage objects with SQL. If any of those buckets remain after migration, inspect them in the Supabase Storage dashboard and use the supported Storage workflow to remove or retain objects before deleting the now-unused bucket. The migration removes their access policies either way. The restoration migration creates a distinct `community-assets` bucket for community logos and covers.

`20261222160000_community_chat_restore.sql` restores organized, member-only community channels after the social cleanup removed the legacy chat tables. It creates any missing `#general`, `#introductions`, `#help`, and `#announcements` channels without duplicating or deleting existing channels/messages, and makes the older owner/default-channel trigger safe alongside the restored defaults. It adds channel access, message, reaction, read-receipt, and chat-notification structures with RLS; installs guarded RPCs for channel/message operations; adds indexed full-text message search; configures private-channel Realtime authorization; and creates the private `community-chat-files` bucket (10 MiB; JPEG, PNG, WebP, GIF, PDF, plain text, and ZIP). Chat files are readable only by members with access to the channel and uploads are restricted to the uploader's own channel folder. It does not restore personal feeds, follows, posts, or comments. The application can read legacy channels/messages that still use `is_restricted` or lack `deleted_at`, `is_pinned`, and `search_vector`; full chat actions still require this migration to be applied.

`20261222170000_fix_community_message_rls_recursion.sql` fixes the community-message RLS cycle. The old super-admin policy on `community_messages` queried `community_message_reports`, while report access policies queried `community_messages` to verify channel access/moderation. The migration replaces message policies with explicit read/insert/update/delete policies and moves the reported-message lookup to a narrowly scoped `SECURITY DEFINER` helper, avoiding report-table RLS while preserving reported-message visibility for super admins. It also hardens membership/channel authorization helpers, blocks changing a message author or channel, and keeps Realtime topic checks tied to the same channel-access function. It preserves all existing records and leaves RLS enabled. Run `supabase/tests/community_message_rls.sql` after applying the chat restore and this recursion fix.

`20261222200000_team_workflow_v2.sql` adds expanded team profiles, detailed join applications, and invitations. Apply it in the normal ascending order before later team migrations; the team UI depends on its join-request columns and RPCs. `20261224020000_team_single_membership.sql` enforces at most one team membership per user across team creation, open joining, request approval, and invitation acceptance. It also blocks new applications and invitations for existing members. If duplicate memberships already exist, the migration stops without deleting data and includes a query to find affected users; resolve those memberships and rerun it. `20261224030000_team_join_request_schema_repair.sql` is the first forward repair for drifted join-request detail columns. `20261224040000_team_join_request_schema_reconciliation.sql` is the later history-safe reconciliation: it reasserts the exact detail-column contract and check for databases that may already have recorded `24030000`; it preserves non-null values and reloads the PostgREST schema cache. Do not edit or re-run already-recorded migrations to compensate for schema drift; apply the newest unrecorded forward migration after reviewing the target project's migration history.

`20261225110000_realtime_private_workspaces.sql` completes the active team/community Realtime publication membership, adds user/community-scoped private topic read policies without adding client write policies, and touches the parent community activity row when participants change so existing RLS-protected activity subscribers refresh counts. `20261225120000_isolate_private_community_request_realtime.sql` keeps private-community requesters off the member dashboard topic. `20261225130000_safe_realtime_delete_invalidation.sql` invalidates the community parent after announcement deletion and temporarily sets notifications to FULL replica identity. Because PostgreSQL DELETE notifications bypass source-table RLS and the client no longer subscribes to DELETE events, do not apply `25130000` as written while it is still pending: first confirm it is unrecorded, then remove its unused `REPLICA IDENTITY FULL` statement before applying it. If `25130000` is already recorded, do not rewrite it; apply `25140000` immediately to restore DEFAULT identity. `20261225150000_authorize_private_postgres_change_topics.sql` removes the Broadcast/Presence-only extension check from the owner-scoped team-request and notification topic policies. Those topics carry Postgres Changes, while the source tables' RLS policies still restrict which rows are delivered. The DELETE subscription has been removed; other-tab notification deletes reconcile on focus/visibility. Run `supabase/tests/realtime_updates.sql` after the pending forward migrations.

`20261226100000_challenges_platform.sql` installs challenge tables, policies, RPCs, and the `challenge_discovery` view used by the gaming workspace. `20261228100000_repair_challenge_discovery_view.sql` is a forward repair for deployments where the challenge table exists but the discovery view is missing or absent from the PostgREST schema cache; it restores the security-invoker view, read grant, and schema-cache reload. Apply the core challenges migration first if it is still pending, then apply the repair. Run `supabase/tests/challenges_platform.sql` after both migrations.

`20261228110000_challenge_lifecycle_guards.sql` blocks CTF flag-attempt writes before a challenge starts or after it ends, and prevents chess result proposals before a match starts. It adds database triggers without changing table grants or RLS policies. Run `supabase/tests/challenges_platform.sql` after applying it.

`20261228120000_allow_prestart_ctf_submissions.sql` narrows the CTF attempt guard to preserve the existing behavior that allows joined participants to submit before `starts_at`; submissions are blocked after `ends_at` or when the challenge is draft, cancelled, or completed. Apply it after the lifecycle guard migration.

## Supabase Dashboard workflow

1. Back up the target database and Storage before a production migration.
2. Review and apply pending files from `supabase/migrations/` through the SQL Editor in ascending filename order. Do not skip historical prerequisites or rewrite already-applied migrations; do not reapply migrations already recorded by Supabase.
3. Confirm each file succeeds and inspect notices/errors before continuing.
4. Run the current SQL tests in `supabase/tests/` from a trusted SQL Editor session in a non-production project.
5. Run `supabase/tests/social_removal_regression.sql`, `supabase/tests/community_system.sql`, `supabase/tests/community_assets_storage.sql`, `supabase/tests/community_schema_compat.sql`, `supabase/tests/community_chat.sql`, and `supabase/tests/community_message_rls.sql` after all migrations.
6. Verify community creation, discovery, membership/roles, announcements, activities, community-linked event registration, profile media, team media, notifications, team management, and admin controls in staging.
7. Record migration filenames and results in the deployment/change log.

The SQL tests use temporary fixtures and end with `ROLLBACK`; run them in staging because they exercise elevated database operations.

## Production safeguards

- Apply changes to staging first.
- Ensure no unreviewed local schema edits exist before applying.
- Inspect RLS, table grants, function execution grants, Storage bucket privacy, and Realtime publication membership after migrations.
- Keep a backup and application release compatible with the resulting schema.
- Prefer a new forward migration for corrections; avoid manually rewriting an already-applied migration.
- Use a trusted project owner for role provisioning. The app must not self-grant admin roles.

## Current database tests

- `supabase/tests/event_management.sql`
- `supabase/tests/team_management.sql`
- `supabase/tests/realtime_updates.sql`
- `supabase/tests/realtime_updates.sql`
- `supabase/tests/super_admin_dashboard.sql`
- `supabase/tests/notifications_discovery_certificates.sql`
- `supabase/tests/organization_identity.sql`
- `supabase/tests/content_management_system.sql`
- `supabase/tests/sponsorship_management.sql`
- `supabase/tests/campus_ambassador_program.sql`
- `supabase/tests/opportunities.sql`
- `supabase/tests/application_inbox.sql`
- `supabase/tests/challenges_platform.sql`
- `supabase/tests/social_removal_regression.sql`
- `supabase/tests/community_system.sql`
- `supabase/tests/community_assets_storage.sql`
- `supabase/tests/community_schema_compat.sql`
- `supabase/tests/community_chat.sql`
- `supabase/tests/community_message_rls.sql`

The repository does not currently define a Supabase CLI migration runner or CI database target. A local/Postgres test server must be provisioned separately to execute SQL tests automatically.

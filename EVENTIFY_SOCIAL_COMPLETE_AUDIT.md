# EVENTIFY Social Complete Audit

Date: 2026-12-21
Project: `/home/sabbir/Music/eventify`
Server: Existing `http://localhost:3000` (no additional server started)

## Initial Problems Found

1. The Social feed/page source had independent detail queries that could hide the primary feed state behind partial detail warnings.
2. The Create Post experience was not visibly explicit and could remain collapsed until textarea focus.
3. The composer handled only one attachment in the original action shape and lacked preview/reset behavior.
4. Post edit could report success without confirming that an owner row was updated.
5. Post delete did not remove associated Storage objects.
6. Saved-post navigation opened `/feed` instead of the exact post anchor.
7. Theme configuration used system-aware values in the outer app, but hardcoded auth/messaging notification text could be unreadable in one theme.
8. Follower-only posts and institution search need migration/RPC changes and live verification.
9. Live Realtime, notification, friend, messaging, and Social database behavior could not be exercised without authorized accounts.
10. The configured Supabase project returns schema-cache 404s for the complete Social-core relation group.

## Root Causes

- Feed primary query and optional detail queries were not separated in both UI and server logging.
- The UI composer had no explicit Create Post control and limited attachment state.
- Server actions used update/delete calls without always requiring returned owner rows.
- Storage cleanup was missing or compensating rather than complete for several post operations.
- Search and profile privacy use separate source paths that require live RLS/RPC verification.
- Theme support was available through `next-themes`, but some components used fixed light/dark text classes instead of semantic variables.
- No second authenticated browser/account was available for relationship and Realtime testing.

## Files Changed

- `src/components/app-providers.tsx`
- `src/components/ui/theme-toggle.tsx`
- `src/components/auth/forms.tsx`
- `src/components/auth/profile-editor.tsx`
- `src/components/messaging/messaging-workspace.tsx`
- `src/app/(workspace)/feed/page.tsx`
- `src/app/(workspace)/explore/page.tsx`
- `src/app/(workspace)/saved/page.tsx`
- `src/app/(workspace)/users/[username]/page.tsx`
- `src/components/social/social-feed.tsx`
- `src/app/actions/social.ts`
- `src/lib/cms/public.ts`
- `supabase/migrations/20261221000000_restore_social_core_schema.sql` (created; not applied)

## Database, RLS and Storage Audit

### Existing dependencies confirmed in source

- `posts`, `post_attachments`, `post_likes`, `post_comments`, `saved_posts`, `post_reports`
- `user_follows`, `friend_requests`, `friendships`, `blocked_users`
- `conversations`, `conversation_members`, `direct_messages`, `message_attachments`, `message_reactions`
- `notifications`, `notification_preferences`
- `profile-media`, `post-attachments`, `direct-message-uploads` Storage buckets
- Existing Social, notification, messaging, and profile-media RLS migrations

### Security outcome

- No RLS policy was disabled.
- No service-role key was added to browser code.
- Post edit/delete actions require authenticated owner rows.
- Comment edit/delete actions require owner rows.
- Profile routes enforce private/follower visibility in source.
- Profile media continues to use the existing signed-URL resolver.

### Migration state

- Created additive migration `20261221000000_restore_social_core_schema.sql`; it restores the existing Social core tables/RLS and sends `NOTIFY pgrst, 'reload schema'`.
- Target project: CONFIRMED by the user as `mjwgrgkljkvzlflnxbzq`; `.env.local` resolves to the same reference.
- Migration status: NOT APPLIED. Supabase CLI is not installed, there is no linked-project config or privileged database connection, and migration history could not be listed.
- Backup status: BLOCKED. No local backup artifact was found, and remote backup availability cannot be checked without the Supabase dashboard/owner access.
- `supabase migration list --linked`, `supabase db push --linked --dry-run`, and `supabase db push --linked`: NOT RUN because the CLI is unavailable and the backup/history gates are unverified.
- Migration review note: the SQL does not drop tables or delete data; it does replace named policies/constraints. The newly created policy names are not all dropped before creation, so the file is not safe for manual re-execution. Do not apply until this is reviewed/fixed and the migration ledger and backup are confirmed.
- No production data or test data was modified.
- Approval remains required for follower-only Social posts, institution-aware public people search, and Social Realtime publication if absent live.
## Live Database Investigation

- Read-only `GET /rest/v1/posts?select=*&limit=0`: `404`, `Could not find the table 'public.posts' in the schema cache`.
- The same schema-cache 404 occurs for `user_follows`, `post_attachments`, `post_likes`, `post_comments`, `saved_posts`, and `post_reports`.
- `friend_requests`, `friendships`, `notifications`, and `notification_preferences` return permission-denied under the publishable key, showing these are known relations but unavailable to anon.
- `homepage_sections` and `website_settings` return `200`.
- `profiles.profile_visibility`, `communities.is_official`, and `communities.is_discoverable` are absent from the exposed live schema, so other later migrations are also missing or not represented in PostgREST.
- Helper RPCs `is_active_account`, `is_community_member`, and `is_super_admin` exist but correctly deny anon execution.
- No SQL catalog connection, service-role key, Supabase CLI, or linked project config is available. The physical `to_regclass` result and migration ledger therefore remain BLOCKED; the exact distinction between absent relations and stale PostgREST cache cannot be confirmed using the publishable key alone.

## Homepage Sections Timeout Investigation

- Direct read-only query with `is_published=true`, `enabled=true`, ordered by `position` returns `200` with zero matching rows.
- The existing `homepage_sections_public_idx` is partial on `(position)` where `is_published AND enabled`; the app query previously omitted the `enabled` predicate.
- The homepage route returns `200`; browser request-failure capture and fresh server logs showed no homepage/Supabase timeout or abort.
- The public CMS loader now uses the stateless public Supabase client and applies `enabled=true` for `homepage_sections`. No timeout protection was removed or added.
- Timeout was not reproducible; this change aligns the query with the existing index and avoids cookie/session work for public CMS content.

## Features Implemented or Repaired

### Theme

- PASS: Shared `next-themes` provider uses `eventify-theme`, system fallback, and class-based theme.
- PASS: Real marketing header toggle changed dark/light.
- PASS: Dark mode persisted through refresh.
- PASS: Light mode persisted through refresh.
- PASS: Auth/profile/messaging notice contrast was updated to theme-compatible variants.

### Composer and feed

- PASS source: Explicit Create Post button expands and focuses the composer.
- PASS source: Text, category, hashtags, external link, public/community visibility, multiple selection, preview, removal, Cancel, Publish, pending, and success/error states exist.
- PASS source: Server validates identity, content, link, attachment count, size, and MIME type.
- PASS source: Upload failure cleans uploaded objects and deletes the new post.
- PASS source: Primary feed error is logged server-side and has a Retry feed link.
- PASS source: Latest/following modes and older-post loading exist.
- BLOCKED live: Authenticated post creation, image upload, refresh persistence, and feed rows.

### Post interactions

- PASS source: Like, unlike, comment, reply, edit comment, delete comment, save, unsave, share, copy link, report, and owner edit/delete controls are connected to server/database actions.
- BLOCKED live: Counts and duplicate prevention require authenticated database execution.

### Following, friends and discovery

- PASS source: Follow/unfollow, friend request/RPC, friend list, outgoing/incoming states, privacy-aware public people search, and Explore routes exist.
- BLOCKED live: Relationship lifecycle, duplicate prevention, and friend Realtime require two authenticated accounts.

### Messaging

- PASS source: Conversation list, direct/group conversation, send/edit/delete/reply/reaction/attachment/report/block UI and handlers exist.
- BLOCKED live: Realtime, unread counts, read receipts, attachments, and cross-user delivery require live accounts.

### Notifications

- PASS source: Dropdown, notification page, read/unread, mark-all, delete, preferences, and Realtime subscriptions exist.
- BLOCKED live: Trigger-generated rows, unread counts, live mark-read, and preferences require live authentication.

### Profile and saved posts

- PASS source: Profile editor, media upload, profile visibility, exact saved-post anchors, private/follower profile route guards, and saved page exist.
- BLOCKED live: Public/follower/private profile access, media direct URLs, saved persistence, and profile updates.

## Tests Executed

- PASS: `npm run typecheck`
- PASS: `npm run build`
- PASS: Workspace diagnostics
- PASS: Real ThemeToggle click from public header to dark and refresh persistence
- PASS: Real ThemeToggle click from dark to light and refresh persistence
- PASS: `/feed`, `/explore`, `/friends`, `/notifications` unauthenticated route guards return `307` to `/login`
- PASS: Server log diagnosis filtered for real root-cause errors
- PASS: Live read-only PostgREST probes reproduced the missing Social relations and confirmed `homepage_sections` is reachable.
- PASS: The indexed homepage CMS query and homepage route both return `200`.
- BLOCKED: Focused ESLint because the available local command resolves ESLint 6.4.0 instead of project ESLint 10 flat config
- BLOCKED: Authenticated database operations and Storage upload tests due to missing authorized test accounts
- BLOCKED: Two-account friend/messaging/notification tests due to missing second authorized account
- BLOCKED: Mobile/authenticated browser layout test due to no authenticated session

## Exact Remaining Blockers

1. No shared authenticated browser session.
2. No deliverable test-account credentials or test inbox.
3. No second authorized test account.
4. No approval to apply Social migrations or create/remove live test data.
5. Project ESLint invocation/tool resolution is broken relative to the flat config.
6. Supabase CLI unavailable, preventing linked migration history and dry-run checks.
7. Backup availability cannot be verified; no local dump/backup artifact exists.
8. The migration contains non-idempotent policy creation on manual re-execution and needs review before application.
9. No privileged database connection is configured to inspect `pg_catalog`, validate the migration against the live schema, or apply it.

## Steps to Run and Verify

1. Keep the existing server on `localhost:3000`.
2. Sign in with an authorized isolated test account in the shared browser.
3. Open `/feed`, create text and image posts, and refresh.
4. Test like, comment, reply, edit, delete, save, and report.
5. Sign in with a second authorized account for follow, friend, messaging, and notification tests.
6. Test private/follower/public profile and direct profile-media URLs.
7. Test Dark and Light in the workspace header and refresh after navigation.
8. Repair the project ESLint executable resolution and run changed-file lint.
9. Install/authenticate the Supabase CLI in the trusted environment, confirm a recoverable backup, run `supabase migration list --linked`, and inspect the dry-run output.
10. Review/fix migration re-execution behavior; only then run `supabase db push --linked --dry-run` and proceed if it proposes only the intended migration.
11. Apply through an authorized database owner, verify tables/RLS via `pg_catalog`, confirm schema cache refresh, and rerun authenticated feed/post persistence tests.

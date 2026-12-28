# EVENTIFY Social Master Audit

Audit date: 2026-12-21
Scope: Existing Social implementation in `/home/sabbir/Music/eventify`
Server state: Existing server on `localhost:3000`; no additional server or migrations started/applied.

## Method

Audit covered Social routes, components, server actions, Supabase migrations, RLS, Storage, Realtime, theme, profile privacy/media, navigation, and live source diagnostics. Live database writes were not performed because no authorized test-account credentials or second account were available.

## Critical / High Findings

### 1. Post visibility is incomplete

- Root cause: Post creation only emits `public` or `community`; `followers` is declared in the posts constraint but `can_access_social_post` excludes it.
- Affected: `src/app/actions/social.ts`, `src/components/social/social-feed.tsx`, `src/app/(workspace)/feed/page.tsx`, `supabase/migrations/20261218170000_community_discovery_and_discussions.sql`, `supabase/migrations/20261219085000_pre_deployment_security_patch.sql`
- Database: `posts.visibility`, `user_follows`, `can_access_social_post`
- Security: A follower-only post mode would be inconsistent across insert/query/RLS and may expose or hide data incorrectly.
- Required: Add an approved additive migration for followers visibility, then update composer/feed/attachment/reaction/comment/save policies consistently.
- Test: User A creates public/follower/community posts; User B only receives posts it is authorized to access.
- Status: NOT IMPLEMENTED / migration approval pending.

### 2. Post edit falsely reports success

- Root cause: `editPost` checks the update error only and does not verify a row was returned.
- Affected: `src/app/actions/social.ts`
- Database: `posts`, `posts` RLS, owner checks
- Security: Cross-user or stale post edits can appear successful.
- Required: Update with `.select("id").maybeSingle()` and return an error if no row is returned.
- Test: Attempt edit of another user’s post and a deleted post; both must return errors.
- Status: FAIL.

### 3. Post delete does not remove media safely

- Root cause: `deletePost` deletes only the post row. Attachment cascade removes database rows but leaves Storage objects.
- Affected: `src/app/actions/social.ts`, `src/components/social/social-feed.tsx`, `post-attachments` bucket
- Database: `posts`, `post_attachments`, Storage objects
- Security: Deleted media remains as orphaned private data and storage residue.
- Required: Fetch attachment paths, delete row, then remove objects; surface cleanup failure and use compensating cleanup.
- Test: Create image post, delete it, verify row, attachment row, and Storage object are absent.
- Status: FAIL.

### 4. Composer is incomplete

- Root cause: Composer is expanded only after focus, accepts one file, has no preview/remove control, no mentions UI, no visible visibility selector, and avatar is only a letter rather than the resolved profile avatar.
- Affected: `src/components/social/social-feed.tsx`
- Database: `posts`, `post_attachments`, profile media
- Security: No direct privacy bypass, but duplicate/invalid upload behavior and usability remain risks.
- Required: Keep publish visible, add preview/remove, multiple supported files, visibility control, mentions/hashtag support, duplicate guard, and resolved avatar.
- Test: Publish text and image posts; preview/remove; submit once; refresh and verify persistence.
- Status: FAIL.

### 5. Feed is public-only and unpaginated

- Root cause: Feed hard-filters `visibility = public` and limits 30 rows without cursor pagination.
- Affected: `src/app/(workspace)/feed/page.tsx`
- Database: `posts`, `can_access_social_post`, follows, communities
- Security: Does not implement follower/community personalized semantics consistently.
- Required: Add stable latest/following feed modes, accessible visibility query, cursor pagination, loading/error/retry states.
- Test: Public/follower/community posts authorized for the viewer appear exactly once and older posts paginate.
- Status: FAIL.

### 6. Comment, reaction, and save cross-user Realtime is incomplete

- Root cause: No Social Realtime subscriptions for posts, likes, comments, or saved posts.
- Affected: Social feed/Saved/Explore components
- Database: Relevant tables and publication state
- Security: Not a direct RLS bypass, but stale counts are a functional defect.
- Required: Publish authorized tables and subscribe only to owned/visible content, or provide a reliable refresh mechanism.
- Test: Two browsers mutate a post; counts/comments update without a manual reload.
- Status: BLOCKED / live publication unverified.

### 7. Live notification preference insert path is unverified

- Root cause: UI uses upsert, while migration source grants select/update and a trigger is intended to initialize rows.
- Affected: `src/components/notifications/notification-center.tsx`, notification migration
- Database: `notification_preferences`
- Security: Fresh/missing rows can fail or lack preferences.
- Required: Verify live row initialization and add an insert policy/RPC if missing.
- Test: Delete a test row and update one preference as a fresh account.
- Status: BLOCKED / live database not available.

### 8. Profile/privacy behavior is only partially verified

- Root cause: Public profile query fetches all profile fields and does not explicitly select or enforce `profile_visibility` in the page query.
- Affected: `src/app/(workspace)/users/[username]/page.tsx`, profile media resolver, profile migration
- Database: `profiles.profile_visibility`, `user_follows`, `profile-media`
- Security: Private/follower profile access and canonical media authorization require live RLS verification.
- Required: Explicitly enforce page visibility server-side and in RLS, never expose protected fields or legacy URLs.
- Test: Public/follower/private owner/non-follower users access profile and direct media.
- Status: BLOCKED / live credentials unavailable.

## Medium Findings

### 9. Saved-post navigation

- Root cause: Every saved result links to `/feed` instead of `/feed#post-id`.
- Affected: `src/app/(workspace)/saved/page.tsx`
- Required: Add exact post anchors and ensure feed retains enough/paginated data to display it.
- Status: FAIL.

### 10. Feed and profile counts use independent queries

- Root cause: Counts are computed from loaded detail sets and can be incomplete if detail queries fail.
- Affected: `src/app/(workspace)/feed/page.tsx`
- Required: Keep primary rows authoritative and use accurate database counts or constrained detail loads.
- Status: FAIL.

### 11. Post attachment edit support missing

- Root cause: Editing UI has no add/remove/replace controls.
- Affected: Social feed and Social server actions
- Required: Implement attachment management and cleanup.
- Status: NOT IMPLEMENTED.

### 12. Multiple images are unsupported

- Root cause: Composer and post action accept one `attachment` entry.
- Database: `post_attachments` supports multiple rows, but UI/action does not.
- Required: Accept and process multiple files with per-file validation and compensating cleanup.
- Status: NOT IMPLEMENTED.

### 13. Messaging send/delete cleanup is only compensating

- Root cause: Storage upload occurs before RPC send; RPC failure removes the file, but delete first removes the message and only then Storage.
- Affected: `src/components/messaging/messaging-workspace.tsx`
- Required: Prefer server/database RPC for message+attachment metadata or implement explicit compensation and orphan cleanup.
- Status: PARTIAL.

### 14. Notification triggers and preferences require live verification

- Source has follow, like, comment, reply and notification preference triggers; live table publication and trigger state are unverified.
- Status: BLOCKED.

### 15. Settings is incomplete

- Root cause: `/settings` only links Profile/Notifications and displays theme.
- Affected: `src/components/section-page.tsx`
- Required: Add persistent account/privacy/block/preferences surfaces where schema supports them.
- Status: NOT IMPLEMENTED.

## Low / UI Findings

- Profile save error text uses a dark-only `rose-200` style in light/dark contexts.
- Messaging and notification notices need semantic light/dark variants.
- Feed loading skeleton and post card mobile layout need responsive verification.
- Theme toggle can be verified statically, but actual persistence remains blocked by authentication.

## Live Verification Status

No live authenticated database mutations were performed. Migrations may be partially applied. The following require live SQL/dashboard verification:

- `storage.buckets.public` and MIME/size configuration
- `pg_publication_tables` for Social/Messaging/Notifications
- RLS policies for every Social table
- Notification preference row initialization and insert path
- Profile visibility/profile-media behavior
- Current live schema for followers posts and private post access

No historical migrations will be modified; only approved additive migrations may be created.

## Implementation Update

- COMPLETED SOURCE: Post edit now verifies a returned owner row.
- COMPLETED SOURCE: Post delete removes referenced Storage objects and verifies post deletion.
- COMPLETED SOURCE: Composer has resolved avatar, multiple image/video selection, previews/removal, visibility validation, and publish feedback.
- COMPLETED SOURCE: Latest/following feed modes and older-post loading were added.
- COMPLETED SOURCE: Saved-post cards link to exact post anchors.
- COMPLETED SOURCE: Explore includes privacy-aware public people search using `search_public_people`.
- COMPLETED SOURCE: Direct profile routes enforce private/follower visibility.
- PASSED: TypeScript, production build, workspace diagnostics, and unauthenticated route guards.
- BLOCKED: Authenticated mutations, live RLS/Storage/Realtime, profile-media direct access, and end-to-end database persistence.

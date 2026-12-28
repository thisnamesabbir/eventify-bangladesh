# Social Platform Audit

Audit date: 2026-12-21
Project: `/home/sabbir/Music/eventify`
Scope: read-only Phase 1 audit. No SQL or live Supabase access was performed.

## 1. Feed Failure

**Problem:** `/feed` can show "The feed could not be loaded" or "Some profile, reaction, or discussion details could not be loaded." 

**Root causes:**
- The feed runs many independent Supabase queries. One detail query failure sets `feedDetailsFailed` even though posts may load.
- The page resolves post authors, attachments, likes, comments, and saved-posts separately. Missing migrations or RLS failures affect each result independently.
- Profile/avatar resolution uses the newer profile-media helper and may fail for private or legacy values.
- Community and event sidebar queries are included as independent detail failures but do not prevent posts from loading.

**Affected files:**
- `src/app/(workspace)/feed/page.tsx`
- `src/components/social/social-feed.tsx`
- `src/app/actions/social.ts`
- `src/lib/profile-media/server.ts`
- `supabase/migrations/20261218000000_social_platform_core.sql`
- `supabase/migrations/20261218120000_social_content_visibility_safety.sql`
- `supabase/migrations/20261218170000_community_discovery_and_discussions.sql`

**Required fix:**
- Treat posts as the primary query and detail queries as optional.
- Separate `postsResult.error` from detail-query errors.
- Add retry and explicit loading states.
- Avoid query assumptions for profile-media until migration state is live-verified.

**Status:** PARTIAL / live database verification required.

## 2. Post Creation

**Evidence:**
- `PostComposer` calls `createPost`.
- `createPost` inserts `posts`, then optionally uploads attachment and `post_attachments`.
- It removes the post and/or object on attachment failures.

**Files:**
- `src/components/social/social-feed.tsx`
- `src/app/actions/social.ts`

**Risks:**
- Post and attachment insert are not one database transaction.
- Partial state cleanup is application-level and can leave an orphan if Storage cleanup fails.
- Live RLS and `post_attachments` Storage policies may differ from source.

**Status:** PARTIAL.

## 3. Likes, Saves, Comments

**Evidence:**
- Likes/saves are checked, inserted, or deleted directly in server actions.
- Comments are inserted with `parent_id` support.
- No edit/delete comment actions were found.
- Post edit/delete actions exist and are owner-scoped.

**Status:** PARTIAL; comment edit/delete MISSING.

## 4. Friends and Following

**Evidence:**
- `user_follows` exists with PK `(follower_id, following_id)`.
- Friend requests and friendships use dedicated tables/RPCs.
- Messaging workspace implements request, accept, reject, cancel, remove, block, and unblock handlers.

**Status:** PARTIAL; live RPC/RLS verification required.

## 5. Explore and Saved

**Evidence:**
- Explore loads topic posts and discovery records.
- Saved posts reads `saved_posts` and maps post details.
- `savedPosts` page exists.

**Status:** PARTIAL; live query details unverified.

## 6. Messaging

**Evidence:**
- Conversations, conversation members, direct messages, reactions, attachments, and block tables exist.
- Messaging component uses RPCs and direct table updates.
- Realtime subscriptions exist for messages and conversation updates.

**Status:** PARTIAL; live Realtime publication and RLS unverified.

## 7. Notifications

**Evidence:**
- Notification and preference tables exist.
- Notification bell loads unread/count and preferences.
- Mark-read RPCs exist.
- Notification triggers exist for follows, messages, posts, comments, and official announcements.

**Status:** PARTIAL; live trigger/RLS verification required.

## 8. Theme

**Root cause:**
- `next-themes` is configured with `defaultTheme="light"` and `enableSystem={false}`.
- This disables system mode and forces light as the initial theme.
- Persistence is browser-local, not account-wide.

**Status:** BROKEN for system preference; toggle itself uses `resolvedTheme` and `setTheme` and is usable for manual light/dark.

## 9. Security

### Confirmed source controls

- Posts are author-owned for edit/delete.
- Community/private post RLS is scoped.
- Likes/comments/saves have owner or active-account policies.
- Messaging requires conversation membership and block checks.
- Friends/follows use RLS and self/follower checks.

### Remaining live risks

- Migration state may differ from source.
- Storage bucket policies may differ or be missing.
- Realtime publication may not include required tables.
- Comment/reaction relationship policies may be replaced by later migrations.
- Profile media legacy URLs may still bypass privacy; the new resolver mitigates recognized canonical paths but legacy values remain a live backward-compatibility dependency.

## 10. Database Migration Dependency Map

- `20261218000000_social_platform_core.sql`: posts, follows, likes, comments, saves, reports.
- `20261218120000_social_content_visibility_safety.sql`: safety policies and moderation.
- `20261218170000_community_discovery_and_discussions.sql`: latest social post visibility and community access.
- `20261215030000_friends_and_messaging.sql`: friendships, conversations, direct messages.
- `20261215060000_notifications_discovery_certificates.sql`: notifications and preferences.
- `20261219085000_pre_deployment_security_patch.sql`: latest private post access patch.

## 11. Implementation Priority

1. Theme system enable system preference and persistence.
2. Feed primary posts query with independent detail retry behavior.
3. Comment edit/delete actions.
4. Post attachment and feed refresh reliability.
5. Following/friend UI and RPC error handling.
6. Explore/saved query reliability.
7. Messaging realtime and unread behavior.
8. Notifications read/realtime behavior.

No database migration is necessary for the first UI/feed/theme repair unless live RLS/RPC verification identifies a missing migration.

## Implementation Update

- COMPLETED: System theme preference enabled.
- COMPLETED: Feed posts separated from optional detail-query failures.
- COMPLETED: Owner-authorized comment edit and delete server actions and UI controls.
- PASSED: TypeScript typecheck.
- PASSED: Next.js production build.
- OPEN: Live Supabase RLS, Storage, Realtime, notification trigger, and authenticated browser mutation verification.

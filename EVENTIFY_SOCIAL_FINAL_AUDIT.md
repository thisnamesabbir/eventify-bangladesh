# EVENTIFY Social Final Audit

Date: 2026-12-21
Project: `/home/sabbir/Music/eventify`
Server: Existing `http://localhost:3000`

## Audit Scope

Reviewed Social routes, components, server actions, navigation, Supabase migrations, RLS, Storage, Realtime, profile/privacy, theme, and build/runtime behavior.

## Confirmed Implemented

- Explicit Create Post button opens and focuses the composer.
- Cancel resets the composer and selected previews.
- Text posts, category, hashtags, external link, public/community visibility, and up to four image/video attachments are supported in source.
- Publishing validates identity, content, link, file count, size, MIME type, and post ownership.
- Upload failure cleans uploaded objects and deletes the post.
- Post edit verifies that an owner row was updated.
- Post delete loads attachments, deletes the owner post, and removes Storage objects.
- Existing owned attachments can be removed through a server action.
- Like/save/comment/follow actions exist with server authentication and RLS-dependent database operations.
- Comment edit/delete actions verify ownership.
- Explore includes privacy-aware public people search.
- Private/follower profile routes enforce server-side profile visibility.
- Theme provider uses system fallback and manual persistence through `next-themes`.
- Social navigation includes Feed, Explore, Following, Friends, Saved, Messages, Notifications, Profile, Settings, Teams, and Discover.

## Source Defects / Gaps

- Institution search is not included by the existing `search_public_people` RPC.
- Follower-only posts are not safe until an approved migration updates `can_access_social_post` and all dependent policies.
- Social feed/social action Realtime subscriptions are incomplete.
- Notification preference insert behavior depends on live account initialization and a live RLS check.
- Live messaging and notifications need two authenticated test accounts and Realtime verification.
- Upload progress is represented by publish pending state only; byte-level browser upload progress would require direct browser uploads and a storage protocol change.
- Comment report UI/backend is not present as an existing comment-report table in source.
- Trending popularity is not calculated because there is no verified live popularity data source.

## Security State

- Server actions re-read the authenticated user and include owner constraints.
- RLS is not disabled by this work.
- No service-role credential is used in browser code.
- No historical migration was modified or applied.
- Canonical profile-media resolution remains signed-URL based.
- Live private media, live RLS, live Storage, and live Realtime behavior remain unverified.

## Database Approval Items

- Follower-only social post access policy.
- Institution-aware public people search RPC.
- Notification preference insert guarantee.
- Social table Realtime publication if not live-enabled.

These require owner review and explicit migration approval.

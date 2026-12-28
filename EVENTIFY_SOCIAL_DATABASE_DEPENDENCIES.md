# EVENTIFY Social Database Dependencies

Audit date: 2026-12-21
Status: Source audit complete; live database verification blocked by missing authorized test credentials.

## Core tables

- `profiles`: identity, profile privacy, avatar/cover canonical paths
- `posts`: public/community/follower visibility declaration, moderation, featured/pinned fields
- `post_attachments`: one or more media rows per post
- `post_likes`: primary key `(post_id,user_id)`
- `post_comments`: author, parent reply, moderation
- `saved_posts`: primary key `(post_id,user_id)`
- `post_reports`: unique `(post_id,reporter_id)`
- `user_follows`: primary key `(follower_id,following_id)`
- `friend_requests`, `friendships`, `blocked_users`
- `conversations`, `conversation_members`, `direct_messages`, `message_attachments`, `message_reactions`
- `notifications`, `notification_preferences`

## Storage

- `post-attachments`: image/video, 20 MB, private route use
- `profile-media`: private after private-media migration, 5 MB, canonical owner paths
- `direct-message-uploads`: private, 10 MB

## RLS and access functions

- `public.is_active_account()`
- `public.can_access_social_post(uuid)`
- `public.is_community_member(uuid)`
- `public.is_conversation_member(uuid)`
- `public.is_conversation_blocked(uuid)`
- Profile visibility checks in profile/media policies

## Realtime

- Friend requests and friendships: migration adds Realtime publication entries.
- Direct messages/conversations/reactions: migration adds publication entries where supported.
- Notifications: notification table filter subscriptions exist in source UI.
- Posts, post likes, post comments, saved posts: no clear Social publication evidence found in source migrations.

## Pending migration decisions

No migration is currently approved. A migration may be required for:

1. Enforcing follower-only posts in `can_access_social_post` and attachment/reaction/comment/save policies.
2. Enforcing block restrictions consistently in Social post access if live migration state differs.
3. Guaranteeing notification preference insert permissions for fresh accounts.
4. Adding Social post/reaction/comment/saved Realtime publication entries if live publication is absent.
5. Adding a transactional post-with-attachments RPC if partial upload cleanup is not sufficiently safe.

## Approval rule

Any migration must be additive, preserve historical migrations, and be reviewed before applying to the connected project.

## Live Probe Update (2026-12-21)

- Configured project ref from `.env.local`: `mjwgrgkljkvzlflnxbzq` (target confirmation still required).
- PostgREST returns `404` schema-cache errors for `posts`, `user_follows`, `post_attachments`, `post_likes`, `post_comments`, `saved_posts`, and `post_reports`.
- `homepage_sections` and `website_settings` return `200`; friend/notification relations return permission denied for anon.
- `profiles.profile_visibility`, `communities.is_official`, and `communities.is_discoverable` are absent from the exposed schema.
- Privileged SQL/catalog and Supabase migration-ledger access is unavailable, so physical table absence versus stale PostgREST schema cache cannot be distinguished conclusively.
- Prepared `supabase/migrations/20261221000000_restore_social_core_schema.sql`; status **NOT APPLIED** pending explicit confirmation of the target project and authorized owner migration access.

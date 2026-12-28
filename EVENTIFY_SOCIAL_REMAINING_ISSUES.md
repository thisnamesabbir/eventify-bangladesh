# EVENTIFY Social Remaining Issues

Date: 2026-12-21

## BLOCKED

- Authenticated post text/image/video creation and refresh persistence.
- Live like/unlike/comment/reply/edit/delete/save persistence.
- Live follow/unfollow/follower counts.
- Complete friend-request and removal lifecycle with two accounts.
- Live Explore and institution search behavior.
- Live messaging send/receive, attachments, unread counts, read receipts, and Realtime.
- Live notification generation, unread badge, mark-read, delete, and preferences.
- Public/follower/private profile and direct profile-media authorization.
- Dark/light browser persistence after navigation and refresh in an authenticated session.
- Mobile browser and console validation with real data.

Exact blocker: No authorized test accounts or deliverable email inboxes are available, and the shared browser is unauthenticated.

## NOT IMPLEMENTED / MIGRATION-GATED

- Follower-only post visibility.
- Institution filtering in public people search.
- Comment reports without an existing comment-report table.
- Trending post ranking without an existing verified aggregation model.
- Social Realtime for post/like/comment/save rows if live publication is absent.
- Byte-level upload progress for Server Action file uploads.

## Tooling Issue

The local `npm run lint -- <files>` command resolves ESLint 6.4.0 and cannot consume `eslint.config.mjs`, despite the project declaring ESLint 10 dependencies. `npm run typecheck`, `npm run build`, workspace diagnostics, and runtime auth guards pass.

## Required Approval / Credentials

1. Two authorized isolated test accounts.
2. Authorization to create and remove test records and Storage objects.
3. Owner approval for any additive Supabase migration.
4. Local/project ESLint toolchain repair so ESLint 10 runs the flat config.

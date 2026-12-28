# EVENTIFY User Panel Complete Audit

Audit date: 2026-12-20
Project: `/home/sabbir/Music/eventify`
Scope: read-only Stage A audit. No application source files, migrations, RLS policies, Supabase settings, or live data were modified.

## 1. Baseline

- Project root: `/home/sabbir/Music/eventify`
- Stack: Next.js 16.5.1, React 19, TypeScript, Supabase SSR/Auth/PostgreSQL/Storage/Realtime
- User workspace pages: 28
- Authentication pages: 4
- Marketing pages: 20
- Component files: 55
- Migration files: 26
- Package test script: none configured
- `npm run typecheck`: passed
- ESLint: 0 errors, 1 existing unused-import warning in `src/app/(admin)/admin/page.tsx`
- No live Supabase workflow was executed in this Stage A audit.

## 2. Status Summary

| Status | Count range | Meaning |
|---|---:|---|
| WORKING | 0 | No feature is marked working without isolated live end-to-end verification |
| PARTIAL | 38 | UI and source/backend contracts exist, but live database or workflow verification is incomplete |
| BROKEN | 6 | Source or database contract evidence indicates a definite failure or mismatch |
| MISSING | 5 | No credible implementation or dedicated database contract was found |
| BLOCKED | 6 | Live database, external email/storage/realtime configuration, or migration state prevents verification |

Because live Supabase behavior was not exercised, most implemented features remain PARTIAL or BLOCKED rather than WORKING.

## 3. Feature Inventory

### Authentication and account

| Feature | Route | Frontend | Backend / Database | Status | Root cause or required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Login | `/login` | `src/components/auth/forms.tsx`, `src/app/actions/auth.ts` | Supabase Auth `signInWithPassword`, `profiles.account_status` | PARTIAL | Live email confirmation, profile trigger, and account status are unknown | Sign in, reject bad password, preserve session, redirect to `/feed` |
| Sign up | `/register` | auth forms and register page | `is_username_available`, Auth `signUp`, auth-user profile trigger | PARTIAL | Username RPC and profile trigger may be missing; live registration settings unknown | Register, receive verification, create exactly one profile and default memberships |
| Forgot password | `/forgot-password` | auth forms/action | `resetPasswordForEmail` | PARTIAL | Email delivery/configuration is external and unverified | Request reset, receive email, open reset callback, update password |
| Password update | `/reset-password` | reset page/forms/action | `supabase.auth.updateUser` | PARTIAL | Reset callback/session exchange and profile/status state are unverified | Update password, sign out, sign in with new password |
| Email verification/resend | `/register`, `/auth/callback` | auth forms/action, callback route | Supabase Auth | BLOCKED | Email provider and Auth redirect allowlists require live configuration | Verify link, resend verification, reject invalid callback |
| Logout | Workspace shell | `src/app/actions/auth.ts`, workspace/admin shells | `supabase.auth.signOut` | PARTIAL | Session cookie cleanup and redirect behavior need browser verification | Sign out, refresh protected route, confirm redirect to login |
| Protected routes | Workspace/admin/auth layouts | `src/proxy.ts`, `src/lib/auth/current-user.ts` | Supabase claims, profiles, user_roles | PARTIAL | Source checks exist, live profile/role/migration state is unknown | Anonymous and suspended users cannot enter protected routes |
| Username uniqueness | Register/profile | auth/profile actions | `is_username_available`, profile uniqueness constraints | PARTIAL | RPC application and live uniqueness constraint are unknown | Reserve username, reject duplicate, update valid new username |

### Profile

| Feature | Route | Frontend | Backend / Database | Status | Root cause or required fix | Acceptance test |
|---|---|---|---|---|---|---|
| View profile | `/profile` | `src/app/(workspace)/profile/page.tsx`, profile editor | `profiles` | PARTIAL | Live profile row and RLS are unknown | Existing profile loads after refresh |
| Edit profile | `/profile` | profile editor and auth action | `profiles` update | PARTIAL | Source trusts external avatar/cover URLs; no actual image upload | Save each field and confirm refresh persistence |
| Username change | `/profile` | profile editor | `is_username_available`, `profiles.username` | PARTIAL | Live uniqueness and profile visibility behavior unverified | Valid change persists; duplicate is rejected |
| Profile picture | `/profile` | profile editor | URL field only | MISSING/BROKEN | No Storage upload implementation; no profile-images bucket call | Upload valid image, display it, reject oversized/type-invalid files |
| Cover photo | `/profile` | profile editor | URL field only | MISSING/BROKEN | No Storage upload implementation | Upload valid cover, display after refresh, remove safely |
| Privacy visibility | `/profile`, public users | profile fields/actions/migrations | `profile_visibility` and RLS | PARTIAL | Live privacy migration and block/privacy behavior unverified | Public/followers/private fields are inaccessible where required |
| Followers/following | `/following`, public profiles | social and follow components | `user_follows` | PARTIAL | Live RLS and record consistency unverified | Follow/unfollow updates both lists and counts |
| User activity/posts | `/users/[username]` | public profile page | posts and profile joins | PARTIAL | Live post visibility and privacy policies unverified | Own/authorized posts appear; blocked/private users do not expose data |

### Social feed and interaction

| Feature | Route | Frontend | Backend / Database | Status | Root cause or required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Create post | `/feed`, `/explore` | `src/components/social/social-feed.tsx`, social action | `posts`, `post_attachments`, Storage `post-attachments` | PARTIAL | Live RLS, storage bucket, and attachment cleanup not verified | Publish text, refresh, confirm author/count/category |
| Edit own post | `/feed` | PostCard | `posts.update` filtered by author | PARTIAL | Update success should be confirmed by returned row; live RLS unknown | Edit caption/category/link and refresh |
| Delete own post | `/feed` | PostCard | `posts.delete` filtered by author | PARTIAL | Storage attachment cleanup and live cascade behavior unverified | Delete post and confirm it cannot reload |
| Share post link | `/feed` | PostCard | Browser Web Share/Clipboard | PARTIAL | Hash route is not a dedicated post detail; share fallback works only as browser support | Copy/share real `post-id` link and open it |
| Individual post view | `/feed#post-id` | no dedicated post route | posts query and feed hash | PARTIAL | No `/posts/[id]` route; hash-only behavior is incomplete | Direct URL opens and scrolls to the exact post |
| Like/unlike | `/feed`, `/explore` | social action/server action | `post_likes` PK/unique constraint | PARTIAL | Live duplicate constraint and RLS unverified | Like once, unlike, counts remain accurate |
| Save/unsave | `/saved` | social action | `saved_posts` | PARTIAL | Live RLS and refresh behavior unverified | Save, appear in `/saved`, unsave, disappear |
| Comment | `/feed` | PostCard and social action | `post_comments` | PARTIAL | Live comment RLS and parent/reply behavior unverified | Submit, refresh, nested reply appears correctly |
| Edit comment | `/feed` | no edit control/action | `post_comments` update contract | MISSING | No edit comment server action or UI was found | Edit own comment and refresh |
| Delete comment | `/feed` | no delete control/action | `post_comments` delete contract | MISSING | No delete comment server action or UI was found | Delete own comment and refresh |
| Report post | `/feed` | PostCard/social action | `post_reports` | PARTIAL | Duplicate report handling and live unique constraint unknown | Submit one report, reject duplicate/invalid request |
| Follow/unfollow | Feed/profile/discovery | social action | `user_follows` | PARTIAL | Live RLS and privacy behavior unverified | Follow, unfollow, update counts/list |
| Replies | `/feed` | UI `parentId` support | `post_comments.parent_id` | PARTIAL | Source has reply state, but live comment/reply loading and ownership unverified | Reply to comment, reload, preserve thread |

### Messaging and notifications

| Feature | Route | Frontend | Backend / Database | Status | Root cause or required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Conversation list | `/messages` | messaging workspace | `conversation_members`, `conversations` | PARTIAL | Realtime/list state and live RLS unverified | Only participants see and open conversations |
| Direct conversation | `/messages` | messaging workspace | `create_direct_conversation` RPC | PARTIAL | Live RPC migration/signature and friend requirements unverified | Create once, reopen same conversation, no duplicate |
| Group conversation | `/messages` | messaging workspace | `create_group_conversation` RPC | PARTIAL | Target member privacy and live RPC behavior unverified | Create group, add valid users, only members access |
| Send message | `/messages` | messaging workspace | `send_direct_message` RPC | PARTIAL | Live RPC, blocked-user guard, attachment cleanup unverified | Send text, refresh, another participant receives |
| Edit/delete message | `/messages` | messaging workspace | direct table update/delete | PARTIAL | Direct REST operations depend on live RLS and ownership policies | Edit/delete own message only |
| Realtime receive | `/messages` | messaging workspace subscriptions | Supabase Realtime | BLOCKED | Publication/RLS/realtime enablement and reconnect behavior unverified | Two sessions exchange messages without refresh |
| Attachments | `/messages` | messaging workspace | `direct-message-uploads`, `message_attachments` | PARTIAL | Live bucket/policy/RLS and cleanup unverified | Upload allowed type, download participant-only, delete safely |
| Block/unblock | `/messages` | messaging workspace | `block_user`, `blocked_users.delete` | PARTIAL | Live block-send guard unverified | Blocked user cannot send/start/access private conversation |
| Friend requests | `/messages`, `/friends` | messaging workspace | `friend_requests`, friendships/RPCs | PARTIAL | Live RPC migrations and duplicate race handling unverified | Send/accept/reject/cancel/remove friend |
| Message reports | `/messages` | messaging workspace | `message_reports` | PARTIAL | Live report RLS and duplicate constraints unverified | Submit valid report, avoid fake success |
| User reports | `/messages` | messaging workspace | `user_reports` | PARTIAL | Live report RLS unverified | Report user once, confirm persistence |
| Notification list | `/notifications` | notification center/workspace | `notifications` | PARTIAL | Live trigger creation and RLS unverified | Relevant actions create notifications |
| Read/unread | `/notifications` | notification center | `set_notification_read`, mark-all | PARTIAL | RPC deployment and stale state unverified | Mark/read-all updates persistence |
| Notification navigation | `/notifications` | notification center | notification `href` | PARTIAL | Some notification links depend on route/data existence | Every notification opens the correct destination |
| Notification preferences | `/settings` | generic settings page and notification table | `notification_preferences` | PARTIAL | No dedicated preference editor was found beyond generic settings links | Save preferences and confirm only user's row changes |

### Communities

| Feature | Route | Frontend | Backend / Database | Status | Root cause or required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Browse/search communities | `/communities`, `/community` | community directory/workspace | `search_community_directory`, `communities` | PARTIAL | Live RPC/table state and latest discovery migration unknown | Search/filter public and authorized private communities |
| Create community | `/community` | community workspace direct insert | `communities.insert`, `create_community_defaults` | PARTIAL/BROKEN | Live insert policy and latest migration state unverified; source issue was previously identified | Create, receive owner membership, refresh, display in discovery |
| Edit community | `/community` | community workspace direct update | `communities.update` RLS | PARTIAL | Owner/moderator authorization and live grant state unverified | Authorized update persists; ordinary user fails |
| Delete community | `/community` | community workspace direct delete | `communities.delete` RLS | PARTIAL | Official community and owner protections depend on live migration | Owner deletes ordinary community; Open World impossible |
| Join public community | `/communities` | community directory/workspace | `join_public_community` | PARTIAL | Live RPC and unique membership constraint unknown | Join once, refresh, no duplicate membership |
| Request private community | `/communities` | community directory/workspace | `request_private_community_membership` | PARTIAL | Live RPC/latest patch unknown | Submit one pending request, reject duplicates |
| Approve/reject join request | `/community` | community workspace | `respond_private_community_membership` | PARTIAL | Live RPC and active account/role guard unknown | Approved user becomes member; reject leaves absent |
| Leave ordinary community | `/community` | `leave_community` RPC | `community_members` latest delete protection | PARTIAL | Latest migration application unknown | Member leaves; owner cannot leave until transfer/delete |
| Member list/roles | `/community` | community workspace | `community_members`, `set_community_member_role` | PARTIAL | Owner hierarchy and latest role migration unknown | Only owner changes moderator role; peer moderator blocked |
| Channels | `/community` | community workspace | `community_channels`, channel-member RLS/RPCs | PARTIAL | Live grants/policies and realtime unknown | Create restricted channel, grant/revoke access |
| Community messages | `/community` | community workspace RPC/direct queries | `send_community_message`, `community_messages` | PARTIAL | Latest official announcement guard and live RPC unknown | Send/edit/delete/report, realtime, participant-only access |
| Community reactions | `/community` | direct table insert/delete | `community_message_reactions` | PARTIAL | Live RLS/unique constraint unknown | Toggle once, count updates after refresh |
| Moderation/ban/mute/remove | `/community` | `moderate_community_member` RPC | `community_members`, `community_bans` | PARTIAL | Live hierarchy migration and direct DELETE state unknown | Owner/authorized moderator hierarchy behaves correctly |
| Official community protection | `/community` | UI plus migrations | `is_official`, owner/triggers/policies | BLOCKED/BROKEN | Source creates "EVENTIFY OFFICIAL", not Open World; live name/data unknown | Exactly one Open World, all eligible users backfilled, permanent |

### Open World

| Feature | Route | Frontend | Backend / Database | Status | Root cause or required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Canonical Open World community | `/communities`, `/community` | no dedicated Open World UI | Source only `EVENTIFY OFFICIAL` / `eventify-official` | MISSING/BROKEN | No migration or UI creates/name-protects Open World | Exactly one canonical row named Open World |
| Existing-user backfill | Database lifecycle | profile/official migration trigger | `add_active_members_to_official_community` | BLOCKED | Only source official-community migration; live existing users unknown | Every eligible active profile appears once |
| New-user enrollment | Auth | Auth profile trigger | `add_active_user_to_official_community` | BLOCKED | Live trigger and official community identity unknown | New active profile receives one membership |
| Permanent leave protection | `/community`, direct REST/RPC | `leave_community`, delete trigger/policy | `communities.owner_id`, `community_members` | BLOCKED/BROKEN | Source official protection exists, but wrong name and live migration unknown | Ordinary member/direct DELETE/RPC cannot remove own official membership |
| Permanent rename/delete protection | Community/admin | official community guard | official flag/identity triggers and RLS | BLOCKED/BROKEN | Existing official name differs from requested Open World | Rename/delete/disable fails at backend |

### Teams

| Feature | Route | Frontend | Backend / Database | Status | Root cause or required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Discover teams | `/teams` | team workspace | `teams`, `team_categories`, category/RLS | PARTIAL | Live schema/data/storage unknown | Search/filter/pagination return real teams |
| Create/edit team | `/teams` | team workspace | `create_team`, `update_team`, direct fallback insert | PARTIAL/BROKEN | Component can fall back to direct insert in one path; live RPC/RLS consistency unknown | RPC/direct owner rules create one real team only |
| Delete team | `/teams` | `delete_team` RPC | team, team-media Storage | PARTIAL | Live team/RLS/bucket unknown | Authorized delete removes team and owned media only |
| Join request | `/teams` | `request_to_join_team` RPC | `team_join_requests` | PARTIAL | Live membership limit/duplicate/RLS unknown | Duplicate requests rejected; capacity enforced |
| Approve/reject | `/teams/[username]` | `respond_to_team_join_request` RPC | team memberships/RPC | PARTIAL | Live active-account/manager guard unknown | Only manager can approve; capacity maintained |
| Leave team | `/teams` | `leave_team` RPC | `team_members` | PARTIAL | Live leader leave behavior unknown | Member leaves; leader follows documented ownership rules |
| Remove member | `/teams` | `remove_team_member` RPC | `team_members` | PARTIAL | Live hierarchy unknown | Unauthorized user fails; manager removes valid member |
| Transfer leadership | `/teams` | `transfer_team_leadership` RPC | team/member rows | PARTIAL | Transaction/live function state unknown | Exactly one leader remains, old role is valid |
| Team roles/capacity | `/teams` | set member role RPC | team_members constraints/RPC | PARTIAL | Live maximum member enforcement unknown | Invalid role/capacity/duplicate rejected |
| Team messages/announcements/activity | `/teams/[username]` | team workspace/direct queries/RPC | team tables | PARTIAL | Live RLS/realtime unknown | Member-only posts persist and refresh |
| Team achievements/event links | `/teams/[username]` | team RPC/direct queries | team achievements/event links | PARTIAL | Live tables/RPC unknown | Real data only, no fake achievements/results |

### Gaming and esports

| Feature | Route | Frontend | Backend / Database | Status | Required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Gaming profile | `/gaming` | none dedicated | `profiles.gaming_interests` only | MISSING | Add dedicated gaming profile fields or confirm existing profile fields are sufficient | Save and display real interests and preferred games |
| Gaming categories | `/gaming` | topic workspace | post categories | PARTIAL | This is a content filter, not a tournament model | Category filtering returns real posts only |
| Game discovery | `/gaming` | gaming topic page | posts | PARTIAL | Could support conversations but not all gaming requirements | Free Fire/PUBG/eFootball/Chess posts filter correctly |
| Tournaments | `/gaming`, `/events` | event list/category only | existing event tables | MISSING/BROKEN | No tournament-specific match/registration schema was found | Create tournament, display rules/schedule/status |
| Tournament registration | `/gaming` | no dedicated handler | event registration if adapted | MISSING | Requires dedicated tournament/team/participant lifecycle | Deadline/capacity/team/duplicate/eligibility enforced |
| Results/leaderboards | `/gaming`, `/leaderboards` | leaderboard RPC/general events | `leaderboard_data` and event results | PARTIAL/MISSING | No tournament match/result model was found | Real results only, no fake statistics |

### Innovation hub

| Feature | Route | Frontend | Backend / Database | Status | Required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Browse innovation posts/projects | `/innovation` | topic workspace | posts categories | PARTIAL | Category-filter implementation only | Real innovation/student-project posts appear |
| Submit project | `/innovation` | no dedicated project form | `posts` only | MISSING | Add dedicated invention/project entity or clearly scope feature to posts | Submit title/category/description/team/files, persist and refresh |
| File/media upload | `/innovation` | no dedicated project upload | generic post attachment | MISSING | Dedicated secure project storage and RLS needed | Valid files upload, private/pending submissions remain protected |
| Review/approve/reject | `/innovation` | no reviewer interface | none dedicated | MISSING | Dedicated status, reviewer and feedback schema/API needed | Student submits, admin reviews, published record appears |
| Project detail/comments/report | `/innovation` | generic posts | post/comment/report tables | PARTIAL/MISSING | Dedicated project route/details missing | Dedicated public detail and moderated discussion work |

### Events and opportunities

| Feature | Route | Frontend | Backend / Database | Status | Required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Browse/search/filter | `/events` | events page/filters | events and event_categories | PARTIAL | Live migration/data and published visibility unknown | Real events filter and paginate |
| Event details | `/events/[slug]` | event detail page | events/private details/organizers | PARTIAL | Private data and live RLS unknown | Public details visible; private details restricted |
| Individual registration | `/events/[slug]` | event interaction components | `register_for_event` RPC variants | PARTIAL | Live RPC signatures/deadline/capacity state unknown | Register once, reject duplicate/deadline/capacity |
| Team registration | `/events/[slug]` | event interaction components | team registration RPC variants | PARTIAL | Live team size/event state unknown | Valid team only, no duplicate, status consistent |
| Cancel registration | `/events/registrations` | event action | `cancel_event_registration` | PARTIAL | Live cancellation deadline/constraints unknown | Allowed cancellation persists; disallowed returns error |
| Schedule/announcements | `/events/[slug]` | detail/action | schedule/announcement tables | PARTIAL | Live organizer/RLS unknown | Real schedule and notices appear |
| Attendance/certificates | `/certificates` | event and certificate components | attendance RPC/certificate tables | PARTIAL | Live certificate storage/template/RLS unknown | Confirmed attendance produces authorized certificate only |
| Opportunities browse | `/opportunities` | opportunities page | opportunities tables/RPC | BLOCKED/PARTIAL | Applied migration/live data unknown | Public published opportunities appear |
| Opportunity application | opportunity detail/page | application form/action | `opportunity_applications` | PARTIAL | Live status, capacity, storage and RLS unknown | Valid submission persists once; duplicate/invalid rejected |
| Bookmark opportunity | `/opportunities` | bookmark button/action | `opportunity_bookmarks` | PARTIAL | Live RLS unknown | Toggle persists after refresh |

### Campus ambassador

| Feature | Route | Frontend | Backend / Database | Status | Required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Public information | `/ambassadors`, `/campus-ambassador` | ambassador pages | marketing/CMS data | PARTIAL | Public content and live CMS state unknown | Real mission/responsibilities page |
| Public apply | `/ambassadors/apply`, `/campus-ambassador#apply` | application form/API | `campus_ambassador_applications`, storage | PARTIAL | Live migration, duplicate/CV storage/RLS unknown | Valid submission once, clear success/error |
| Status visibility | Campus dashboard | member dashboard | access/application data | BLOCKED | Live applicant-to-user/access relationship unknown | Applicant sees only own status |
| Admin review | `/admin/campus-ambassadors` | admin dashboard/API/RPC | review RPC and application history | PARTIAL | Live RPC and email provider unknown | Approve/reject persists and notifies where configured |
| Ambassador profile/access | `/campus-ambassador/dashboard` | member dashboard | campus ambassadors/access tables | PARTIAL | Live selected-user lifecycle unknown | Selected applicant receives access; rejected applicant does not |

### Search and discovery

| Feature | Route | Frontend | Backend / Database | Status | Required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Global search users | `/search` | global search | `search_public_people`/profiles | PARTIAL | Live RPC/privacy migration unknown | Privacy-respecting real users returned |
| Search communities | `/search` | global search | communities | PARTIAL | Live RPC and visibility policies unknown | Public and authorized private communities |
| Search teams | `/search` | global search | teams | PARTIAL | Live team visibility/state unknown | Visible teams only |
| Search events | `/search` | global search | events | PARTIAL | Published status/privacy unknown | Public/published events only |
| Search posts | `/search`, `/explore` | direct post query/topic workspace | posts | PARTIAL | Live post visibility/RLS unknown | Real matching posts only |
| Search projects | `/search` | no dedicated project index | no invention table | MISSING | Dedicated project search entity needed | Real projects returned by category/query |
| Search opportunities | `/search`, `/opportunities` | direct query/filter | opportunities | PARTIAL/BLOCKED | Live migration/data unknown | Matching live opportunities, filters and empty state |
| Leaderboards | `/leaderboards` | leaderboard workspace | `leaderboard_data` RPC | PARTIAL | Live RPC/category data unknown | Real counts/results only; empty state works |

### Settings and theme

| Feature | Route | Frontend | Backend / Database | Status | Required fix | Acceptance test |
|---|---|---|---|---|---|---|
| Account settings | `/settings` | generic SectionPage | profile link/notification link/theme only | PARTIAL/MISSING | No account password/privacy editor on the generic settings route | Dedicated profile/security/privacy/settings controls |
| Notification preferences | `/settings`, `/notifications` | generic link/notification components | `notification_preferences` | PARTIAL | No dedicated preference mutation UI found | Save preference, persist for user |
| Password settings | `/settings` | generic SectionPage | Auth update password action exists but reset route is separate | PARTIAL | Add accessible authenticated password-change surface | Reauthenticate/change password, reject weak password |
| Light/dark/system theme | Entire app | `ThemeProvider`, `ThemeToggle` | browser/local next-themes preference | PARTIAL/BROKEN | System theme disabled; default theme forced light | Light/dark/system selection persists and hydrates correctly |
| Mobile menu preference | Workspace/admin shells | shell state | local component state only | PARTIAL | Menu state not persisted by requirement; persistence is not necessary unless specified | Open/close, route change, viewport resize works |

## 4. Critical Root Causes

1. **Live migration state is unknown.** Source contains 26 migrations, but no live migration-history inventory was executed.
2. **Open World does not exist as requested.** Source implements `EVENTIFY OFFICIAL` with `is_official`, not Open World.
3. **Gaming/esports is only a social topic filter.** No tournament, match, squad, registration, schedule, or result contract exists.
4. **Innovation is only a post category.** No project/invention review lifecycle exists.
5. **Community creation and team creation depend on live RPC/RLS state.** Source UI includes direct fallback or direct insert/update paths that need live verification.
6. **Comment edit/delete is missing.** Only comment creation and post-comment listing were found.
7. **Profile image/cover upload is missing.** Profile fields accept URLs only.
8. **Theme system is forced light.** `enableSystem` is false and no system mode was found.
9. **Post detail is hash-only.** No dedicated `/posts/[id]` route.
10. **No test script.** Package scripts contain no test runner command.
11. **No visible rate limiting or CAPTCHA.** Public application routes rely on validation/origin/storage checks but no abuse-control layer was found.
12. **Public storage/application data needs live RLS verification.** Private CV, event documents, inbox, team media, and attachments are sensitive.

## 5. Security Audit Findings

### Confirmed source controls

- Server layouts call `requireUser`, `requireAdmin`, or `requireSuperAdmin`.
- Workspace middleware verifies claims and account status.
- User mutations generally obtain the user ID from server/session claims, not browser-supplied IDs.
- Community moderation and official protection are migrated in source.
- Team and community functions use SECURITY DEFINER with fixed search paths.
- Storage bucket helpers use ownership/path checks.
- Public application APIs use Zod validation and server authorization.

### Unverified or risky areas

- Live RLS policies may be older than the latest migration patches.
- Public application and CV submission routes lack confirmed rate limiting.
- Service-role credentials, if used, must remain server-only.
- Profile external URLs can contain malformed or unsafe display data, but they are not server-fetched in inspected code.
- Direct community/team/message REST operations rely on live RLS; source migration state is the blocker.
- Realtime channels must restrict member/participant access at publication and RLS levels.
- Open World and gaming/tournament models need dedicated database constraints before UI implementation.

## 6. Prioritized Implementation Plan

### Stage B — Auth, profiles, account

1. Reconcile live auth/profile migrations and create one profile per Auth user.
2. Repair registration, login, reset, callback, and account-status handling.
3. Replace profile URL-only image fields with safe Storage uploads.
4. Add profile privacy and account settings behavior.

### Stage C — Social and messaging

1. Repair post creation/delete/edit/attachment rollback.
2. Add comment edit/delete.
3. Repair likes/saves/follows with live constraints.
4. Test messaging, realtime, attachments, blocks, reports, and notifications.

### Stage D — Communities and Open World

1. Rename/reconcile existing official community safely.
2. Backfill existing eligible profiles.
3. Enforce permanent Open World membership through trigger/RPC/RLS.
4. Repair community create/join/leave/moderation lifecycle.

### Stage E — Teams

1. Reconcile team RPC signatures and RLS.
2. Repair team create/update/delete and media.
3. Add capacity and leadership transaction tests.

### Stage F — Gaming, tournaments, events

1. Decide whether tournament models are separate from events.
2. Add tournament registrations, teams, deadlines, capacity, results, and leaderboards.
3. Repair event registration and cancellation.

### Stage G — Innovation and ambassador

1. Add a dedicated invention/project schema and storage lifecycle.
2. Add project review and publication authorization.
3. Test public ambassador submission and admin review end-to-end.

### Stage H — Discovery, notifications, settings

1. Repair global search and leaderboard live RPC contracts.
2. Add dedicated settings/password/privacy/preference screens.
3. Implement light/dark/system persistence.

### Stage I — Security and testing

1. Add isolated database/RLS/Storage/realtime tests.
2. Add abuse/rate limiting for public submissions.
3. Add browser smoke tests for critical user journeys.
4. Run typecheck, lint, build, and test suites before approval.

## 7. Immediate Risk Decisions Requiring Approval

- Whether to rename an existing official community to Open World or leave it named EVENTIFY OFFICIAL.
- Whether to add a new tournament database model or extend existing event tables.
- Whether to add a new invention/project database model.
- Whether live migration application is authorized.
- Whether test and production Supabase projects may be used for browser/RLS verification.

## 8. Stage A Stop Point

This audit stops before implementation.

No source files were modified.
No SQL was executed.
No migration was applied.
No live database was queried.
No live feature is marked WORKING.
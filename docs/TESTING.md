# Testing Instructions

## Automated checks

Install locked dependencies and run the project checks:

```bash
npm ci
npm run lint
npm run typecheck
npm run build
```

There is currently no `npm test` script or configured browser-test runner. Lint, TypeScript, and production build do not integration-test Supabase workflows or UI behavior.

## Supabase SQL smoke tests

Apply all migrations in order to a non-production Supabase project. Run the current files in `supabase/tests/` from the SQL Editor using a trusted database owner. The scripts use temporary test data and roll back. Verify the SQL Editor reports successful completion.

The suite covers event management, team management, super-admin controls, notifications/certificates/leaderboards, organization identity, CMS, sponsorship, campus ambassadors, opportunities, the application inbox, `social_removal_regression.sql`, and `community_system.sql`.

The social-removal regression asserts that social-networking tables, API routines, profile/CMS social columns, social notification preferences, and Storage policies are gone while organized community tables and core account, event, team, admin, notification, and certificate objects remain. The community regression checks the restored schema, RLS, RPCs, event linkage, storage bucket, and confirms general post/follow/messaging tables remain absent.

## Manual authenticated test matrix

Use at least two ordinary authenticated accounts and one separately provisioned super administrator. Record pass/fail, environment, date, and evidence for each flow; do not mark a flow as passed unless it was actually exercised.

| Area | Manual check |
|---|---|
| Registration | Register a new account, validate profile creation, confirmation email, and duplicate username handling. |
| Login/logout | Sign in, refresh, open a protected route, sign out, then verify protected content redirects to login. |
| Profile | Edit account profile details and visibility; verify profile-media access follows public/private visibility. |
| Community | Create public/private communities with images; search/filter discovery; join/leave; request private membership and approve/reject; promote/demote/remove members and transfer ownership; publish/edit/pin/delete announcements; create/join/leave activities; create a community event, register, and verify participants and admin authorization. |
| Events | Create and submit an event, register/cancel with a second account, test capacity/deadline rules, and verify private meeting links are not exposed. |
| Teams | Create public/private teams, verify a user cannot join or lead multiple teams at once, confirm another member can join the same team, leave/remove and join another team, request/accept/reject, verify capacity, test invitations, chat, and manager-only achievement recording. |
| Notifications | Trigger event registration/update, team activity/invitation, and an official announcement; check realtime badge/inbox, read/delete, and event/team/announcement preference suppression. |
| Certificates | Complete an event, issue to confirmed participants, download a PDF, and verify its unique code in a signed-out browser. |
| Admin | Confirm ordinary accounts cannot open admin pages/APIs; test event approval and user suspend/restore using a super admin and verify audit records. |
| Campus ambassadors | Submit anonymously with/without a CV, verify reference and configured confirmation email, review as Super Admin, test statuses and assignments, select an applicant, verify own dashboard access, then suspend and confirm member records are inaccessible. |
| Removed routes | Confirm `/communities`, `/friends`, `/messages`, and `/users/[username]` remain unavailable and unlinked. |

Use separate browser profiles for concurrent identities. Never use a service-role key in the browser.

## UI/responsive test matrix

Check these remaining routes in a current Chromium-based browser with real data where available:

- `/`, `/login`, `/register`
- `/community`, `/community/explore`, `/community/create`, `/community/my-communities`, `/community/[slug]`
- `/events`, `/events/[slug]`, `/events/create`, `/events/manage`, `/events/saved`
- `/teams`, `/teams/[username]`, `/opportunities`, `/opportunities/applications`
- `/notifications`, `/search`, `/leaderboards`, `/certificates`
- `/certificates/verify/[code]`, `/admin`, `/admin/events`, `/admin/opportunities`
- `/campus-ambassador`, `/campus-ambassador/dashboard`, `/admin/campus-ambassadors`

At desktop, tablet, and mobile viewport sizes, verify navigation, usable controls, no horizontal overflow, responsive dialogs/forms, and loading/error/empty states. Toggle both light and dark themes and inspect contrast, borders, and text visibility. Capture screenshots and browser-console/network errors for failures.

## Environment-dependent gaps

Auth email delivery, PostgreSQL RLS behavior, Storage policies, Realtime, admin actions, and UI integration require a configured Supabase project and actual accounts. A production build alone does not verify those systems.

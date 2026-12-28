# Social Platform Test Report

Date: 2026-12-21
Test type: Authenticated end-to-end browser and database-backed testing
Server: `http://localhost:3000` (existing server; no additional server started)

## Result Summary

| Feature | Result | Evidence |
|---|---|---|
| Supabase/Auth availability | BLOCKED | `.env.local` exists, but there is no shared authenticated browser session or isolated test-account credential set. |
| Isolated test account creation | BLOCKED | Registration reached Supabase Auth, but the attempted `@example.invalid` address was rejected as not deliverable. |
| Post creation (text) | BLOCKED | Requires an authenticated Social session and live Supabase write access. |
| Image upload | BLOCKED | Requires an authenticated account and live `post-attachments` Storage/RLS access. |
| Post editing and deletion | BLOCKED | Requires an authenticated account and live owner/RLS verification. |
| Likes | BLOCKED | Requires an authenticated account and live `post_likes` RLS verification. |
| Comments | BLOCKED | Requires an authenticated account and live `post_comments` insert/update/delete RLS verification. |
| Saved posts | BLOCKED | Requires an authenticated account and live `saved_posts` join/RLS verification. |
| Following | BLOCKED | Requires an authenticated account and live `user_follows` RLS verification. |
| Friend requests | BLOCKED | Requires authenticated users and live friend-request RPC/RLS/Realtime verification. |
| Explore and search | BLOCKED | The route can render unauthenticated redirects, but live public post search data requires an authenticated session. |
| Messaging | BLOCKED | Requires two authenticated test accounts and live conversation/message RLS. |
| Realtime updates | BLOCKED | Requires authenticated Supabase Realtime channels and at least two live browser sessions. |
| Notifications | BLOCKED | Requires an authenticated recipient, live notification rows/triggers, and Realtime publication. |
| Profile privacy | BLOCKED | Requires private/follower profile test users and live RLS verification. |
| Profile-media security | BLOCKED | Requires private profile media, signed URLs, and live Storage/RLS verification. |
| Dark mode | BLOCKED | Implementation exists, but actual toggle and persistence after refresh could not be validated without an authenticated browser session. |
| Light mode | BLOCKED | Implementation exists, but actual toggle and persistence after refresh could not be validated without an authenticated browser session. |

## Static and Runtime Checks That Passed

- `npm run typecheck`: PASS.
- `npm run build`: PASS.
- Workspace diagnostics: PASS with no errors.
- Dark/light implementation source: PASS; runtime persistence is BLOCKED.
- Protected `/feed`, `/friends`, and `/messages` routes: PASS, returning `307` redirects to `/login` for unauthenticated requests.
- Browser registration reachability: PASS; the live registration page loaded and submitted into Supabase Auth.

## Actual Blocker and Root Cause

The shared browser has no authenticated session. The shell environment does not expose Supabase credentials, and there is no test-account email or password available in the session. `.env.local` is present for the server, and Supabase registration is reachable, but no deliverable test inbox exists here.

The attempted isolated registration used `social-test-20261221@example.invalid`. Supabase Auth rejected it with:

`The email address could not be accepted. Check it and try again.`

This is an invalid test address, not evidence of a source-code registration defect. It could not be replaced with a deliverable address because no test account credentials or email inbox were available.

## No Migrations or Production Mutations Applied

- No SQL migrations were applied.
- No existing production rows were modified.
- No test account was successfully created.
- No Social mutation tests could be performed.

## Remaining Verification Required

Before live E2E testing can proceed, provide or create outside this agent session:

1. A deliverable email address for an isolated test account.
2. Credentials or an authenticated shared browser session for that account.
3. A second test account for friend requests and messaging Realtime verification.
4. Authorization to create and remove isolated test data in the connected Supabase project.

Once available, rerun against `http://localhost:3000` and test all database-backed operations with two isolated accounts.

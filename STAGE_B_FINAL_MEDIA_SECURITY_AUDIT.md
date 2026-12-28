# Stage B Final Profile Media Security Audit

Audit date: 2026-12-20
Scope: read-only final security audit of the profile-media remediation.

## 1. Legacy external avatar/cover URLs

**STATUS: FAIL**

Source server resolver:

- `src/lib/profile-media/server.ts:44-60`
- `src/lib/profile-media/server.ts:51-59`

For values that are not canonical Storage paths, the server accepts any `http://` or `https://` URL and returns it directly without checking profile visibility, follower relationship, or ownership.

The browser resolver also returns legacy values directly:

- `src/lib/profile-media/client.ts:9-10`

Result:

- Private-profile external URLs bypass signed URL authorization.
- Followers-only external URLs bypass follower verification.
- Legacy media can remain publicly accessible after profile visibility changes.

## 2. Unauthorized signed URLs

**STATUS: PASS**

Canonical paths are checked against owner and kind:

- `src/lib/profile-media/server.ts:9-12`
- `src/lib/profile-media/server.ts:63-71`

Unauthorized viewers fail in `canViewProfileMedia`:

- `src/lib/profile-media/server.ts:15-41`

The API route validates authentication before signing:

- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts:10-15`

Unauthorized canonical requests return 403:

- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts:34-36`

## 3. Followers-only relationship

**STATUS: PASS**

Followers-only authorization uses:

- `follower_id = viewerId`
- `following_id = ownerId`

See:

- `src/lib/profile-media/server.ts:33-41`

This matches the existing `user_follows` schema:

- `supabase/migrations/20261218000000_social_platform_core.sql:12-17`

Missing follow relationship or database error fails closed:

- `src/lib/profile-media/server.ts:40-41`

## 4. Storage SELECT RLS and signed URL creation

**STATUS: NEEDS REVIEW**

The migration makes the bucket private:

- `supabase/migrations/20261220150000_profile_media_private_security.sql:8-23`

Signed URLs are created by the server after application authorization:

- `src/lib/profile-media/server.ts:74-79`

The Storage SELECT policy checks:

- Bucket is `profile-media`
- Folder owner equals the profile owner
- Viewer is owner, public, or a verified follower

See:

- `supabase/migrations/20261220150000_profile_media_private_security.sql:59-82`

Needs live verification that:

- `storage.foldername(name)` works as expected for the deployed Storage version.
- Signed URL creation is permitted under the authenticated server context and not blocked by RLS.
- A public or followers profile row is readable under current profile RLS.

## 5. API owner, kind, and path validation

**STATUS: PASS**

The route validates:

- UUID owner ID
- Kind is only `avatar` or `cover`
- Canonical path and kind/owner ownership

See:

- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts:17-32`
- `src/lib/profile-media/server.ts:9-12`, `63-71`

Object paths containing traversal or mismatched kind fail canonical validation.

## 6. API fail-closed behavior

**STATUS: PASS**

The route:

- Requires an authenticated claim.
- Rejects invalid owner/kind.
- Returns 403 when authorization or signing fails.
- Returns no cached signed URL on failure.

References:

- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts:10-15`
- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts:34-40`

The server helper fails closed on owner lookup or follow lookup errors:

- `src/lib/profile-media/server.ts:22-41`

## 7. Private bucket migration and public policy removal

**STATUS: PASS**

The migration sets `public = false`:

- `supabase/migrations/20261220150000_profile_media_private_security.sql:15-23`

It drops public read and recreates owner-only upload/update/delete policies:

- `supabase/migrations/20261220150000_profile_media_private_security.sql:25-57`

It does not alter unrelated bucket settings beyond setting `profile-media.public = false`.

## 8. ON CONFLICT bucket behavior

**STATUS: PASS**

The migration only updates `public = false` on conflict:

- `supabase/migrations/20261220150000_profile_media_private_security.sql:22-23`

It does not overwrite file-size limits or MIME types on an existing bucket.

## 9. Browser service-role credentials

**STATUS: PASS**

No service-role credential reference was found in the profile-media client/helper/route implementation.

Server signing uses the normal server Supabase client:

- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts:10`

No browser component imports a service role key.

## 10. Caching behavior

**STATUS: PASS**

Client canonical resolution explicitly uses `cache: "no-store"`:

- `src/lib/profile-media/client.ts:16-19`

The API returns `private, no-store, max-age=0`:

- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts:38-40`

Unauthorized responses are JSON 403 responses and are not signed URLs.

## 11. Profile owner own-media access

**STATUS: PASS**

The authorization helper returns true immediately when `viewerId === ownerId`:

- `src/lib/profile-media/server.ts:20`

It also has a matching owner branch in Storage RLS:

- `supabase/migrations/20261220150000_profile_media_private_security.sql:69-70`

## 12. Direct avatar/cover URL bypass inventory

**STATUS: FAIL**

Confirmed direct bypass locations:

- Public member profile page renders raw database values instead of resolved URLs:
  - `src/app/(workspace)/users/[username]/page.tsx:57`
  - `src/app/(workspace)/users/[username]/page.tsx:61`

Despite server resolution at lines 41-42, the file appears to contain stale direct `<Image src={profile...}>` locations in the grep inventory. This is a FAIL until one implementation is consistently used.

Other direct render locations found:

- Community directory cover:
  - `src/components/community/community-directory.tsx:151-153`
- Messaging:
  - `src/components/messaging/messaging-workspace.tsx:98-100`
- Team workspace:
  - `src/components/teams/team-workspace.tsx:80-82`

The shared remediation components exist for:

- Community workspace
- Messaging
- Teams

But all legacy external or canonical values are still data-dependent.

Critical issue: `resolveProfileMediaUrl` itself has legacy bypass behavior:

- `src/lib/profile-media/server.ts:51-59`
- `src/lib/profile-media/client.ts:9-10`

Legacy external URLs are returned directly. This bypasses profile visibility and follower authorization.

## Final Verdict

**FIX REQUIRED**

Required before isolated testing:

1. Remove or neutralize legacy external URLs from `resolveProfileMediaUrl`.
2. Replace remaining direct avatar/cover `<Image>` and `<img>` rendering with authorized resolution.
3. Ensure public profile page does not render raw database values.
4. Decide whether legacy external URLs are explicitly allowed only for public profiles and remove them from private/followers profiles.
5. Live-test Storage RLS and signed URL behavior in an isolated Supabase project.

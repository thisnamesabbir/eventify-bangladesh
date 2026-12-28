# Stage B Final Profile Media Remediation Report

Date: 2026-12-20
Project: `/home/sabbir/Music/eventify`
Scope: remaining Stage B profile-media security fixes only.

## 1. Files Changed

- `src/lib/profile-media/server.ts`
- `src/lib/profile-media/client.ts`
- `src/components/profile-media/profile-media-image.tsx`
- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts`
- `src/app/api/profile-media/legacy/[ownerId]/[kind]/route.ts`
- `src/app/actions/auth.ts`
- `src/components/auth/profile-editor.tsx`
- `src/app/(workspace)/profile/page.tsx`
- `src/app/(workspace)/users/[username]/page.tsx`
- `src/app/(workspace)/feed/page.tsx`
- `src/components/community/community-workspace.tsx`
- `src/components/messaging/messaging-workspace.tsx`
- `src/components/teams/team-workspace.tsx`
- `supabase/migrations/20261220150000_profile_media_private_security.sql`

No Social, Community, Teams, Gaming, Events, or Admin business logic was changed.

## 2. Legacy URL Protection

Legacy `http://` and `https://` values no longer bypass authorization.

The server helper now:

- Rejects unsafe schemes.
- Rejects username/password URLs.
- Requires authentication and profile lookup.
- Allows the owner to view legacy media.
- Allows public-profile legacy media to authenticated viewers.
- Requires a real `user_follows` row for followers-only legacy media.
- Fails closed for private profiles and database errors.

Legacy browser values use `ProfileMediaImage` and the legacy API route:

- `/api/profile-media/legacy/[ownerId]/[kind]`
- The API validates owner UUID, media kind, and URL scheme.
- The response is `private, no-store, max-age=0`.

## 3. Direct Rendering Locations Fixed

### Public profile page

- [src/app/(workspace)/users/[username]/page.tsx](src/app/(workspace)/users/[username]/page.tsx)
- Uses server-side `resolveProfileMediaUrl` for avatar and cover.

### Own profile page

- [src/app/(workspace)/profile/page.tsx](src/app/(workspace)/profile/page.tsx)
- Uses server-side `resolveProfileMediaUrl` for avatar and cover before passing resolved values to the editor.

### Feed

- [src/app/(workspace)/feed/page.tsx](src/app/(workspace)/feed/page.tsx)
- Author and comment-author avatars are resolved server-side before being passed to feed components.

### Messaging

- [src/components/messaging/messaging-workspace.tsx](src/components/messaging/messaging-workspace.tsx)
- Person avatars use `ProfileMediaImage` with the person's owner ID.

### Teams

- [src/components/teams/team-workspace.tsx](src/components/teams/team-workspace.tsx)
- Member avatars use `ProfileMediaImage` with the member profile ID.

### Communities

- [src/components/community/community-workspace.tsx](src/components/community/community-workspace.tsx)
- Member and message-author avatars use `ProfileMediaImage` with profile owner IDs.

## 4. Community Media Intentionally Left Unchanged

- [src/components/community/community-directory.tsx](src/components/community/community-directory.tsx)
- [src/components/community/community-workspace.tsx](src/components/community/community-workspace.tsx)

The remaining direct `cover_image_url` in the community directory belongs to a community record, not a user profile. It is not profile-media fallback. It was intentionally left unchanged to preserve community cover behavior.

## 5. Authorization

- Profile owner: always allowed.
- Public profile: authenticated viewer allowed.
- Followers-only: requires `user_follows.follower_id = viewerId` and `following_id = ownerId`.
- Private profile: owner only.
- Missing owner, relationship, or database errors: fail closed.
- Unsafe URL schemes are rejected.

## 6. Storage and Migration

The additive migration:

- Makes `profile-media` private.
- Removes public profile-media read policy.
- Keeps owner-only upload/update/delete policies.
- Adds profile-visibility and follower-aware authenticated SELECT authorization.
- ON CONFLICT changes only `profile-media.public = false`; existing file size and MIME settings are not overwritten.

No migration was applied.

## 7. Cache Safety

- Client canonical/legacy resolution uses `cache: "no-store"`.
- Legacy media API response uses `private, no-store, max-age=0`.
- Canonical media API response uses `private, no-store, max-age=0`.
- Signed URLs do not use public/shared caching.

## 8. Remaining Direct-Render Matches

The only remaining direct profile/community image pattern is the community directory cover:

- `community.cover_image_url`

This is community-owned media and is outside the user profile-media authorization scope.

## 9. Tests

Passed:

- `npm run typecheck`
- Focused ESLint on profile-media helpers, routes, and changed render components
- Production build
- Direct-match search found no remaining direct user profile avatar/cover render outside the deliberately resolved public profile implementation

Blocked:

- Live legacy URL public/followers/private authorization
- Live follower relationship test
- Live private bucket signing test
- Live cross-user Storage delete test
- Live migration application

No SQL or database connection was performed.

## 10. Final Verdict

**READY FOR ISOLATED TEST**

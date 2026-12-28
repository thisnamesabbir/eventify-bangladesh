# Stage B Profile Media Remediation Report

Date: 2026-12-20
Project: `/home/sabbir/Music/eventify`
Scope: Profile avatar and cover media security remediation only.

## 1. Files Changed

- `src/app/actions/auth.ts`
- `src/components/auth/profile-editor.tsx`
- `src/components/profile-media/profile-media-image.tsx`
- `src/lib/profile-media/server.ts`
- `src/lib/profile-media/client.ts`
- `src/app/api/profile-media/[ownerId]/[kind]/[...object]/route.ts`
- `src/app/(workspace)/profile/page.tsx`
- `src/app/(workspace)/users/[username]/page.tsx`
- `src/app/(workspace)/feed/page.tsx`
- `src/components/community/community-workspace.tsx`
- `src/components/messaging/messaging-workspace.tsx`
- `src/components/teams/team-workspace.tsx`
- `supabase/migrations/20261220150000_profile_media_private_security.sql`

No unrelated feature source was changed.

## 2. Security Fixes Implemented

### Private storage migration

The additive migration:

- Creates or preserves `profile-media` as a private bucket by setting `public = false` on conflict.
- Preserves existing bucket settings because it does not overwrite file-size or MIME configuration on conflict.
- Removes public profile-media read policy.
- Adds authenticated owner-only upload, update, and delete policies.
- Adds a privacy-aware authenticated select policy based on:
  - Profile owner
  - `profile_visibility = public`
  - `profile_visibility = followers` plus a matching `user_follows` row
  - No access for private profiles except the owner

### Canonical object paths

New uploads save canonical paths in `avatar_url` or `cover_image_url`, for example:

```text
<authenticated-user-id>/avatar-<uuid>.jpg
<authenticated-user-id>/cover-<uuid>.png
```

The database no longer receives a permanent public URL for a newly uploaded profile image.

### Signed URL authorization flow

Canonical profile-media URLs are not passed directly to browser `<Image>` components.

For browser rendering:

1. `ProfileMediaImage` detects a canonical path.
2. It requests `/api/profile-media/[ownerId]/[kind]/[object]`.
3. The route verifies the authenticated viewer.
4. The server loads `profiles.profile_visibility` for the owner.
5. Public profiles allow all authenticated viewers.
6. Followers-only profiles require `user_follows.follower_id = viewer` and `following_id = owner`.
7. Private profiles allow only the owner.
8. `createSignedUrl(..., 300)` issues a five-minute URL.

Legacy `http://` and `https://` values remain display-compatible but are not treated as canonical Storage paths.

### Upload validation

The server action validates:

- Declared MIME type
- 5 MB maximum size
- JPEG, PNG, WebP, and GIF signatures
- MIME/signature consistency

The extension is mapped exactly from MIME type:

- JPEG -> `jpg`
- PNG -> `png`
- WebP -> `webp`
- GIF -> `gif`

The original filename is never used to derive the Storage extension.

### External URL editing

The profile editor no longer displays avatar/cover URL fields.

The profile action preserves existing database values instead of accepting arbitrary avatar/cover URL fields from the form.

Legacy existing URLs remain supported for display until the owner replaces or removes the profile media through the supported upload flow.

### Safe cleanup

Before deleting an old object, the server action checks:

- The value is canonical, not an external URL.
- The path belongs to `auth.uid()`.
- The path uses the correct `avatar` or `cover` kind.
- The path matches the canonical filename pattern.
- The old path is not one of the newly uploaded paths.

The old object is removed only after the profile database update succeeds.

Upload rollback and old-file cleanup removal results are checked. Cleanup failures are returned as warnings while preserving a successful profile update.

## 3. Backward Compatibility

- Existing public HTTPS avatar/cover values continue rendering as legacy URLs.
- Existing canonical private-bucket paths are resolved through signed URLs.
- The public profile, own profile, feed, messaging, team, and community components use the shared resolver or server resolution.
- Existing profile rows do not require a new database column.
- Existing `avatar_url` and `cover_image_url` columns remain in use.

## 4. Migration Requirements

Approval is required to apply:

`supabase/migrations/20261220150000_profile_media_private_security.sql`

The migration:

- Is additive and forward-only.
- Does not delete objects or profile columns.
- Makes `profile-media` private.
- Drops the public read policy.
- Preserves existing file-size and MIME settings unless explicitly changed by the bucket conflict row.
- Requires `profiles.profile_visibility` and `user_follows` to exist.

## 5. Call Sites Remediated

- Own profile page
- Public member profile page
- Social feed author resolution
- Community workspace avatar rendering
- Messaging avatars
- Team member avatars
- Profile editor upload controls
- Server profile save action
- Signed-URL API route

## 6. Validation

### Passed

- `npm run typecheck`
- Focused ESLint on changed profile-media files
- Production build
- Source diagnostics for changed files
- Route build successfully includes `/api/profile-media/[ownerId]/[kind]/[...object]`

### Blocked

Not executed:

- Live upload and signed URL issuance
- Live public/followers/private authorization
- Live cross-user deletion test
- Live MIME/magic-byte test
- Live old-object cleanup test
- Live migration application
- Live bucket policy inspection

No SQL, database connection, migration application, or live Storage operation was performed.

## 7. Remaining Blockers

1. Migration deployment approval.
2. An isolated test database/session for public/followers/private profiles.
3. Confirmation that `profile_visibility` and `user_follows` exist in the deployed database.
4. Browser test for actual image upload and signed URL rendering.
5. Live test for two authenticated users attempting cross-folder reads/deletes.

## 8. Final Verdict

**READY FOR ISOLATED TEST**

The implementation is code-complete for isolated testing. It is not production-ready until the migration is applied and signed URL, privacy, cleanup, and Storage ownership tests pass in a safe test environment.

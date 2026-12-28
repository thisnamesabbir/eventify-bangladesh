# STAGE B — Authentication and User Profile Report

Audit date: 2026-12-20
Project: `/home/sabbir/Music/eventify`

## 1. Scope Completed

Stage B limited implementation to:

- Registration
- Login
- Logout
- Email verification/callback
- Forgot/reset password
- Session/account status
- Protected routes
- Profile creation/view/edit
- Username uniqueness
- Profile privacy where supported
- Profile picture and cover image uploads

No Social, Community, Open World, Teams, Gaming, Events, Admin, or messaging source was changed.

## 2. Root Causes Found

1. Registration could return success after a session was created without safely confirming a profile row existed.
2. Login checked credentials but did not immediately verify `profiles.account_status` before redirecting to the workspace.
3. Protected routes verified the profile in layouts, but proxy checks could allow a suspended session to reach an auth/public route before layout validation.
4. Profile editing accepted URL strings only and had no authenticated file upload path.
5. No `profile-media` Storage bucket or ownership policy existed in the source migration set.
6. Password reset and callback paths used the existing session/callback architecture but lacked browser-level disabled-account handling.

## 3. Files Changed

- `src/app/actions/auth.ts`
- `src/components/auth/forms.tsx`
- `src/components/auth/profile-editor.tsx`
- `src/proxy.ts`
- `supabase/migrations/20261220140000_profile_media.sql`

No historical migration was edited.

## 4. Implemented Changes

### Registration

- Preserves Zod validation and username availability checking.
- When Supabase creates a session immediately, the registration action now safely upserts the profile with:
  - Auth user ID
  - Requested username
  - Full name
  - Institution
- If profile creation fails, the session is signed out and an honest error is returned.

### Login

- After credential sign-in, the action loads `profiles.account_status`.
- Suspended/banned/missing profiles sign out and redirect to `/login?error=account_disabled`.
- Login UI displays a visible disabled-account message.
- Invalid credentials and unconfirmed email errors remain explicit.

### Logout

- Existing logout behavior remains server-side through `supabase.auth.signOut()` before redirecting `/`.

### Forgot/reset password

- Existing reset request and password update actions remain in place.
- Protected reset page and callback continue to use server/session/profile checks.

### Protected routes

- `src/proxy.ts` now checks `profiles.account_status` for authenticated non-public routes.
- Existing layout `requireUser()` remains the authoritative account-status guard.

### Profile editing

- Existing profile fields remain source-compatible.
- Username changes use `is_username_available` before update.
- Duplicate username conflicts return field-specific errors.
- Profile update uses the authenticated user ID only.
- Missing profiles are created with the user ID server-side.

### Profile privacy

- Existing `profile_visibility` select remains available.
- No privacy migration was invented or applied.

### Profile media uploads

- Profile and cover file inputs were added.
- Accepted types:
  - JPEG
  - PNG
  - WebP
  - GIF
- Maximum size: 5 MB per file.
- Upload paths are user-owned:
  - `<user-id>/avatar-<uuid>.<ext>`
  - `<user-id>/cover-<uuid>.<ext>`
- Public URLs are stored in existing `avatar_url` and `cover_image_url` columns.
- Uploaded files are cleaned if the database profile update fails.
- Previously uploaded profile-media files are removed when replaced.
- URL fields remain supported as backward-compatible fallbacks.

## 5. Database Dependencies

### Existing source dependencies

- `public.profiles`
- `public.user_roles`
- `profiles.account_status`
- `profiles.profile_visibility`
- `is_username_available(text)`
- `handle_new_auth_user()`
- Auth-users profile trigger
- Profile RLS INSERT/SELECT/UPDATE policies

### New additive migration draft

`supabase/migrations/20261220140000_profile_media.sql`

Creates:

- `profile-media` Storage bucket
- Public read policy
- Authenticated own-folder insert policy
- Authenticated own-folder update policy
- Authenticated own-folder delete policy

The migration was created but **not applied**.

## 6. Security Controls

- Supabase Auth identity is used for user ownership.
- Suspended and banned profiles cannot continue in authenticated workspace routes.
- Profile updates remain scoped by `.eq("id", user.id)` or insert with `id: user.id`.
- Username availability is checked server-side.
- Storage paths include `auth.uid()`.
- Storage policies restrict update/delete to the matching user folder.
- Public read is limited to the profile-media bucket.
- MIME type and 5 MB limits are enforced before and at migration bucket level.
- No service-role key is used by the browser.

## 7. Tests Performed

### Passed

- `npm run typecheck`
- Focused ESLint on:
  - `src/app/actions/auth.ts`
  - `src/components/auth/profile-editor.tsx`
  - `src/components/auth/forms.tsx`
  - `src/proxy.ts`
- Production build via `node node_modules/next/dist/bin/next build`
- Source diagnostics for all modified files

### Blocked

Live browser testing was not completed because no authenticated test credentials or isolated test session were used.

Not verified live:

- Registration trigger/profile creation
- Email confirmation
- Password reset delivery and callback
- Suspended-account sign-in
- Session persistence after refresh
- Profile update persistence
- Username duplicate enforcement
- Profile-media upload/delete policies
- Existing migration deployment state

No Supabase connection or SQL execution occurred.

## 8. SQL or Configuration Requiring Approval

Approval is required to:

1. Apply `20261220140000_profile_media.sql` to an isolated/test database.
2. Configure Supabase Auth redirect URLs for:
   - `/auth/callback`
   - `/reset-password`
3. Configure email confirmation/password-reset provider settings.
4. Confirm `profiles.account_status` exists and is active for test users.
5. Confirm the Auth profile trigger exists and creates exactly one profile.

Do not apply production migrations until the user approves isolated database verification.

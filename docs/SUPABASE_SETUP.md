# Supabase Setup Guide

This guide provisions Eventify's Supabase backend. Use a separate Supabase project for local development, staging, and production.

## 1. Create a Supabase project

Create a PostgreSQL-backed Supabase project and keep its database password in a password manager. Wait for the database and Auth services to become available.

## 2. Configure application environment

Copy the repository template and set the project URL, publishable/anon key, and canonical site URL:

```bash
cp .env.example .env.local
```

Use the Project URL and publishable key from **Project Settings → API**. Older projects can use the anon key. `NEXT_PUBLIC_SITE_URL` must be the exact origin users visit, for example `http://localhost:3000` locally or `https://eventify.example` in production.

Only public Supabase configuration belongs in `NEXT_PUBLIC_*` variables. Never put a service-role key, database password, JWT signing key, or connection string in `.env.local` or any browser-visible variable.

Restart `npm run dev` after changing local environment variables.

## 3. Apply database migrations

Apply every SQL migration in `supabase/migrations/` in filename/timestamp order. Follow [Database Migration Instructions](./DATABASE_MIGRATIONS.md). Do not apply a later migration before its prerequisites.

## 4. Configure Auth

In **Authentication → URL Configuration**:

- Set **Site URL** to the canonical deployment origin.
- Add `http://localhost:3000/auth/callback` for local work.
- Add `https://YOUR_DOMAIN/auth/callback` for each deployed environment.
- Do not add broad wildcard production redirects.

Enable the project's email confirmation policy and configure a production SMTP provider. Test confirmation and password recovery links from each environment.

## 5. Realtime and Storage

The migrations add required tables to `supabase_realtime` where supported and create private Storage buckets/policies for profile media, team media, and event/sponsorship documents. The social-removal migration removes legacy community, post, and direct-message upload policies and removes those bucket records only when empty. The later community restoration migration creates a separate public `community-assets` bucket for logos and cover images; uploads and changes are restricted to each authenticated user's folder. If a retired bucket remains because it contains objects, remove or retain those objects through Supabase Storage before deleting the unused bucket. Do not make private buckets public to work around signed-URL or RLS errors.

After applying migrations, verify Realtime is enabled for the project's database and test team messages and core notifications with separate authenticated accounts. Browser clients must use the publishable/anon key and user session, never a service-role key.

## 6. Bootstrap trusted admin roles

Register the intended administrator account first. Then, as a trusted project owner in the SQL Editor, assign the minimum required role:

```sql
insert into public.user_roles (user_id, role)
select id, 'super_admin'
from auth.users
where email = 'admin@example.com'
on conflict do nothing;
```

An ordinary `admin` role is not a substitute for the `/admin` `super_admin` role. Never grant roles from profile metadata, browser code, or a public API.

## 7. Smoke test

Run the SQL checks in [Testing Instructions](./TESTING.md), including the community and social-removal regression checks, then exercise Auth and Realtime with real accounts. SQL fixtures roll back, but still use a non-production project for testing.

## Troubleshooting

- **Missing Supabase environment:** confirm the variable names in `.env.example`, update `.env.local`, and restart the server.
- **Registration reports a missing database function (`PGRST202`)**: the Project URL and publishable key reached Supabase, but the Auth/profile schema migration is missing. Apply all migrations in timestamp order, beginning with `20261215000000_eventify_auth_profiles.sql`, in the correct project's SQL Editor. Confirm each migration succeeds before proceeding; do not skip prerequisites.
- **CMS/opportunity request returns `PGRST205` / “Could not find the table”**: the Project URL and publishable key reached Supabase, but one or more migrations are missing. Apply every migration listed in [Database Migration Instructions](./DATABASE_MIGRATIONS.md) in timestamp order. A publishable key cannot create tables or apply migrations; never replace it with a service-role key in the app.
- **Challenges page reports `PGRST205` / “Could not find the table `public.challenge_discovery` in the schema cache”**: the connected project is missing the challenge schema, or PostgREST has not refreshed its schema cache. Confirm the Project URL, then apply pending migrations in filename order, including `20261226100000_challenges_platform.sql` and the forward repair `20261228100000_repair_challenge_discovery_view.sql`. The repair requires `public.challenges` to exist; do not apply it by itself when the core challenge migration is missing. Afterward, reload the page.
- **Auth callback rejects a URL:** check the configured exact callback URL and redirect allowlist.
- **Realtime doesn't update:** confirm migrations completed and the relevant table is in the Realtime publication; inspect browser console subscription errors.
- **Private file inaccessible:** verify bucket policy, membership, and signed URL behavior. Do not loosen a bucket to public.
- **Admin page redirects away:** verify `super_admin` exists in `user_roles` for the currently authenticated Auth user.

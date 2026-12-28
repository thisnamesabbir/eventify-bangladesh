# Deployment Guide

## Before deployment

1. Use a dedicated production Supabase project and a production SMTP provider.
2. Apply every migration in filename order, including `20261222000000_remove_social_features.sql` and the following `20261222100000_restore_community_system.sql`, and run the SQL smoke tests in staging first.
3. Configure Auth Site URL and exact `/auth/callback` redirect URLs for the production origin.
4. Configure the production environment variables from `.env.example` in the hosting provider's secret/environment settings.
5. Bootstrap and test a trusted `super_admin` account through Supabase administration.
6. Confirm profile, team, event, sponsorship, and community Storage access remains scoped by RLS.
7. Check the three retired social upload buckets; if any still contain objects, remove or retain them using the Supabase Storage workflow before deleting those buckets.

## Build and start

Use a supported Node.js version (20.9 or newer) and npm:

```bash
npm ci
npm run lint
npm run typecheck
npm run build
npm run start
```

Configure the hosting platform to run the build command and serve the Next.js application using its supported Next.js runtime. Use the same environment variables at build/runtime as required by the provider. Do not bake private credentials into build artifacts.

## Environment and secrets

- Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or the configured publishable-key variable accepted by the project), and `NEXT_PUBLIC_SITE_URL`.
- Application applicant/admin email notices are optional. Configure a Resend API key as `RESEND_API_KEY`, a verified sender address as `EMAIL_FROM`, and the server-only `SUPABASE_SERVICE_ROLE_KEY` to load private inbox settings and persist provider outcomes. Set the official recipient and sender display name in **Admin → Applications inbox → Email settings**. Without these values, application records remain saved and the inbox reports email as not configured. Never expose the service-role key or Resend key to browser code.
- The centralized application inbox requires `supabase/migrations/20261217010000_application_inbox.sql` after the existing event, CMS, opportunity, sponsorship, campus ambassador, and official event operations migrations. It synchronizes existing application/registration tables, adds application forms for innovation, volunteer, and organizer submissions, and adds admin-only review, notes, communications, and email preferences.
- Apply `20261216030000_sponsorship_management.sql` after the existing CMS and organization migrations. It adds sponsorship application fields, private proposal storage, reviewer/communication tables, and Super Admin policies. Run `supabase/tests/sponsorship_management.sql` in the test/staging project after applying migrations.
- Treat all `NEXT_PUBLIC_*` values as public.
- Keep any future service-role or database credentials server-only in the hosting provider's secret store. The browser must never receive them.
- Use separate values and projects for staging and production.
- Rotate credentials if they were ever committed, shared, or included in a client bundle.

## Operational checks

- Serve only over HTTPS and configure the canonical site origin.
- Check `/`, `/login`, and protected-route redirects after every deployment.
- Verify email confirmation, password reset, and sign-out.
- Test event/team/announcement notifications and profile/team private-storage access with real accounts.
- Test public/private community discovery, membership moderation, activities, announcements, and community event registration with separate accounts.
- Check `/admin` with an ordinary user and with the trusted super administrator.
- Inspect provider logs and Supabase Auth/database logs without recording access tokens or message content.
- Monitor database backups, migration status, email deliverability, Realtime connections, and Storage usage.

## Rollback

Prefer a forward corrective migration over manually editing production schema. Before a migration, capture a database backup and retain the prior application release. If a release must be rolled back, make sure the prior code remains compatible with the already-applied schema; do not assume reverting application code reverts SQL or Storage policy changes.

## Maintenance mode

Eventify's platform setting can enable maintenance behavior through the request proxy. Use the trusted admin control plane, verify status in staging, and retain an operational path for administrators to disable maintenance.

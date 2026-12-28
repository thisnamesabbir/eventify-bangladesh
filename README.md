# Eventify

Eventify is a student-focused event management and booking platform for Bangladesh. The tagline is **Connect. Create. Compete. Grow.**

## Requirements

- Node.js 20.9 or newer
- npm
- A Supabase project for database and authentication features

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and add the project URL and publishable key from your Supabase project settings.

   ```bash
   cp .env.example .env.local
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run the TypeScript compiler without emitting files |

## Operator guides

- [Supabase Setup Guide](./docs/SUPABASE_SETUP.md)
- [Deployment Guide](./docs/DEPLOYMENT.md)
- [Database Migration Instructions](./docs/DATABASE_MIGRATIONS.md)
- [Testing Instructions](./docs/TESTING.md)

## Stack and structure

- Next.js App Router, React, and TypeScript
- Tailwind CSS v4
- Supabase SSR/browser client helpers; Supabase provides the PostgreSQL database
- Lucide React, Radix Dialog, next-themes, and Sonner
- `src/app`: route groups, loading, and error boundaries
- `src/components`: workspace shell and reusable UI foundations
- `src/lib`: navigation metadata, class utilities, and Supabase clients

The app includes `/`, the protected Events workspace (`/events`, `/events/[slug]`, `/events/create`, `/events/manage`, and `/events/saved`), Community discovery and workspaces (`/community`, `/community/explore`, `/community/create`, `/community/my-communities`, and `/community/[slug]`), the Super Admin Event Control Center at `/admin/events`, public opportunities at `/opportunities` with application tracking at `/opportunities/applications`, the separate Super Admin control center at `/admin` (including `/admin/opportunities`), team discovery and profiles, notifications at `/notifications`, global event/team discovery at `/search`, event and team leaderboards at `/leaderboards`, and certificate management at `/certificates`. Public certificate verification is available at `/certificates/verify/[code]`.

## Supabase and security

Create a Supabase project to provision the PostgreSQL database. Copy its Project URL and publishable key into `.env.local`; the legacy anon key is accepted for existing projects. Keep `NEXT_PUBLIC_SITE_URL` set to the canonical app origin in each environment. The browser and server helpers are in `src/lib/supabase/`; they throw a clear error if the required Supabase values are missing. Never expose a secret/service-role key, database password, or connection string in frontend environment variables.

### Apply the database migrations

Run the files, in timestamp order, in the Supabase Dashboard SQL Editor:

1. `supabase/migrations/20261215000000_eventify_auth_profiles.sql` creates profiles from Auth users, enables profile RLS, adds the username-availability RPC, and creates a read-only-to-users `user_roles` table.
2. `supabase/migrations/20261215010000_event_management.sql` creates event categories, events, organizer assignments, private event details, registrations, announcements, and bookmarks. It seeds the event categories and configures RLS, atomic registration/cancellation RPCs, and registration-count triggers.
3. `supabase/migrations/20261215020000_community_system.sql` and `20261215030000_friends_and_messaging.sql` are historical migrations retained for ordered upgrades; later forward migrations remove the legacy social schema, policies, realtime membership, and storage buckets.
4. `supabase/migrations/20261215040000_team_management.sql` creates team categories, profiles, roles, membership requests, private chat, announcements, activity, and event links. RLS protects private teams and team data; RPCs enforce role checks and atomic member-capacity limits. The migration also creates the private `team-media` bucket and Realtime publication/policies.
5. `supabase/migrations/20261215050000_super_admin_dashboard.sql` adds the separate `/admin` experience, trusted `super_admin` role, live aggregate/search RPCs, account verification and suspension, official announcements, platform settings, audit logging, and strict administrative RLS. The platform registration setting is enforced by the Auth profile trigger, and maintenance mode is enforced at the request proxy.
6. `supabase/migrations/20261215060000_notifications_discovery_certificates.sql` adds user-scoped notifications and preferences, event/team notification triggers, event certificate templates and participant issuance, public certificate verification, competition awards, team achievements, and the real-data leaderboard RPC. Notifications and team achievements are included in Supabase Realtime; private notification reads, changes, and deletes are restricted to each authenticated owner.
7. `supabase/migrations/20261216010000_organization_identity.sql` configures public organization identity.
8. `supabase/migrations/20261216020000_content_management_system.sql` adds CMS pages, opportunity records/categories, public submissions, and related content workflows.
9. `supabase/migrations/20261216030000_sponsorship_management.sql` adds sponsorship review and private document handling.
10. `supabase/migrations/20261216040000_campus_ambassador_program.sql` adds ambassador applications, review, and member workspaces.
11. `supabase/migrations/20261216050000_opportunities_participation.sql` adds published discovery fields, the requested opportunity categories, private bookmarks and applications, and database-enforced eligibility to submit, duplicate, deadline, team, participant-limit, and applicant-privacy controls. It seeds categories only, never sample opportunity listings.
12. `supabase/migrations/20261216060000_official_event_operations.sql` adds extended event configuration, team registration, reviewed applications and waitlists, attendance, schedules, verified winners, certificates, and private required-document uploads. Super Admins alone can approve or publish events; drafts cannot be published without prior approval.

Apply every migration file in `supabase/migrations/` in filename order, including later forward migrations. `20261222000000_remove_social_features.sql` removes legacy social-network functionality while preserving account, event, team, admin, notification, and certificate services. The following `20261222100000_restore_community_system.sql` migration adds organized communities with private/public membership, official announcements, activities, and community-linked events that use Eventify's existing registration system. It does not restore feeds, personal posts, likes, comments, or follows.
`20261222105000_community_legacy_schema_bridge.sql` keeps compatibility with the earlier community privacy/status database policies.
`20261222110000_community_short_description_compat.sql` repairs the community discovery fields and event link for deployments that still have the earlier community schema. It preserves existing records and maps legacy privacy/status values to the current visibility/active fields.
`20261222120000_community_assets_storage.sql` ensures the public `community-assets` bucket and owner-scoped Storage policies exist with the image formats and size limit used by community image uploads.
`20261222130000_community_workspace_schema_repair.sql` restores missing community membership requests, announcements, activities, role management, and their RLS-protected database operations without deleting legacy community chat data.
`20261222140000_community_event_and_input_compat.sql` aligns older community validation limits and connects authorized community administrators to the existing Eventify event lifecycle.
`20261222150000_community_schema_edge_compat.sql` supports deployments both with and without the legacy community-ban table.

The event migration keeps online meeting URLs in `event_private_details`; only event managers, administrators, and confirmed participants can read them. Participant registration rows are private to the participant and event managers/administrators. Registration limits and deadlines are checked in PostgreSQL while the event row is locked.

To provision an ordinary event administrator, use the Supabase SQL Editor with a trusted project owner account after the user has registered:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'
from auth.users
where email = 'admin@example.com'
on conflict do nothing;
```

The `/admin` control center specifically requires `super_admin`; an ordinary `admin` role is not sufficient. The Auth callback accepts only safe same-origin redirect paths, and private Eventify storage writes require an active account. Bootstrap at least one super administrator from the trusted Supabase SQL Editor after that account has registered:

```sql
insert into public.user_roles (user_id, role)
select id, 'super_admin'
from auth.users
where email = 'super-admin@example.com'
on conflict do nothing;
```

Never grant this role from client code, profile metadata, or user-editable fields. The dashboard reads real database records, requires the verified role in the server layout and page, and repeats authorization inside privileged database RPCs. The separate admin shell is not part of the regular workspace. Database-backed actions are written to `admin_audit_logs`; private direct-message text is visible to super admins only when a message has been reported.

### Configure Auth URLs and email

In Supabase Authentication URL Configuration, set the Site URL to your app origin and add these Redirect URLs:

- `http://localhost:3000/auth/callback` for local development
- `https://your-production-domain/auth/callback` for production

Enable email confirmations in Authentication settings and configure SMTP for production delivery. Signup confirmation and password-reset links use `/auth/callback`; that handler exchanges the PKCE code and only redirects to a same-origin path. The password reset page requires the session created by that callback.

### Profile and authorization behavior

Profiles are keyed by `auth.users.id`; the database trigger creates the initial row. Users can read authenticated profiles and insert/update only their own row. PostgreSQL's unique constraint is the final authority for username duplication. The separate `user_roles` table permits users to read their own role but gives client roles no write privileges. `/admin` requires a server-verified `super_admin` role. Admin grants must be made through trusted database administration, never user metadata or profile forms.

Every non-public workspace route is checked by `src/proxy.ts` using Supabase `getClaims()` and rechecked by the protected workspace layout. Server Actions independently validate input and authenticate profile/password mutations. Supabase Auth stores and verifies passwords; this app never writes plaintext passwords to PostgreSQL.

Event creators are assigned as event owners by a database trigger. Ordinary organizers can create drafts and submit events for review, but cannot publish them; only users with the trusted `admin` role can approve/reject submissions and publish approved events. Organizer edits require review again. RLS and database triggers also protect lifecycle status transitions, private participant lists, review metadata, and the registration counter.

The supplied Eventify logo and homepage banner are bundled in `public/branding/` and are used as the default branding throughout the marketing, authentication, and workspace layouts. Configure custom organization assets from the Super Admin settings page to override these defaults.

### Event workflows and smoke tests

The Events workspace supports discovery with search/category/date/format filters, event details, organizer event creation/editing/deletion, registration/cancellation and a personal registration-status list, saved events, announcements, participant lists for organizers, event lifecycle updates, and administrator approval. Event times are entered and displayed in Bangladesh time (Asia/Dhaka). Event banner images are currently supplied as image URLs; event records, registrations, announcements, and bookmarks are stored in Supabase.

The public Opportunities catalog at `/opportunities` lists only database records explicitly published by a Super Admin. Students can search/filter, bookmark listings, apply individually or with a team through the internal Eventify form, and review private application statuses. Deadlines are entered and shown in Bangladesh time (Asia/Dhaka). External application methods link to the organizer's site; Eventify does not claim to verify an external submission or status. Super Admins manage opportunities and applicant reviews from `/admin/opportunities`. Run `supabase/tests/opportunities.sql` in a non-production project after applying all prerequisite migrations.

After applying the migrations, run the current database smoke tests, including `supabase/tests/social_removal_regression.sql`, in the Supabase SQL Editor as a trusted database owner. These tests create temporary Auth users where needed and end with `ROLLBACK`, so their fixtures are not persisted. The social-removal regression verifies that social tables and routines are gone while account, event, team, notification, admin, and certificate schema remains.

Teams are discoverable at `/teams` and each public profile/dashboard is available at `/teams/[username]`. Any signed-in user can create a public or private team. Team leaders and admins can edit settings, invite members, review join requests, publish announcements, and connect published events; only leaders can delete teams, assign admin roles, or transfer leadership. Members can use live team chat, view announcements and activity, and leave (except the leader, who must transfer leadership first). Team images are JPEG, PNG, or WebP up to 5 MB and are served through short-lived signed URLs from the private `team-media` bucket. `supabase/tests/team_management.sql` exercises the team lifecycle using temporary authenticated users.

Notifications are generated by database triggers for team activity and invitations, event registration and updates, event decisions, and official announcements. `/notifications` includes a live unread badge, inbox, mark-read/delete actions, and event/team/announcement preferences. `/search` searches active events and public teams using the connected database, with event/team category filters.

Event organizers can configure a certificate template and issue unique certificates to confirmed participants after the event is completed. Recipients can download a PDF from `/certificates`, and anyone can verify a code at `/certificates/verify/[code]` without access to the recipient's other account information. Organizers can also record competition awards for confirmed participants of completed events. Team leaders/admins can record team achievements on team dashboards. `/leaderboards` calls a database RPC for confirmed event participation, public team achievements, competition awards, and contributions in public communities; no sample or synthetic rankings are used.

Run `supabase/tests/notifications_discovery_certificates.sql` after applying all migrations. It checks event and announcement notification generation, per-user read/preferences/delete access, certificate issuance and anonymous verification, competition awards, team achievements, and the remaining event/team leaderboard branches. The SQL test rolls back its temporary users and records.

Notifications, discovery, certificates, leaderboards, authentication forms, email confirmation, recovery, session refresh, protected routes, team management, and profile editing require the Supabase project and migrations above.
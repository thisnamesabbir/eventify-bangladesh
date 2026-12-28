# EVENTIFY Super Admin Panel Runtime Audit

Audit date: 2026-12-20

Scope: read-only source and migration audit. No SQL was executed, no database was contacted, and no application files were modified. Live database values supplied for this audit: 2 profiles, 1 user role, 0 communities, 0 teams, 0 events.

## 1. Overall Health Summary

Status: **BROKEN / PARTIAL**

The `/admin` route has server-side Super Admin protection and a coherent UI shell. It is not presently proven to be runtime-complete.

Confirmed source problems:

1. Dashboard statistics and analytics are coupled in one loader. If analytics fails or returns no `months` array, the loader discards valid dashboard statistics and sets the entire dashboard to an error state.
2. The live function inventory is missing `admin_list_moderation_posts`. The post-moderation UI calls this RPC, so that module cannot currently return records from the live database.
3. The live inventory does not confirm `admin_inspect_moderated_post`; it must not be assumed available.
4. The Application Inbox route exists but is absent from the admin sidebar and generic `AdminSection` navigation.
5. Event operations are split between server actions and direct table mutations, while the general dashboard also uses `admin_manage`. This creates inconsistent audit and validation behavior.
6. CMS mutations use direct Supabase table operations and rely on RLS policies plus trigger auditing. This works only if the latest CMS migrations are deployed.
7. Sponsorship and Campus Ambassador APIs are server-authorized and contain validation, but their actual source tables/RPCs cannot be confirmed live from source alone.
8. The dashboard has an empty-state bug: both `stats` and `analytics` start as loading but the overview metrics only become usable after both RPCs succeed.

## 2. Module Statuses

| # | Module | Status | Summary |
|---|---|---|---|
| 1 | Overview/dashboard statistics | BROKEN | RPC success is coupled to analytics success. |
| 2 | Analytics/charts | BROKEN | Loader requires `months`; analytics remains loading or unavailable until RPC shape succeeds. |
| 3 | User management | PARTIAL | Search RPC and `admin_manage` exist in source, but live RPC deployment and returned profiles need verification. |
| 4 | Event management | PARTIAL | UI and server actions exist, but live event tables/RLS/data state are unverified. |
| 5 | Organizer management | PARTIAL | Direct Supabase query/action exists, but live organizer relationships and RLS are unverified. |
| 6 | Team management | PARTIAL | Direct queries and `admin_manage` actions exist, but 0 live teams and RPC/RLS state are unverified. |
| 7 | Community management | PARTIAL | Direct queries and `admin_manage` actions exist, but 0 live communities and latest migration state are unverified. |
| 8 | Post moderation | BROKEN | UI calls live-missing `admin_list_moderation_posts`. |
| 9 | Message reports | PARTIAL | Direct report queries and `admin_manage` status/remove actions exist. Live report tables/RLS are unverified. |
| 10 | User reports | PARTIAL | Direct report queries and account/report actions exist. Live report rows/RLS are unverified. |
| 11 | Announcements | PARTIAL | Dedicated RPC exists in source. Live RPC deployment and official community identity remain unverified. |
| 12 | Platform settings | PARTIAL | Runtime flags and settings RPC exist in source. Live settings rows and proxy behavior are unverified. |
| 13 | Website CMS | PARTIAL | Direct mutations and CMS list RPC exist in source. Live CMS RPC/table/policy state is unverified. |
| 14 | Sponsorship management | PARTIAL | Dedicated route/API and table UI exist. Live tables, RLS, storage, and email configuration are unverified. |
| 15 | Campus Ambassador | PARTIAL | Public/admin UI, API, and review RPC exist. Live application tables/RPC/storage state are unverified. |
| 16 | Admin roles | PARTIAL | `admin_manage("role")` contains protections. Live role count and RLS state determine whether actions succeed. |
| 17 | Audit logs | PARTIAL | Audit table, Super Admin SELECT policy, and several trigger/RPC writers exist. Some direct actions lack consistent auditing. |

## 3. Source Files and Entry Points

### Authentication and shell

- `src/app/(admin)/admin/layout.tsx`
- `src/app/(admin)/admin/page.tsx`
- `src/components/admin/admin-shell.tsx`
- `src/lib/auth/current-user.ts`
- `src/proxy.ts`

Confirmed: `/admin` calls `requireSuperAdmin()` before rendering. The layout and page server-check the active Super Admin role.

### Main admin dashboard

- `src/components/admin/super-admin-dashboard.tsx`

Important functions:

- `loadStats()`
- `loadRecords()`
- `runAction()`
- `moderatePost()`
- `inspectPost()`
- `manageAnnouncement()`
- `ensureOfficialCommunity()`
- `saveOrganizationSettings()`
- `saveSettings()`
- `uploadBrandAsset()`

### Specialized routes

- `src/app/(admin)/admin/events/page.tsx`
- `src/components/admin/event-control-center.tsx`
- `src/app/actions/event-admin.ts`
- `src/app/(admin)/admin/cms/page.tsx`
- `src/components/admin/cms-dashboard.tsx`
- `src/app/(admin)/admin/sponsorships/page.tsx`
- `src/components/admin/sponsorship-dashboard.tsx`
- `src/app/(admin)/admin/campus-ambassadors/page.tsx`
- `src/components/admin/campus-ambassador-dashboard.tsx`
- `src/app/(admin)/admin/application-inbox/page.tsx`
- `src/components/admin/application-inbox-dashboard.tsx`

## 4. Module-by-Module Diagnosis

### 1. Overview and Dashboard Statistics

UI: `SuperAdminDashboard`, Overview section.

Calls:

```text
supabase.rpc("admin_dashboard_stats")
supabase.rpc("admin_analytics")
```

Source RPCs:

- `public.admin_dashboard_stats()`
- `public.admin_analytics()`

Both exist in the migration source and are SECURITY DEFINER.

Root cause:

`loadStats()` waits for both RPC calls. It only sets `stats` after both analytics and stats return valid data:

```text
if (error || analyticsError || !data || !Array.isArray(monthRows)) {
  setStats(null);
  setAnalytics(null);
}
```

Therefore, one analytics failure discards successful dashboard statistics.

Live context confirms both RPC names exist. It does not prove their implementation matches the source or that they execute successfully. Likely causes of the current `—` state include:

- The live analytics function missing required tables or columns.
- The live analytics function has an older return shape.
- Super Admin authorization/RLS inside the SECURITY DEFINER function differs from source.
- Network or Supabase session claim failure.

Frontend fix: load statistics and analytics independently and set each state independently.

RPC fix: only if live RPC output or error proves a schema mismatch.

### 2. Analytics

UI: Overview chart and Analytics section.

Source return shape:

```json
{
  "months": [
    {
      "month": "...",
      "users": 0,
      "events": 0,
      "teams": 0,
      "communities": 0,
      "registrations": 0,
      "community_messages": 0,
      "team_messages": 0
    }
  ]
}
```

Source RPC: `public.admin_analytics()`.

Confirmed failure path: `loadStats()` is stuck or unavailable whenever `monthRows` is not an array.

No chart library or fake data is used.

### 3. User Management

UI: Users records table.

Call: `admin_search_users(search_text, result_limit)`.

Source signature:

```text
admin_search_users(search_text text default '', result_limit integer default 100)
```

Source return fields:

- `id`
- `username`
- `full_name`
- `avatar_url`
- `institution`
- `account_status`
- `is_verified`
- `created_at`

Admin actions use `admin_manage`:

- `verify`
- `account_status`
- `role`

The UI has loading and error states.

Confirmed data: 2 profiles, 1 user role live.

Blocked by live verification: exact search RPC signature, active-account status values, and role table state.

RLS: source grants Super Admin profile and role reads.

Potential frontend bug: users are identified by `row.id`, while `recordId()` correctly supports `row.id`.

### 4. Event Management

UI:

- Main dashboard Event section.
- `/admin/events` Event Control Center.

Main dashboard actions call `admin_manage`.

Dedicated server actions include:

- `createOfficialEvent`
- `updateOfficialEvent`
- `deleteOfficialEvent`
- `setOfficialEventFeatured`
- `setOfficialEventStatus`
- `reviewOfficialRegistration`
- `setOfficialEventAttendance`
- `assignEventOrganizer`
- `addOfficialEventSchedule`
- `deleteOfficialEventSchedule`
- `addOfficialEventWinner`
- `issueEventCertificate`

Confirmed live state: 0 events.

Missing live confirmation:

- Event tables and columns.
- Registration detail tables.
- Active Super Admin event policies.
- `event_categories` availability.
- Status-transition constraints.
- Certificate columns and RLS.

Confirmed audit inconsistency:

- `admin_manage` event actions insert `admin_audit_logs`.
- Several dedicated server actions update event tables directly and do not consistently insert audit logs.

Potential root failure:

- Dedicated event status changes use direct table updates rather than `admin_manage`, so they may not be audited and may diverge from a source transition guard.
- Event create/update perform sequential operations and may leave partial state after private details or registration questions fail.

### 5. Organizer Management

UI: Organizer records table.

Source query:

```text
event_organizers.event_id, user_id, organizer_role, created_at
```

Action: `admin_manage("organizer_role")`.

The RPC requires:

- `role in ('owner', 'manager')`
- The `user_id` to already exist in `event_organizers` for the target event.

Live state: 0 events means no organizer records are expected.

This module is source-PARTIAL and cannot be end-to-end tested without real event-organizer relationships.

### 6. Team Management

UI: Teams records table.

Queries:

```text
teams: id, name, username, leader_id, visibility, status, max_members, created_at
```

Actions:

- `team_status`
- `team_leader`
- `delete_team`

Root risks:

- Uses browser prompts for leader selection rather than a validated member picker.
- `team_leader` requires the target user to exist in `team_members`.
- Deletion removes storage objects under `team-media` and deletes the team.
- Live teams are 0, so no mutation can be confirmed.

Server/RPC authorization: source `admin_manage` checks Super Admin.

### 7. Community Management

UI: Communities records table.

Queries:

```text
communities: id, name, slug, owner_id, is_private, status, created_at
```

Actions:

- `community_status`
- `community_owner`
- `community_moderator`

Confirmed live state: 0 communities.

The source RPC protects official communities through separate community and membership migrations, but the live migration state is not confirmed.

Risk: `community_owner` accepts only an existing `community_members` row. It first demotes the existing owner row and then promotes the target row. Owner transfer compatibility depends on the latest ownership migration.

### 8. Post Moderation

UI: Post moderation table and inspection dialog.

Calls:

```text
admin_list_moderation_posts(include_reported, page_size, page_offset)
admin_inspect_moderated_post(target_post_id)
moderate_social_content(content_type, content_id, action)
```

Confirmed live database fact: `admin_list_moderation_posts` was not found.

Confirmed runtime result: the UI call is unresolved and no live moderation-post list can load.

Additional live risk:

- `admin_inspect_moderated_post` was not stated in the live function inventory and is unverified.
- `moderate_social_content` exists in source and supports post moderate/restore/delete.
- The moderation RPC currently does not visibly insert `admin_audit_logs`.

Frontend fix: handle PGRST202/function-not-found distinctly and load an empty/error state rather than generic table failure.

Required RPC fix or migration: deploy or recreate the exact missing moderation list RPC before this module can work.

### 9. Message Reports

UI: Direct and community message report table.

Live queries:

- `message_reports` with nested `direct_messages`
- `community_message_reports` with nested `community_messages`

Actions:

- `message_report_status`
- `community_report_status`
- `delete_reported_message`

Source `admin_manage` updates status and removes/blankens the target message.

The frontend combines direct and community reports with `report_type`.

Potential mismatch: live nested relationship names and foreign keys must match the source tables.

Audit: status/message actions are handled by `admin_manage`, which logs the action.

### 10. User Reports

UI: User report table.

Queries:

```text
user_reports(id, reporter_id, reported_user_id, reason, status, created_at)
```

Actions:

- `user_report_status`
- `account_status`

The account suspension action is a real `profiles.account_status` update through `admin_manage` and is audited.

Live status: blocked on live report table/RLS data.

### 11. Announcements

UI: Announcement creation, edit, publish, pin, delete, and official-community provisioning.

Calls:

- `manage_eventify_announcement`
- `ensure_eventify_official_community`

Source signatures:

```text
manage_eventify_announcement(action_name text, target_announcement_id uuid, action_value jsonb)
ensure_eventify_official_community()
```

Source behavior: save, publish, pin, and delete are active-Super-Admin checks and audit writes.

Potential mismatch:

- UI text says EVENTIFY OFFICIAL; source migration enforces canonical EVENTIFY OFFICIAL identity.
- Live official community state is not supplied.
- Live RPC existence and return shape are unverified.

### 12. Platform Settings

UI: Settings form and organization identity form.

Storage:

- `platform_settings`
- `admin_save_organization_identity()`
- `admin_set_organization_setting()`
- `platform_runtime_flags()`

Runtime behavior:

- Maintenance mode is read by the Next.js proxy.
- Registration enabled is read by `handle_new_auth_user()` and runtime flags.
- Organization identity is cached/publicly loaded.

Source issues:

- The main settings form stores `homepage_announcement`, `maintenance_mode`, `registration_enabled`, and `platform_policies` through `admin_manage`.
- The organization identity form stores additional identity keys through a dedicated RPC.
- Brand assets upload through `/admin/organization-assets` and then save a setting key.

Live verification required for settings rows and RPC deployment.

### 13. Website CMS

UI: `/admin/cms` with direct table queries and mutations.

Loader: `admin_cms_list(module_key, search_text, page_offset, page_size)`.

Confirmed source: `admin_cms_list` exists in migration source and is SECURITY DEFINER.

Mutations:

- Direct insert/update/delete on CMS tables.
- RLS policies require active Super Admin.
- CMS trigger `audit_cms_change` writes audit logs.

Frontend mismatches requiring live verification:

- Module table/column names.
- CMS RPC module-key support.
- Live RLS grants and policies.
- Composite-table rows without a single `id` column.

The CMS UI does not have a dedicated server RPC for mutations. This is source-PARTIAL and database-state dependent.

### 14. Sponsorship Management

UI: dedicated `/admin/sponsorships` dashboard.

API:

- `GET /api/admin/sponsorships/reviewers`
- `PATCH /api/admin/sponsorships/[id]`
- `POST /api/admin/sponsorships/[id]`
- `GET /api/admin/sponsorships/[id]/attachment`

Authorization: active Super Admin check in `authorizeSponsorshipAdmin()`.

Data: `sponsor_applications` and `sponsor_application_communications`.

Confirmed source: RLS and audit trigger support exist.

Live risk:

- Table columns or migration state may be incomplete.
- Email configuration may be absent.
- Attachment storage path and bucket policy may be incomplete.

The UI correctly distinguishes warning messages from success for non-fatal email/history failures.

### 15. Campus Ambassador Management

UI: `/admin/campus-ambassadors`.

API:

- `PATCH /api/admin/campus-ambassadors/[id]`
- `POST /api/admin/campus-ambassadors/[id]`
- `GET /api/admin/campus-ambassadors/reviewers`
- CV and member-record routes.

RPC: `review_campus_ambassador_application(...)`.

Source behavior:

- Updates application status and admin fields.
- Creates ambassador profile and access row when Selected.
- Suspends ambassador when status leaves Selected.
- Writes application history entries.

Live verification required:

- RPC signature and implementation.
- `campus_ambassador_applications` and access-table columns.
- CV bucket policies.
- Email configuration.

Public application flow source exists at `/campus-ambassador` and `/ambassadors/apply`.

### 16. Admin Roles

UI: roles table plus role-grant form.

RPC: `admin_manage("role", "user", target_id, { role, enabled })`.

Source protections:

- Prevents action if target equals caller.
- Allows `admin`, `super_admin`, `organizer`, `moderator` only.
- Prevents removal of the last Super Admin.
- Inserts or deletes the role row.
- Calls `admin_audit_logs` after successful action.

Live blocker: exactly 1 user role exists. UI role removal must be tested against last-Super-Admin protection.

### 17. Audit Logs

UI: audit records table.

Query:

```text
admin_audit_logs
```

Source RLS: Super Admin SELECT-only policy.

Source writers:

- `admin_manage`
- Announcement RPC
- CMS audit trigger
- Campus Ambassador trigger/history facilities
- Application, sponsorship, and other specialized triggers

Root risk: not every direct mutation is wired to `admin_audit_logs`.

Confirmed inconsistency:

- Direct event server actions do not all call `admin_manage` or another audit RPC.
- Post moderation does not visibly insert `admin_audit_logs`.
- Sponsorship and application history may be separate from `admin_audit_logs`.

## 5. Missing RPC Functions and Schema Mismatches

### Confirmed missing live RPC

- `admin_list_moderation_posts(boolean, integer, integer)`

This is why post moderation cannot load live records.

### Live unconfirmed, source-defined

- `admin_inspect_moderated_post(uuid)`
- `admin_dashboard_stats()`
- `admin_analytics()`
- `admin_search_users(text, integer)`
- `admin_manage(text, text, text, jsonb)`
- `admin_cms_list(text, text, integer, integer)`
- `review_campus_ambassador_application(uuid, text, text, uuid, text, text)`
- `manage_eventify_announcement(text, uuid, jsonb)`
- `ensure_eventify_official_community()`
- `moderate_social_content(text, uuid, text)`
- `platform_runtime_flags()`

### Confirmed live context not sufficient for remote schema

Source migrations do not prove live application. No live RPC overload inventory was provided for these names.

## 6. RLS and Authorization Problems

No blanket RLS bypass was found in source.

Confirmed controls:

- Server layouts call `requireSuperAdmin()`.
- Specialized sponsor and ambassador APIs re-check active profile plus Super Admin role.
- Statistics and analytics RPCs check `is_super_admin()`.
- CMS mutations require active Super Admin policies.
- Audit logs are SELECT-only to Super Admins.

Potential runtime blockers:

- Live `is_super_admin()` may differ from source.
- Live policies may not have latest CMS/sponsor/ambassador migrations.
- Direct browser mutations can fail if table grants or policies are incomplete.
- The UI does not prove RPC authorization if the live migration version is older.

## 7. Frontend Fixes Required

1. Split dashboard stats and analytics loading.
2. Add independent error states for stats and analytics.
3. Add a specific PGRST202 state for missing post-moderation RPC.
4. Disable or hide post moderation until the missing RPC exists.
5. Replace native browser prompts for team/community/user selection with validated selectors.
6. Add explicit member and role-loading states to team/community actions.
7. Refresh announcement and official-community state after mutations.
8. Normalize report-loading errors for missing nested relationships.
9. Add Application Inbox to `AdminSection` and the admin sidebar.
10. Add per-action busy states where specialized modules currently only use broad busy state.
11. Prevent fake success messages in any action whose mutation or follow-up refresh fails.

## 8. API/RPC Fixes Required

Frontend-independent RPC work:

1. Deploy or recreate `admin_list_moderation_posts`.
2. Verify `admin_inspect_moderated_post`.
3. Make `admin_dashboard_stats` and `admin_analytics` independent of each other and preserve valid partial output.
4. Standardize admin action audit recording.
5. Make post moderation add `admin_audit_logs` entries.
6. Make event create/update/status/delete actions use the same audited RPC path or add explicit audit writes.
7. Add a transactional application-inbox status update if source and inbox records must remain synchronized.
8. Reconcile any live RPC signatures with the frontend parameter names.

No frontend can safely repair a missing live RPC or live schema mismatch by itself.

## 9. New Migration Work Likely Required

Source-confirmed migration gaps:

- Missing live `admin_list_moderation_posts`.
- Latest source migration set may not be live.
- Open World migration is absent.
- Live CMS, sponsorship, ambassador, and team policies must be reconciled.

Likely migration work:

1. Reapply or add missing admin moderation RPCs.
2. Add missing audit log writes to post moderation and direct event mutations.
3. Add explicit application-inbox transaction RPC.
4. Verify official-community identity migration is applied.
5. Add Open World identity/backfill migration if that feature is required.

No migration should be created or applied without isolated database verification.

## 10. Dependency-Ordered Implementation Plan

1. Inspect live RPC signatures and migration history manually.
2. Split dashboard stats and analytics loaders.
3. Restore `admin_list_moderation_posts` and verify post inspection.
4. Reconcile event and organizer tables/RLS.
5. Repair report and moderation actions.
6. Reconcile team/community owner and moderation RPCs.
7. Add consistent audit writes.
8. Add Application Inbox to the admin shell.
9. Reconcile platform settings and runtime maintenance flags.
10. Reconcile CMS direct mutations and RPC list behavior.
11. Test sponsorship APIs and storage.
12. Test Campus Ambassador RPC and public application lifecycle.
13. Test role protection and last-Super-Admin behavior.
14. Run live workflow tests only in an isolated test database.

## 11. Acceptance Tests

### Overview

- With valid Super Admin session, statistics show 2 users and 0 event/team/community counts.
- Analytics failure must not erase successful statistics.
- Refresh loads both independently.

### Analytics

- RPC returns 12 month entries.
- Empty datasets return zero values, not loading forever.
- Failed RPC shows an explicit error.

### User Management

- Search returns the 2 live profiles.
- Verify/suspend actions persist.
- Active status and role UI refreshes.

### Event Management

- Create draft, reject, approve, publish in valid order.
- Publish only from Approved.
- Edit, register, attendance, schedule, winner, and certificate workflows persist.
- Delete cascades or fails safely.

### Organizer Management

- Assign an organizer only to a real event/user.
- Role changes persist and refresh.

### Team Management

- 0 teams is empty state.
- Team status, leader, and delete actions work for real data.
- Every action refreshes records and stats.

### Community Management

- 0 communities is empty state.
- Community status, owner, and moderator actions work only for real members.
- Official community cannot be suspended or owner-changed incorrectly.

### Post Moderation

- Moderation list returns records or an explicit missing-RPC error.
- Inspect returns exact post data.
- Moderate, restore, and delete persist and refresh.
- Action is audited.

### Message Reports

- Direct/community reports load separately and merge correctly.
- Review/dismiss/remove actions persist.
- Storage and message text are removed consistently.

### User Reports

- Review/dismiss/suspend actions persist.
- Suspension cannot alter roles or authorization unexpectedly.

### Announcements

- Create, edit, publish, unpublish, pin, unpin, and delete persist.
- Audit log contains the action and actor.
- Official community provisioning is repeatable.

### Platform Settings

- Maintenance mode redirects non-admin users.
- Registration setting blocks registration when disabled.
- Policy/identity settings affect public pages.
- Brand uploads persist and render.

### CMS

- Every CMS module list returns data or explicit errors.
- Create/edit/delete operations persist and refresh.
- CMS audit triggers log actor/action/target.

### Sponsorship

- Admin can list, filter, review, assign, communicate, and paginate.
- Status and communication history persist.
- Email failure does not claim the status was not saved.

### Campus Ambassador

- Public application saves a real row.
- Admin review RPC persists status and assignments.
- Selected status creates ambassador and access rows.
- Rejection leaves no ambassador access.
- CV download respects private storage policy.

### Admin Roles

- Active Super Admin can grant valid roles.
- Normal/admin users cannot grant themselves Super Admin.
- Last Super Admin cannot be removed.
- Role changes refresh and are audited.

### Audit Logs

- Privileged actions create one traceable audit entry.
- Ordinary users cannot list or modify audit rows.
- Actor, action, entity, entity ID, details, and timestamp are present.

## 12. Local Check Results

- `npm run typecheck`: passed.
- Project ESLint: completed with one warning:
  - `src/app/(admin)/admin/page.tsx`: unused `connection` import.
- No TypeScript errors were reported.
- No SQL or live database tests were executed.

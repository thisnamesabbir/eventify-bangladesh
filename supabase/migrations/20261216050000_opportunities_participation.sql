alter table public.opportunities
  add column if not exists location_mode text not null default 'unspecified'
    check (location_mode in ('online', 'offline', 'hybrid', 'unspecified')),
  add column if not exists eligibility text not null default ''
    check (char_length(eligibility) <= 10000),
  add column if not exists required_documents jsonb not null default '[]'::jsonb
    check (jsonb_typeof(required_documents) = 'array' and jsonb_array_length(required_documents) <= 30),
  add column if not exists application_method text not null default 'internal'
    check (application_method in ('internal', 'external')),
  add column if not exists participation_mode text not null default 'individual'
    check (participation_mode in ('individual', 'team')),
  add column if not exists max_participants integer
    check (max_participants is null or max_participants between 1 and 100000),
  add column if not exists allow_duplicate_applications boolean not null default false,
  add column if not exists application_instructions text not null default ''
    check (char_length(application_instructions) <= 5000);

alter table public.opportunities
  drop constraint if exists opportunities_external_application_url_check;
alter table public.opportunities
  add constraint opportunities_external_application_url_check
  check (application_method <> 'external' or application_url ~* '^https?://');

insert into public.opportunity_categories (name, slug, position, is_published)
values
  ('Hackathons', 'hackathons', 1, true),
  ('Robotics Competitions', 'robotics-competitions', 2, true),
  ('Gaming Tournaments', 'gaming-tournaments', 3, true),
  ('Esports', 'esports', 4, true),
  ('Programming Contests', 'programming-contests', 5, true),
  ('Cybersecurity Challenges', 'cybersecurity-challenges', 6, true),
  ('Workshops', 'workshops', 7, true),
  ('Technology Conferences', 'technology-conferences', 8, true),
  ('Science Fairs', 'science-fairs', 9, true),
  ('Internships', 'internships', 10, true),
  ('Volunteering', 'volunteering', 11, true),
  ('Mentorship', 'mentorship', 12, true),
  ('Scholarships', 'scholarships', 13, true),
  ('Student Leadership', 'student-leadership', 14, true),
  ('Campus Ambassador Programs', 'campus-ambassador-programs', 15, true),
  ('Innovation Challenges', 'innovation-challenges', 16, true),
  ('Startup Competitions', 'startup-competitions', 17, true)
on conflict (slug) do update
set name = excluded.name, position = excluded.position, is_published = true;

create table if not exists public.opportunity_bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

create table if not exists public.opportunity_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references auth.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  team_id uuid references public.teams (id) on delete set null,
  participant_count integer not null default 1 check (participant_count between 1 and 100),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  document_links jsonb not null default '{}'::jsonb check (jsonb_typeof(document_links) = 'object'),
  status text not null default 'pending'
    check (status in ('pending', 'reviewing', 'accepted', 'rejected', 'withdrawn')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 5000),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz
);

create index if not exists opportunity_applications_opportunity_idx
  on public.opportunity_applications (opportunity_id, status, submitted_at desc);
create index if not exists opportunity_applications_applicant_idx
  on public.opportunity_applications (applicant_id, submitted_at desc);
create index if not exists opportunity_bookmarks_user_idx
  on public.opportunity_bookmarks (user_id, created_at desc);

create or replace function public.validate_opportunity_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.opportunities%rowtype;
  team_size integer := 1;
  occupied integer := 0;
begin
  if auth.uid() is null or new.applicant_id <> auth.uid() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Applications must be submitted by the signed-in applicant';
  end if;

  select * into target
  from public.opportunities
  where id = new.opportunity_id
  for update;

  if not found or not target.is_published or target.status <> 'published' then
    raise exception using errcode = '23514', message = 'This opportunity is not accepting applications';
  end if;
  if target.deadline is not null and target.deadline <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'The application deadline has passed';
  end if;
  if target.application_method <> 'internal' then
    raise exception using errcode = '23514', message = 'This opportunity uses an external application link';
  end if;

  if target.participation_mode = 'team' then
    if new.team_id is null or not public.is_team_manager(new.team_id) then
      raise exception using errcode = '42501', message = 'A team manager must submit the application';
    end if;
    select pg_catalog.count(*)::integer into team_size
    from public.team_members
    where team_id = new.team_id;
    if team_size < 1 then
      raise exception using errcode = '23514', message = 'The selected team has no members';
    end if;
  elsif new.team_id is not null then
    raise exception using errcode = '23514', message = 'Individual applications cannot include a team';
  end if;

  if not target.allow_duplicate_applications and exists (
    select 1
    from public.opportunity_applications a
    where a.opportunity_id = new.opportunity_id
      and (
        a.applicant_id = new.applicant_id
        or (target.participation_mode = 'team' and a.team_id = new.team_id)
      )
      and a.status not in ('rejected', 'withdrawn')
  ) then
    raise exception using errcode = '23505', message = 'You have already applied to this opportunity';
  end if;

  if target.max_participants is not null then
    select coalesce(pg_catalog.sum(a.participant_count), 0)::integer into occupied
    from public.opportunity_applications a
    where a.opportunity_id = new.opportunity_id
      and a.status not in ('rejected', 'withdrawn');
    if occupied + team_size > target.max_participants then
      raise exception using errcode = '23514', message = 'This opportunity has reached its participant limit';
    end if;
  end if;

  new.participant_count := team_size;
  new.status := 'pending';
  new.admin_notes := '';
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.submitted_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists validate_opportunity_application on public.opportunity_applications;
create trigger validate_opportunity_application
  before insert on public.opportunity_applications
  for each row execute function public.validate_opportunity_application();

create or replace function public.enforce_opportunity_application_capacity_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.opportunities%rowtype;
  occupied integer := 0;
begin
  if new.status = old.status
    or new.status not in ('pending', 'reviewing', 'accepted')
    or old.status in ('pending', 'reviewing', 'accepted') then
    return new;
  end if;

  select * into target
  from public.opportunities
  where id = new.opportunity_id
  for update;
  if not found or target.max_participants is null then
    return new;
  end if;

  select coalesce(pg_catalog.sum(a.participant_count), 0)::integer into occupied
  from public.opportunity_applications a
  where a.opportunity_id = new.opportunity_id
    and a.id <> new.id
    and a.status in ('pending', 'reviewing', 'accepted');

  if occupied + new.participant_count > target.max_participants then
    raise exception using errcode = '23514', message = 'This opportunity has reached its participant limit';
  end if;

  if not target.allow_duplicate_applications and exists (
    select 1
    from public.opportunity_applications a
    where a.opportunity_id = new.opportunity_id
      and a.id <> new.id
      and a.status in ('pending', 'reviewing', 'accepted')
      and (
        a.applicant_id = new.applicant_id
        or (target.participation_mode = 'team' and a.team_id = new.team_id)
      )
  ) then
    raise exception using errcode = '23505', message = 'An active application already exists for this applicant or team';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_opportunity_application_capacity_update on public.opportunity_applications;
create trigger enforce_opportunity_application_capacity_update
  before update of status on public.opportunity_applications
  for each row execute function public.enforce_opportunity_application_capacity_update();

alter table public.opportunity_bookmarks enable row level security;
alter table public.opportunity_applications enable row level security;

revoke all on public.opportunity_bookmarks, public.opportunity_applications from anon, authenticated;
grant select, insert, delete on public.opportunity_bookmarks to authenticated;
grant select, insert on public.opportunity_applications to authenticated;
grant update (status, admin_notes, reviewed_by, reviewed_at) on public.opportunity_applications to authenticated;

drop policy if exists "Applicants manage own opportunity bookmarks" on public.opportunity_bookmarks;
create policy "Applicants manage own opportunity bookmarks"
  on public.opportunity_bookmarks for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_active_account());

drop policy if exists "Applicants submit opportunity applications" on public.opportunity_applications;
create policy "Applicants submit opportunity applications"
  on public.opportunity_applications for insert to authenticated
  with check (
    applicant_id = auth.uid()
    and public.is_active_account()
    and status = 'pending'
    and admin_notes = ''
    and reviewed_by is null
    and reviewed_at is null
  );
drop policy if exists "Applicants and super admins read opportunity applications" on public.opportunity_applications;
create policy "Applicants and super admins read opportunity applications"
  on public.opportunity_applications for select to authenticated
  using (applicant_id = auth.uid() or (public.is_super_admin() and public.is_active_account()));
drop policy if exists "Super admins review opportunity applications" on public.opportunity_applications;
create policy "Super admins review opportunity applications"
  on public.opportunity_applications for update to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());

revoke all on function public.validate_opportunity_application() from public, anon, authenticated;
revoke all on function public.enforce_opportunity_application_capacity_update() from public, anon, authenticated;

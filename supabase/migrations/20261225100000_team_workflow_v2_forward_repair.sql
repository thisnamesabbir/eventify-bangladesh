begin;

alter table public.team_categories
  add column if not exists description text not null default '',
  add column if not exists icon_name text not null default 'Users';

insert into public.team_categories (name, slug, description, icon_name, position)
values
  ('Gaming', 'gaming', 'Teams for games, tournaments, and organized play.', 'Gamepad2', 10),
  ('Hackathon', 'hackathon', 'Teams preparing for hackathons and rapid-build challenges.', 'Code2', 20),
  ('Robotics', 'robotics', 'Teams building, programming, and competing with robots.', 'Bot', 30),
  ('ICT & Technology', 'ict-technology', 'Teams exploring information and communication technology.', 'Cpu', 40),
  ('Programming & Development', 'programming-development', 'Teams learning and building software products.', 'Code2', 50),
  ('Cybersecurity', 'cybersecurity', 'Teams studying defensive security in authorized environments.', 'ShieldCheck', 60),
  ('Esports', 'esports', 'Teams organizing and competing in esports.', 'Trophy', 70),
  ('Other', 'other', 'A team topic that does not fit another category.', 'Shapes', 80)
on conflict (slug) do update
set description = excluded.description,
    icon_name = excluded.icon_name;

alter table public.teams
  add column if not exists purpose text not null default '',
  add column if not exists custom_topic text not null default '',
  add column if not exists focus_areas text[] not null default '{}',
  add column if not exists focus_description text not null default '',
  add column if not exists website_url text not null default '',
  add column if not exists social_links jsonb not null default '{}'::jsonb,
  add column if not exists preferred_experience text not null default 'any',
  add column if not exists beginners_welcome boolean not null default true,
  add column if not exists is_recruiting boolean not null default true,
  add column if not exists joining_mode text not null default 'request',
  add column if not exists creation_request_id uuid;

create unique index if not exists teams_creation_request_idx
  on public.teams (leader_id, creation_request_id)
  where creation_request_id is not null;

create or replace function public.set_team_search_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_document := pg_catalog.to_tsvector(
    'simple',
    coalesce(new.name, '') || ' ' || coalesce(new.description, '') || ' '
      || pg_catalog.array_to_string(new.skills_required, ' ') || ' '
      || coalesce(new.purpose, '') || ' ' || coalesce(new.custom_topic, '') || ' '
      || pg_catalog.array_to_string(new.focus_areas, ' ') || ' '
      || coalesce(new.focus_description, '')
  );
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'teams_profile_fields_check'
      and conrelid = 'public.teams'::regclass
  ) then
    alter table public.teams add constraint teams_profile_fields_check check (
      char_length(purpose) <= 1500
      and char_length(custom_topic) <= 120
      and cardinality(focus_areas) <= 20
      and array_position(focus_areas, null) is null
      and char_length(focus_description) <= 1500
      and char_length(website_url) <= 2048
      and jsonb_typeof(social_links) = 'object'
      and octet_length(social_links::text) <= 4096
      and preferred_experience in ('beginner', 'intermediate', 'advanced', 'any')
      and joining_mode in ('open', 'request', 'invite_only')
    );
  end if;
end;
$$;

alter table public.team_join_requests
  add column if not exists application_reason text not null default '',
  add column if not exists applicant_skills text[] not null default '{}',
  add column if not exists experience_level text not null default 'any';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'team_join_requests_details_check'
      and conrelid = 'public.team_join_requests'::regclass
  ) then
    alter table public.team_join_requests add constraint team_join_requests_details_check check (
      char_length(application_reason) <= 1000
      and cardinality(applicant_skills) <= 30
      and array_position(applicant_skills, null) is null
      and experience_level in ('beginner', 'intermediate', 'advanced', 'any')
    );
  end if;
end;
$$;

create table if not exists public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  invited_user_id uuid not null references auth.users (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  expires_at timestamptz not null default (now() + interval '14 days'),
  check (invited_user_id <> invited_by)
);

create unique index if not exists team_invitations_one_pending_idx
  on public.team_invitations (team_id, invited_user_id) where status = 'pending';
create index if not exists team_invitations_received_idx
  on public.team_invitations (invited_user_id, created_at desc) where status = 'pending';
create index if not exists team_invitations_team_idx
  on public.team_invitations (team_id, created_at desc);

alter table public.team_invitations enable row level security;
revoke all on public.team_invitations from anon, authenticated;
grant select on public.team_invitations to authenticated;

drop policy if exists "Invited users and team managers view invitations" on public.team_invitations;
create policy "Invited users and team managers view invitations" on public.team_invitations
  for select to authenticated using (
    invited_user_id = auth.uid()
    or invited_by = auth.uid()
    or public.is_team_manager(team_id)
    or public.is_super_admin()
  );

grant update (title, body) on public.team_announcements to authenticated;

create or replace function public.update_team_profile(
  target_team_id uuid,
  team_description text,
  team_purpose text,
  team_custom_topic text,
  team_focus_areas text[],
  team_focus_description text,
  team_website_url text,
  team_social_links jsonb,
  team_preferred_experience text,
  team_beginners_welcome boolean,
  team_is_recruiting boolean,
  team_joining_mode text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_visibility text;
  target_category_slug text;
  clean_focus text[];
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select t.visibility, c.slug into target_visibility, target_category_slug
  from public.teams t
  join public.team_categories c on c.id = t.category_id
  where t.id = target_team_id
  for update of t;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_manager(target_team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can edit team settings.';
  end if;
  if team_preferred_experience not in ('beginner', 'intermediate', 'advanced', 'any')
    or team_joining_mode not in ('open', 'request', 'invite_only')
    or (target_visibility = 'private' and team_joining_mode <> 'invite_only')
    or char_length(pg_catalog.btrim(coalesce(team_purpose, ''))) not between 5 and 1500
    or char_length(coalesce(team_custom_topic, '')) > 120
    or char_length(coalesce(team_focus_description, '')) > 1500
    or char_length(coalesce(team_website_url, '')) > 2048
    or char_length(pg_catalog.btrim(coalesce(team_description, ''))) not between 10 and 3000
    or (target_category_slug = 'other' and char_length(pg_catalog.btrim(coalesce(team_custom_topic, ''))) < 2)
    or team_social_links is null
    or jsonb_typeof(team_social_links) <> 'object'
    or octet_length(team_social_links::text) > 4096 then
    raise exception using errcode = '23514', message = 'One or more team profile settings are invalid.';
  end if;
  if team_website_url <> '' and team_website_url !~ '^https?://' then
    raise exception using errcode = '23514', message = 'Team website URLs must use HTTP or HTTPS.';
  end if;
  if exists (
    select 1 from jsonb_each_text(team_social_links) link
    where link.key not in ('facebook', 'discord', 'other')
      or link.value !~ '^https?://'
      or char_length(link.value) > 2048
  ) then
    raise exception using errcode = '23514', message = 'Social links must be valid HTTP or HTTPS URLs.';
  end if;
  select coalesce(array_agg(distinct pg_catalog.left(pg_catalog.btrim(item), 80)), '{}')
  into clean_focus
  from pg_catalog.unnest(coalesce(team_focus_areas, '{}')) as input(item)
  where pg_catalog.btrim(item) <> '';
  if cardinality(clean_focus) > 20 then
    raise exception using errcode = '23514', message = 'Add no more than 20 team focus areas.';
  end if;

  update public.teams
  set description = pg_catalog.btrim(team_description),
      purpose = pg_catalog.btrim(coalesce(team_purpose, '')),
      custom_topic = pg_catalog.btrim(coalesce(team_custom_topic, '')),
      focus_areas = clean_focus,
      focus_description = pg_catalog.btrim(coalesce(team_focus_description, '')),
      website_url = pg_catalog.btrim(coalesce(team_website_url, '')),
      social_links = team_social_links,
      preferred_experience = team_preferred_experience,
      beginners_welcome = team_beginners_welcome,
      is_recruiting = team_is_recruiting,
      joining_mode = team_joining_mode
  where id = target_team_id;
end;
$$;

create or replace function public.create_team_idempotent(
  request_key uuid,
  team_name text,
  team_username text,
  team_category_id uuid,
  team_description text,
  required_skills text[],
  team_rules text,
  team_visibility text,
  member_limit integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_team_id uuid;
begin
  if auth.uid() is null or request_key is null or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active account and creation request key are required.';
  end if;
  if char_length(pg_catalog.btrim(coalesce(team_description, ''))) not between 10 and 3000 then
    raise exception using errcode = '23514', message = 'Team description must contain 10 to 3000 characters.';
  end if;
  select id into existing_team_id from public.teams
  where leader_id = auth.uid() and creation_request_id = request_key;
  if existing_team_id is not null then
    return existing_team_id;
  end if;
  begin
    existing_team_id := public.create_team(
      team_name, team_username, team_category_id, team_description,
      required_skills, team_rules, team_visibility, member_limit
    );
    update public.teams set creation_request_id = request_key where id = existing_team_id;
    return existing_team_id;
  exception when unique_violation then
    select id into existing_team_id from public.teams
    where leader_id = auth.uid() and creation_request_id = request_key;
    if existing_team_id is not null then
      return existing_team_id;
    end if;
    raise;
  end;
end;
$$;

create or replace function public.discover_public_teams_by_members(
  category_filter uuid default null,
  search_query text default '',
  skill_filters text[] default '{}',
  only_recruiting boolean default false,
  page_offset integer default 0,
  page_size integer default 25
)
returns table(team_id uuid, member_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, count(tm.user_id)::bigint
  from public.teams t
  left join public.team_members tm on tm.team_id = t.id
  where auth.uid() is not null
    and public.is_active_account()
    and t.visibility = 'public'
    and t.status = 'active'
    and (category_filter is null or t.category_id = category_filter)
    and (
      pg_catalog.btrim(coalesce(search_query, '')) = ''
      or t.search_document @@ pg_catalog.websearch_to_tsquery('simple', pg_catalog.left(search_query, 200))
    )
    and (
      coalesce(cardinality(skill_filters), 0) = 0
      or t.skills_required && skill_filters
    )
    and (not only_recruiting or t.is_recruiting)
  group by t.id, t.created_at
  order by count(tm.user_id) desc, t.created_at desc, t.id
  offset greatest(coalesce(page_offset, 0), 0)
  limit least(greatest(coalesce(page_size, 25), 1), 101);
$$;

create or replace function public.request_to_join_team_details(
  target_team_id uuid,
  request_reason text,
  applicant_skills text[],
  experience_level text,
  request_message text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_team public.teams%rowtype;
  request_id uuid;
  clean_skills text[];
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into target_team from public.teams where id = target_team_id for update;
  if not found or target_team.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if target_team.visibility <> 'public' or target_team.joining_mode = 'invite_only' then
    raise exception using errcode = '42501', message = 'This team accepts members by invitation only.';
  end if;
  if not target_team.is_recruiting then
    raise exception using errcode = '42501', message = 'This team is not currently recruiting.';
  end if;
  if public.is_team_member(target_team_id) then
    raise exception using errcode = '23505', message = 'You are already a team member.';
  end if;
  if target_team.joining_mode = 'open' then
    raise exception using errcode = '23514', message = 'This team allows direct joining; use the join action instead.';
  end if;
  if (select count(*) from public.team_members where team_id = target_team_id) >= target_team.max_members then
    raise exception using errcode = '23514', message = 'This team has reached its member limit.';
  end if;
  if char_length(pg_catalog.btrim(coalesce(request_reason, ''))) not between 5 and 1000
    or char_length(coalesce(request_message, '')) > 1000
    or experience_level not in ('beginner', 'intermediate', 'advanced', 'any') then
    raise exception using errcode = '23514', message = 'The join application contains invalid details.';
  end if;
  select coalesce(array_agg(distinct pg_catalog.left(pg_catalog.btrim(skill), 60)), '{}')
  into clean_skills
  from pg_catalog.unnest(coalesce(applicant_skills, '{}')) as input(skill)
  where pg_catalog.btrim(skill) <> '';
  if cardinality(clean_skills) > 30 then
    raise exception using errcode = '23514', message = 'Add no more than 30 skills.';
  end if;
  insert into public.team_join_requests (
    team_id, user_id, message, application_reason, applicant_skills, experience_level
  )
  values (
    target_team_id, auth.uid(), pg_catalog.btrim(coalesce(request_message, '')),
    pg_catalog.btrim(coalesce(request_reason, '')), clean_skills, experience_level
  )
  returning id into request_id;
  return request_id;
end;
$$;

create or replace function public.request_to_join_team(target_team_id uuid, request_message text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.request_to_join_team_details(
    target_team_id,
    case
      when pg_catalog.char_length(pg_catalog.btrim(coalesce(request_message, ''))) >= 5
        then pg_catalog.btrim(request_message)
      else 'I would like to join this team.'
    end,
    '{}',
    'any',
    request_message
  );
end;
$$;

create or replace function public.respond_to_team_join_request(target_request_id uuid, accept_request boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.team_join_requests%rowtype;
  target_team public.teams%rowtype;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into request_row from public.team_join_requests
  where id = target_request_id and status = 'pending';
  if not found then
    raise exception using errcode = 'P0002', message = 'This pending join request is unavailable.';
  end if;
  select * into target_team from public.teams where id = request_row.team_id for update;
  if not found or target_team.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_manager(request_row.team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can respond to join requests.';
  end if;
  select * into request_row from public.team_join_requests
  where id = target_request_id and status = 'pending' for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This pending join request has already been handled.';
  end if;
  if request_row.user_id = auth.uid() then
    raise exception using errcode = '42501', message = 'You cannot approve or reject your own join request.';
  end if;
  if accept_request then
    if not target_team.is_recruiting or target_team.joining_mode = 'invite_only' then
      raise exception using errcode = '42501', message = 'This team is no longer accepting join requests.';
    end if;
    if (select count(*) from public.team_members where team_id = request_row.team_id) >= target_team.max_members then
      raise exception using errcode = '23514', message = 'This team has reached its member limit.';
    end if;
    insert into public.team_members (team_id, user_id, role)
    values (request_row.team_id, request_row.user_id, 'member')
    on conflict (team_id, user_id) do nothing;
    if not found then
      raise exception using errcode = '23505', message = 'This user is already a team member.';
    end if;
    insert into public.team_activity (team_id, actor_id, activity_type, details)
    values (request_row.team_id, auth.uid(), 'member_joined', jsonb_build_object('user_id', request_row.user_id));
    update public.team_join_requests set status = 'accepted', responded_at = pg_catalog.now()
    where id = target_request_id;
  else
    update public.team_join_requests set status = 'rejected', responded_at = pg_catalog.now()
    where id = target_request_id;
  end if;
end;
$$;

create or replace function public.join_open_team(target_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_team public.teams%rowtype;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into target_team from public.teams where id = target_team_id for update;
  if not found or target_team.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if target_team.visibility <> 'public' or target_team.joining_mode <> 'open'
    or not target_team.is_recruiting then
    raise exception using errcode = '42501', message = 'This team is not open for direct joining.';
  end if;
  if public.is_team_member(target_team_id) then
    raise exception using errcode = '23505', message = 'You are already a team member.';
  end if;
  if (select count(*) from public.team_members where team_id = target_team_id) >= target_team.max_members then
    raise exception using errcode = '23514', message = 'This team has reached its member limit.';
  end if;
  insert into public.team_members (team_id, user_id, role)
  values (target_team_id, auth.uid(), 'member');
  update public.team_join_requests
  set status = 'cancelled', responded_at = pg_catalog.now()
  where team_id = target_team_id and user_id = auth.uid() and status = 'pending';
  insert into public.team_activity (team_id, actor_id, activity_type, details)
  values (target_team_id, auth.uid(), 'member_joined', jsonb_build_object('user_id', auth.uid()));
end;
$$;

create or replace function public.create_team_invitation(target_team_id uuid, target_username text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_team public.teams%rowtype;
  target_invitee_id uuid;
  invitation_id uuid;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into target_team from public.teams where id = target_team_id for update;
  if not found or target_team.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_manager(target_team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can invite members.';
  end if;
  if not target_team.is_recruiting then
    raise exception using errcode = '42501', message = 'This team is not currently recruiting.';
  end if;
  select p.id into target_invitee_id from public.profiles p
  where p.username = pg_catalog.lower(pg_catalog.btrim(target_username));
  if target_invitee_id is null or target_invitee_id = auth.uid() then
    raise exception using errcode = 'P0002', message = 'No eligible user was found with that username.';
  end if;
  if exists (select 1 from public.team_members where team_id = target_team_id and user_id = target_invitee_id) then
    raise exception using errcode = '23505', message = 'This user is already a team member.';
  end if;
  if exists (
    select 1 from public.team_join_requests
    where team_id = target_team_id and user_id = target_invitee_id and status = 'pending'
  ) then
    raise exception using errcode = '23505', message = 'This user already has a pending join request.';
  end if;
  update public.team_invitations
  set status = 'expired', responded_at = pg_catalog.now()
  where team_id = target_team_id
    and invited_user_id = target_invitee_id
    and status = 'pending'
    and expires_at <= pg_catalog.now();
  if (select count(*) from public.team_members where team_id = target_team_id) >= target_team.max_members then
    raise exception using errcode = '23514', message = 'This team has reached its member limit.';
  end if;
  insert into public.team_invitations (team_id, invited_user_id, invited_by)
  values (target_team_id, target_invitee_id, auth.uid())
  returning id into invitation_id;
  return invitation_id;
end;
$$;

create or replace function public.respond_to_team_invitation(target_invitation_id uuid, accept_invitation boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation public.team_invitations%rowtype;
  target_team public.teams%rowtype;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  select * into invitation from public.team_invitations
  where id = target_invitation_id and invited_user_id = auth.uid() and status = 'pending';
  if not found then
    raise exception using errcode = 'P0002', message = 'This invitation is unavailable.';
  end if;
  select * into target_team from public.teams where id = invitation.team_id for update;
  if not found or target_team.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  select * into invitation from public.team_invitations
  where id = target_invitation_id and invited_user_id = auth.uid() and status = 'pending'
  for update;
  if not found or invitation.expires_at <= pg_catalog.now() then
    raise exception using errcode = 'P0002', message = 'This invitation has expired or was already handled.';
  end if;
  if accept_invitation then
    if (select count(*) from public.team_members where team_id = invitation.team_id) >= target_team.max_members then
      raise exception using errcode = '23514', message = 'This team has reached its member limit.';
    end if;
    insert into public.team_members (team_id, user_id, role)
    values (invitation.team_id, auth.uid(), 'member');
    insert into public.team_activity (team_id, actor_id, activity_type, details)
    values (invitation.team_id, auth.uid(), 'member_joined', jsonb_build_object('user_id', auth.uid()));
    update public.team_invitations set status = 'accepted', responded_at = pg_catalog.now()
    where id = target_invitation_id;
    perform public.create_notification(
      invitation.invited_by, 'team_join_accepted', 'Team invitation accepted',
      'Your invitation was accepted.', '/teams/' || target_team.username,
      target_invitation_id, auth.uid()
    );
  else
    update public.team_invitations set status = 'rejected', responded_at = pg_catalog.now()
    where id = target_invitation_id;
  end if;
end;
$$;

create or replace function public.cancel_team_invitation(target_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active authenticated account is required.';
  end if;
  update public.team_invitations i
  set status = 'cancelled', responded_at = pg_catalog.now()
  where i.id = target_invitation_id
    and i.status = 'pending'
    and (
      i.invited_user_id = auth.uid()
      or i.invited_by = auth.uid()
      or public.is_team_manager(i.team_id)
    );
  if not found then
    raise exception using errcode = '42501', message = 'This pending invitation cannot be cancelled.';
  end if;
end;
$$;

create or replace function public.notify_team_invitation_v2()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  team_row record;
begin
  if new.status = 'pending' then
    select t.name, t.username into team_row from public.teams t where t.id = new.team_id;
    perform public.create_notification(
      new.invited_user_id, 'team_invitation', 'Team invitation',
      'You have been invited to join ' || team_row.name || '.',
      '/teams/' || team_row.username, new.id, new.invited_by
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notify_team_invitation_v2 on public.team_invitations;
create trigger notify_team_invitation_v2
  after insert on public.team_invitations
  for each row execute function public.notify_team_invitation_v2();

create or replace function public.invite_team_member(target_team_id uuid, target_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_team_invitation(target_team_id, target_username);
end;
$$;

revoke all on function public.update_team_profile(uuid, text, text, text, text[], text, text, jsonb, text, boolean, boolean, text) from public, anon;
revoke all on function public.create_team_idempotent(uuid, text, text, uuid, text, text[], text, text, integer) from public, anon;
revoke all on function public.discover_public_teams_by_members(uuid, text, text[], boolean, integer, integer) from public, anon;
revoke all on function public.request_to_join_team_details(uuid, text, text[], text, text) from public, anon;
revoke all on function public.request_to_join_team(uuid, text) from public, anon;
revoke all on function public.respond_to_team_join_request(uuid, boolean) from public, anon;
revoke all on function public.join_open_team(uuid) from public, anon;
revoke all on function public.create_team_invitation(uuid, text) from public, anon;
revoke all on function public.respond_to_team_invitation(uuid, boolean) from public, anon;
revoke all on function public.cancel_team_invitation(uuid) from public, anon;
revoke all on function public.notify_team_invitation_v2() from public, anon, authenticated;
revoke all on function public.invite_team_member(uuid, text) from public, anon;

grant execute on function public.update_team_profile(uuid, text, text, text, text[], text, text, jsonb, text, boolean, boolean, text) to authenticated;
grant execute on function public.create_team_idempotent(uuid, text, text, uuid, text, text[], text, text, integer) to authenticated;
grant execute on function public.discover_public_teams_by_members(uuid, text, text[], boolean, integer, integer) to authenticated;
grant execute on function public.request_to_join_team_details(uuid, text, text[], text, text) to authenticated;
grant execute on function public.request_to_join_team(uuid, text) to authenticated;
grant execute on function public.respond_to_team_join_request(uuid, boolean) to authenticated;
grant execute on function public.join_open_team(uuid) to authenticated;
grant execute on function public.create_team_invitation(uuid, text) to authenticated;
grant execute on function public.respond_to_team_invitation(uuid, boolean) to authenticated;
grant execute on function public.cancel_team_invitation(uuid) to authenticated;
grant execute on function public.invite_team_member(uuid, text) to authenticated;

notify pgrst, 'reload schema';

commit;

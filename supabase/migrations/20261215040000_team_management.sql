create table if not exists public.team_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_published boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.team_categories
  add column if not exists is_published boolean not null default true,
  add column if not exists position integer not null default 0;

insert into public.team_categories (name, slug)
values
  ('Technology', 'technology'),
  ('Business', 'business'),
  ('Arts & Design', 'arts-design'),
  ('Academic', 'academic'),
  ('Robotics', 'robotics'),
  ('Gaming', 'gaming'),
  ('Community', 'community'),
  ('Sports', 'sports'),
  ('Other', 'other')
on conflict (slug) do nothing;

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9_-]{2,29}$'),
  logo_path text check (logo_path is null or char_length(logo_path) <= 500),
  banner_path text check (banner_path is null or char_length(banner_path) <= 500),
  description text not null default '' check (char_length(description) <= 3000),
  category_id uuid not null references public.team_categories (id) on delete restrict,
  skills_required text[] not null default '{}' check (
    cardinality(skills_required) <= 30
    and array_position(skills_required, null) is null
  ),
  rules text not null default '' check (char_length(rules) <= 6000),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  max_members integer not null default 10 check (max_members between 2 and 100),
  leader_id uuid not null references auth.users (id) on delete restrict,
  search_document tsvector not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_attribute
    where attrelid = 'public.teams'::regclass
      and attname = 'search_document'
      and attgenerated = 's'
      and not attisdropped
  ) then
    alter table public.teams alter column search_document drop expression;
  end if;
end;
$$;

alter table public.teams
  add column if not exists search_document tsvector;

create or replace function public.set_team_search_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_document := pg_catalog.to_tsvector(
    'simple',
    coalesce(new.name, '') || ' ' || coalesce(new.description, '') || ' '
      || pg_catalog.array_to_string(new.skills_required, ' ')
  );
  return new;
end;
$$;

drop trigger if exists set_team_search_document on public.teams;
create trigger set_team_search_document
  before insert or update on public.teams
  for each row execute function public.set_team_search_document();

create index if not exists teams_discovery_idx
  on public.teams (visibility, category_id, created_at desc);
create index if not exists teams_search_idx on public.teams using gin (search_document);
create index if not exists teams_skills_idx on public.teams using gin (skills_required);
create index if not exists teams_leader_idx on public.teams (leader_id, created_at desc);

create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('leader', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create unique index if not exists team_members_single_leader_idx
  on public.team_members (team_id) where role = 'leader';
create index if not exists team_members_user_idx on public.team_members (user_id, joined_at desc);

create table if not exists public.team_join_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  message text not null default '' check (char_length(message) <= 1000),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create unique index if not exists team_join_requests_one_pending_idx
  on public.team_join_requests (team_id, user_id) where status = 'pending';
create index if not exists team_join_requests_team_idx
  on public.team_join_requests (team_id, created_at desc) where status = 'pending';
create index if not exists team_join_requests_user_idx
  on public.team_join_requests (user_id, created_at desc);

create table if not exists public.team_messages (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists team_messages_team_idx
  on public.team_messages (team_id, created_at desc, id desc);

create table if not exists public.team_announcements (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 5 and 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists team_announcements_team_idx
  on public.team_announcements (team_id, created_at desc);

create table if not exists public.team_activity (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  activity_type text not null check (activity_type in (
    'team_created', 'member_joined', 'member_left', 'member_removed',
    'role_changed', 'announcement_posted', 'event_linked', 'message_posted'
  )),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists team_activity_team_idx on public.team_activity (team_id, created_at desc);

create table if not exists public.team_event_links (
  team_id uuid not null references public.teams (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  linked_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (team_id, event_id)
);

create or replace function public.is_team_member(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = target_team_id and tm.user_id = auth.uid()
  );
$$;

create or replace function public.is_team_manager(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = target_team_id
      and tm.user_id = auth.uid()
      and tm.role in ('leader', 'admin')
  );
$$;

create or replace function public.is_team_leader(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = target_team_id and tm.user_id = auth.uid() and tm.role = 'leader'
  );
$$;

create or replace function public.can_view_team_assets(asset_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when pg_catalog.split_part(asset_path, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then exists (
      select 1 from public.teams t
      where t.id = pg_catalog.split_part(asset_path, '/', 1)::uuid
        and (t.visibility = 'public' or public.is_team_member(t.id))
    )
    else false
  end;
$$;

create or replace function public.set_team_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists set_team_updated_at on public.teams;
create trigger set_team_updated_at
  before update on public.teams
  for each row execute function public.set_team_updated_at();

do $$
begin
  lock table public.teams in access exclusive mode;
  execute 'drop trigger if exists set_team_updated_at on public.teams';

  update public.teams t
  set search_document = pg_catalog.to_tsvector(
    'simple',
    coalesce(t.name, '') || ' ' || coalesce(t.description, '') || ' '
      || pg_catalog.array_to_string(t.skills_required, ' ')
  )
  where t.search_document is distinct from pg_catalog.to_tsvector(
    'simple',
    coalesce(t.name, '') || ' ' || coalesce(t.description, '') || ' '
      || pg_catalog.array_to_string(t.skills_required, ' ')
  );

  alter table public.teams alter column search_document set not null;

  execute 'create trigger set_team_updated_at
    before update on public.teams
    for each row execute function public.set_team_updated_at()';
end;
$$;

create or replace function public.create_team_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.team_members (team_id, user_id, role)
  values (new.id, new.leader_id, 'leader');
  insert into public.team_activity (team_id, actor_id, activity_type)
  values (new.id, new.leader_id, 'team_created');
  return new;
end;
$$;

drop trigger if exists create_team_defaults on public.teams;
create trigger create_team_defaults
  after insert on public.teams
  for each row execute function public.create_team_defaults();

create or replace function public.create_team(
  team_name text,
  team_username text,
  team_category_id uuid,
  team_description text default '',
  required_skills text[] default '{}',
  team_rules text default '',
  team_visibility text default 'public',
  member_limit integer default 10
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_team_id uuid;
  clean_username text := pg_catalog.lower(pg_catalog.btrim(team_username));
  clean_skills text[];
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;
  if char_length(pg_catalog.btrim(coalesce(team_name, ''))) not between 2 and 80 then
    raise exception using errcode = '23514', message = 'Team name must contain 2 to 80 characters.';
  end if;
  if clean_username !~ '^[a-z0-9][a-z0-9_-]{2,29}$' then
    raise exception using errcode = '23514', message = 'Team username must be 3 to 30 lowercase letters, numbers, underscores, or hyphens.';
  end if;
  if team_visibility not in ('public', 'private') then
    raise exception using errcode = '23514', message = 'Choose public or private visibility.';
  end if;
  if member_limit not between 2 and 100 then
    raise exception using errcode = '23514', message = 'Maximum members must be between 2 and 100.';
  end if;
  if not exists (select 1 from public.team_categories c where c.id = team_category_id) then
    raise exception using errcode = '23503', message = 'Choose an available team category.';
  end if;

  select coalesce(array_agg(distinct pg_catalog.left(pg_catalog.btrim(skill), 60)), '{}')
  into clean_skills
  from pg_catalog.unnest(coalesce(required_skills, '{}')) as input(skill)
  where pg_catalog.btrim(skill) <> '';
  if coalesce(cardinality(clean_skills), 0) > 30 then
    raise exception using errcode = '23514', message = 'Add no more than 30 required skills.';
  end if;

  insert into public.teams (
    name, username, description, category_id, skills_required, rules,
    visibility, max_members, leader_id
  )
  values (
    pg_catalog.btrim(team_name), clean_username,
    pg_catalog.left(coalesce(pg_catalog.btrim(team_description), ''), 3000),
    team_category_id, clean_skills,
    pg_catalog.left(coalesce(pg_catalog.btrim(team_rules), ''), 6000),
    team_visibility, member_limit, auth.uid()
  )
  returning id into new_team_id;
  return new_team_id;
end;
$$;

create or replace function public.update_team(
  target_team_id uuid,
  team_name text,
  team_username text,
  team_category_id uuid,
  team_description text,
  required_skills text[],
  team_rules text,
  team_visibility text,
  member_limit integer,
  team_logo_path text default null,
  team_banner_path text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_team public.teams%rowtype;
  clean_username text := pg_catalog.lower(pg_catalog.btrim(team_username));
  clean_skills text[];
  member_count integer;
begin
  select * into current_team from public.teams where id = target_team_id for update;
  if not found or not public.is_team_manager(target_team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can edit team settings.';
  end if;
  if char_length(pg_catalog.btrim(coalesce(team_name, ''))) not between 2 and 80
    or clean_username !~ '^[a-z0-9][a-z0-9_-]{2,29}$'
    or team_visibility not in ('public', 'private')
    or member_limit not between 2 and 100
    or char_length(coalesce(team_description, '')) > 3000
    or char_length(coalesce(team_rules, '')) > 6000 then
    raise exception using errcode = '23514', message = 'One or more team settings are invalid.';
  end if;
  if not exists (select 1 from public.team_categories c where c.id = team_category_id) then
    raise exception using errcode = '23503', message = 'Choose an available team category.';
  end if;
  select count(*) into member_count from public.team_members where team_id = target_team_id;
  if member_limit < member_count then
    raise exception using errcode = '23514', message = 'Maximum members cannot be lower than the current team size.';
  end if;
  if team_logo_path is not null and (
    pg_catalog.split_part(team_logo_path, '/', 1) <> target_team_id::text
    or not exists (select 1 from storage.objects o where o.bucket_id = 'team-media' and o.name = team_logo_path)
  ) then
    raise exception using errcode = '23514', message = 'Team logo must be uploaded by a team manager.';
  end if;
  if team_banner_path is not null and (
    pg_catalog.split_part(team_banner_path, '/', 1) <> target_team_id::text
    or not exists (select 1 from storage.objects o where o.bucket_id = 'team-media' and o.name = team_banner_path)
  ) then
    raise exception using errcode = '23514', message = 'Team banner must be uploaded by a team manager.';
  end if;
  select coalesce(array_agg(distinct pg_catalog.left(pg_catalog.btrim(skill), 60)), '{}')
  into clean_skills
  from pg_catalog.unnest(coalesce(required_skills, '{}')) as input(skill)
  where pg_catalog.btrim(skill) <> '';

  update public.teams
  set name = pg_catalog.btrim(team_name),
      username = clean_username,
      category_id = team_category_id,
      description = pg_catalog.btrim(team_description),
      skills_required = clean_skills,
      rules = pg_catalog.btrim(team_rules),
      visibility = team_visibility,
      max_members = member_limit,
      logo_path = team_logo_path,
      banner_path = team_banner_path
  where id = target_team_id;

  delete from storage.objects
  where bucket_id = 'team-media'
    and (
      (
        current_team.logo_path is not null
        and current_team.logo_path is distinct from team_logo_path
        and current_team.logo_path is distinct from team_banner_path
        and name = current_team.logo_path
      )
      or (
        current_team.banner_path is not null
        and current_team.banner_path is distinct from team_logo_path
        and current_team.banner_path is distinct from team_banner_path
        and name = current_team.banner_path
      )
    );
end;
$$;

create or replace function public.delete_team(target_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_leader(target_team_id) then
    raise exception using errcode = '42501', message = 'Only the team leader can delete this team.';
  end if;
  delete from storage.objects
  where bucket_id = 'team-media'
    and pg_catalog.split_part(name, '/', 1) = target_team_id::text;
  delete from public.teams where id = target_team_id;
end;
$$;

create or replace function public.request_to_join_team(target_team_id uuid, request_message text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_request_id uuid;
  target_team public.teams%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;
  select * into target_team from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if target_team.visibility <> 'public' then
    raise exception using errcode = '42501', message = 'Private teams accept members by invitation only.';
  end if;
  if public.is_team_member(target_team_id) then
    raise exception using errcode = '23505', message = 'You are already a team member.';
  end if;
  if (select count(*) from public.team_members where team_id = target_team_id) >= target_team.max_members then
    raise exception using errcode = '23514', message = 'This team has reached its member limit.';
  end if;
  insert into public.team_join_requests (team_id, user_id, message)
  values (target_team_id, auth.uid(), pg_catalog.left(coalesce(pg_catalog.btrim(request_message), ''), 1000))
  returning id into new_request_id;
  return new_request_id;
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
  select * into request_row from public.team_join_requests
  where id = target_request_id and status = 'pending';
  if not found then
    raise exception using errcode = 'P0002', message = 'This pending join request is unavailable.';
  end if;
  select * into target_team from public.teams where id = request_row.team_id for update;
  if not public.is_team_manager(request_row.team_id) then
    raise exception using errcode = '42501', message = 'This pending join request is unavailable.';
  end if;
  select * into request_row from public.team_join_requests
  where id = target_request_id and status = 'pending' for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This pending join request has already been handled.';
  end if;
  if accept_request then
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

create or replace function public.invite_team_member(target_team_id uuid, target_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
  target_team public.teams%rowtype;
begin
  select * into target_team from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_manager(target_team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can invite members.';
  end if;
  select id into target_user_id from public.profiles
  where username = pg_catalog.lower(pg_catalog.btrim(target_username));
  if target_user_id is null then
    raise exception using errcode = 'P0002', message = 'No user was found with that username.';
  end if;
  if exists (select 1 from public.team_members where team_id = target_team_id and user_id = target_user_id) then
    raise exception using errcode = '23505', message = 'This user is already a team member.';
  end if;
  if (select count(*) from public.team_members where team_id = target_team_id) >= target_team.max_members then
    raise exception using errcode = '23514', message = 'This team has reached its member limit.';
  end if;
  insert into public.team_members (team_id, user_id, role) values (target_team_id, target_user_id, 'member');
  insert into public.team_activity (team_id, actor_id, activity_type, details)
  values (target_team_id, auth.uid(), 'member_joined', jsonb_build_object('user_id', target_user_id, 'invited', true));
end;
$$;

create or replace function public.remove_team_member(target_team_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_role text;
begin
  perform 1 from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if target_user_id = auth.uid() then
    raise exception using errcode = '23514', message = 'Use the leave team action to remove yourself.';
  end if;
  if not public.is_team_manager(target_team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can remove members.';
  end if;
  select role into target_role from public.team_members
  where team_id = target_team_id and user_id = target_user_id;
  if target_role is null then
    raise exception using errcode = 'P0002', message = 'This user is not a team member.';
  end if;
  if target_role = 'leader' or (target_role = 'admin' and not public.is_team_leader(target_team_id)) then
    raise exception using errcode = '42501', message = 'You do not have permission to remove this team administrator.';
  end if;
  delete from public.team_members where team_id = target_team_id and user_id = target_user_id;
  insert into public.team_activity (team_id, actor_id, activity_type, details)
  values (target_team_id, auth.uid(), 'member_removed', jsonb_build_object('user_id', target_user_id));
end;
$$;

create or replace function public.leave_team(target_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_role text;
begin
  perform 1 from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  select role into target_role from public.team_members
  where team_id = target_team_id and user_id = auth.uid();
  if target_role is null then
    raise exception using errcode = 'P0002', message = 'You are not a member of this team.';
  end if;
  if target_role = 'leader' then
    raise exception using errcode = '23514', message = 'Transfer team leadership before leaving.';
  end if;
  delete from public.team_members where team_id = target_team_id and user_id = auth.uid();
  insert into public.team_activity (team_id, actor_id, activity_type)
  values (target_team_id, auth.uid(), 'member_left');
end;
$$;

create or replace function public.set_team_member_role(target_team_id uuid, target_user_id uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_role text;
begin
  perform 1 from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_leader(target_team_id) then
    raise exception using errcode = '42501', message = 'Only the team leader can manage administrator roles.';
  end if;
  if new_role not in ('admin', 'member') then
    raise exception using errcode = '23514', message = 'Choose admin or member.';
  end if;
  select role into current_role from public.team_members
  where team_id = target_team_id and user_id = target_user_id for update;
  if current_role is null or current_role = 'leader' or target_user_id = auth.uid() then
    raise exception using errcode = 'P0002', message = 'This member role cannot be changed.';
  end if;
  update public.team_members set role = new_role
  where team_id = target_team_id and user_id = target_user_id;
  insert into public.team_activity (team_id, actor_id, activity_type, details)
  values (target_team_id, auth.uid(), 'role_changed', jsonb_build_object('user_id', target_user_id, 'role', new_role));
end;
$$;

create or replace function public.transfer_team_leadership(target_team_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_leader(target_team_id) or target_user_id = auth.uid() then
    raise exception using errcode = '42501', message = 'Only the current leader can transfer team leadership.';
  end if;
  if not exists (select 1 from public.team_members where team_id = target_team_id and user_id = target_user_id) then
    raise exception using errcode = 'P0002', message = 'The new leader must already be a team member.';
  end if;
  update public.team_members set role = 'admin'
  where team_id = target_team_id and user_id = auth.uid();
  update public.team_members set role = 'leader'
  where team_id = target_team_id and user_id = target_user_id;
  update public.teams set leader_id = target_user_id where id = target_team_id;
  insert into public.team_activity (team_id, actor_id, activity_type, details)
  values (target_team_id, auth.uid(), 'role_changed', jsonb_build_object('user_id', target_user_id, 'role', 'leader'));
end;
$$;

create or replace function public.create_team_announcement(target_team_id uuid, announcement_title text, announcement_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  announcement_id uuid;
begin
  perform 1 from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_manager(target_team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can post announcements.';
  end if;
  insert into public.team_announcements (team_id, author_id, title, body)
  values (target_team_id, auth.uid(), pg_catalog.btrim(announcement_title), pg_catalog.btrim(announcement_body))
  returning id into announcement_id;
  insert into public.team_activity (team_id, actor_id, activity_type, details)
  values (target_team_id, auth.uid(), 'announcement_posted', jsonb_build_object('announcement_id', announcement_id));
  return announcement_id;
end;
$$;

create or replace function public.link_team_event(target_team_id uuid, target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.teams where id = target_team_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'This team is unavailable.';
  end if;
  if not public.is_team_manager(target_team_id) then
    raise exception using errcode = '42501', message = 'Only team leaders and admins can connect events.';
  end if;
  if not exists (
    select 1 from public.events
    where id = target_event_id and status in ('Published', 'Ongoing', 'Completed')
  ) then
    raise exception using errcode = 'P0002', message = 'Choose a published event.';
  end if;
  insert into public.team_event_links (team_id, event_id, linked_by)
  values (target_team_id, target_event_id, auth.uid())
  on conflict do nothing;
  insert into public.team_activity (team_id, actor_id, activity_type, details)
  values (target_team_id, auth.uid(), 'event_linked', jsonb_build_object('event_id', target_event_id));
end;
$$;

create or replace function public.record_team_message_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.team_activity (team_id, actor_id, activity_type)
  values (new.team_id, new.author_id, 'message_posted');
  return new;
end;
$$;

drop trigger if exists record_team_message_activity on public.team_messages;
create trigger record_team_message_activity
  after insert on public.team_messages
  for each row execute function public.record_team_message_activity();

alter table public.team_categories enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_join_requests enable row level security;
alter table public.team_messages enable row level security;
alter table public.team_announcements enable row level security;
alter table public.team_activity enable row level security;
alter table public.team_event_links enable row level security;

revoke all on public.team_categories, public.teams, public.team_members, public.team_join_requests,
  public.team_messages, public.team_announcements, public.team_activity, public.team_event_links
  from anon, authenticated;
grant select on public.team_categories, public.teams, public.team_members, public.team_join_requests,
  public.team_messages, public.team_announcements, public.team_activity, public.team_event_links
  to authenticated;
grant insert (team_id, author_id, body) on public.team_messages to authenticated;
grant update (body) on public.team_messages to authenticated;
grant delete on public.team_messages, public.team_announcements to authenticated;
grant insert (team_id, author_id, title, body) on public.team_announcements to authenticated;

drop policy if exists "Authenticated users can view team categories" on public.team_categories;
create policy "Authenticated users can view team categories" on public.team_categories
  for select to authenticated using (auth.uid() is not null);
drop policy if exists "Users can view public teams and their private teams" on public.teams;
create policy "Users can view public teams and their private teams" on public.teams
  for select to authenticated using (visibility = 'public' or public.is_team_member(id));
drop policy if exists "Team members can view their team roster" on public.team_members;
create policy "Team members can view their team roster" on public.team_members
  for select to authenticated using (
    public.is_team_member(team_id)
    or exists (select 1 from public.teams t where t.id = team_id and t.visibility = 'public')
  );
drop policy if exists "Users see their requests and managers see team requests" on public.team_join_requests;
create policy "Users see their requests and managers see team requests" on public.team_join_requests
  for select to authenticated using (user_id = auth.uid() or public.is_team_manager(team_id));
drop policy if exists "Team members read team chat" on public.team_messages;
create policy "Team members read team chat" on public.team_messages
  for select to authenticated using (public.is_team_member(team_id));
drop policy if exists "Members send team chat" on public.team_messages;
create policy "Members send team chat" on public.team_messages
  for insert to authenticated with check (
    author_id = auth.uid() and public.is_team_member(team_id)
  );
drop policy if exists "Authors edit their own team messages" on public.team_messages;
create policy "Authors edit their own team messages" on public.team_messages
  for update to authenticated using (author_id = auth.uid() and public.is_team_member(team_id))
  with check (author_id = auth.uid() and public.is_team_member(team_id));
drop policy if exists "Authors and managers moderate team messages" on public.team_messages;
create policy "Authors and managers moderate team messages" on public.team_messages
  for delete to authenticated using (
    public.is_team_member(team_id) and (author_id = auth.uid() or public.is_team_manager(team_id))
  );
drop policy if exists "Team members view team announcements" on public.team_announcements;
create policy "Team members view team announcements" on public.team_announcements
  for select to authenticated using (public.is_team_member(team_id));
drop policy if exists "Managers post announcements" on public.team_announcements;
create policy "Managers post announcements" on public.team_announcements
  for insert to authenticated with check (author_id = auth.uid() and public.is_team_manager(team_id));
drop policy if exists "Managers edit announcements" on public.team_announcements;
create policy "Managers edit announcements" on public.team_announcements
  for update to authenticated using (public.is_team_manager(team_id))
  with check (public.is_team_manager(team_id));
drop policy if exists "Managers delete announcements" on public.team_announcements;
create policy "Managers delete announcements" on public.team_announcements
  for delete to authenticated using (public.is_team_manager(team_id));
drop policy if exists "Team members view team activity" on public.team_activity;
create policy "Team members view team activity" on public.team_activity
  for select to authenticated using (public.is_team_member(team_id));
drop policy if exists "Team members view connected events" on public.team_event_links;
create policy "Team members view connected events" on public.team_event_links
  for select to authenticated using (public.is_team_member(team_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-media', 'team-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Authorized users can view team media" on storage.objects;
create policy "Authorized users can view team media" on storage.objects
  for select to authenticated using (
    bucket_id = 'team-media' and public.can_view_team_assets(name)
  );
drop policy if exists "Team managers upload team media" on storage.objects;
create policy "Team managers upload team media" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'team-media'
    and pg_catalog.split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    and public.is_team_manager(pg_catalog.split_part(name, '/', 1)::uuid)
  );
drop policy if exists "Team managers update team media" on storage.objects;
create policy "Team managers update team media" on storage.objects
  for update to authenticated using (
    bucket_id = 'team-media'
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    and public.can_view_team_assets(name)
    and public.is_team_manager(pg_catalog.split_part(name, '/', 1)::uuid)
  ) with check (
    bucket_id = 'team-media'
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    and public.is_team_manager(pg_catalog.split_part(name, '/', 1)::uuid)
  );
drop policy if exists "Team managers delete team media" on storage.objects;
create policy "Team managers delete team media" on storage.objects
  for delete to authenticated using (
    bucket_id = 'team-media'
    and pg_catalog.split_part(name, '/', 2) = auth.uid()::text
    and public.is_team_manager(pg_catalog.split_part(name, '/', 1)::uuid)
  );

drop policy if exists "Team members authorize realtime topics" on realtime.messages;
create policy "Team members authorize realtime topics" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'team'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f-]{36}$'
      then public.is_team_member(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );
drop policy if exists "Team members broadcast on realtime topics" on realtime.messages;
create policy "Team members broadcast on realtime topics" on realtime.messages
  for insert to authenticated with check (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'team'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f-]{36}$'
      then public.is_team_member(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'team_messages'
  ) then
    alter publication supabase_realtime add table public.team_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'team_activity'
  ) then
    alter publication supabase_realtime add table public.team_activity;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'team_announcements'
  ) then
    alter publication supabase_realtime add table public.team_announcements;
  end if;
end;
$$;

revoke all on function public.is_team_member(uuid) from public, anon;
revoke all on function public.is_team_manager(uuid) from public, anon;
revoke all on function public.is_team_leader(uuid) from public, anon;
revoke all on function public.can_view_team_assets(text) from public, anon;
revoke all on function public.set_team_updated_at() from public, anon, authenticated;
revoke all on function public.set_team_search_document() from public, anon, authenticated;
revoke all on function public.create_team_defaults() from public, anon, authenticated;
revoke all on function public.create_team(text, text, uuid, text, text[], text, text, integer) from public, anon;
revoke all on function public.update_team(uuid, text, text, uuid, text, text[], text, text, integer, text, text) from public, anon;
revoke all on function public.delete_team(uuid) from public, anon;
revoke all on function public.request_to_join_team(uuid, text) from public, anon;
revoke all on function public.respond_to_team_join_request(uuid, boolean) from public, anon;
revoke all on function public.invite_team_member(uuid, text) from public, anon;
revoke all on function public.remove_team_member(uuid, uuid) from public, anon;
revoke all on function public.leave_team(uuid) from public, anon;
revoke all on function public.set_team_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.transfer_team_leadership(uuid, uuid) from public, anon;
revoke all on function public.create_team_announcement(uuid, text, text) from public, anon;
revoke all on function public.link_team_event(uuid, uuid) from public, anon;
revoke all on function public.record_team_message_activity() from public, anon, authenticated;

grant execute on function public.is_team_member(uuid) to authenticated;
grant execute on function public.is_team_manager(uuid) to authenticated;
grant execute on function public.is_team_leader(uuid) to authenticated;
grant execute on function public.can_view_team_assets(text) to authenticated;
grant execute on function public.create_team(text, text, uuid, text, text[], text, text, integer) to authenticated;
grant execute on function public.update_team(uuid, text, text, uuid, text, text[], text, text, integer, text, text) to authenticated;
grant execute on function public.delete_team(uuid) to authenticated;
grant execute on function public.request_to_join_team(uuid, text) to authenticated;
grant execute on function public.respond_to_team_join_request(uuid, boolean) to authenticated;
grant execute on function public.invite_team_member(uuid, text) to authenticated;
grant execute on function public.remove_team_member(uuid, uuid) to authenticated;
grant execute on function public.leave_team(uuid) to authenticated;
grant execute on function public.set_team_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.transfer_team_leadership(uuid, uuid) to authenticated;
grant execute on function public.create_team_announcement(uuid, text, text) to authenticated;
grant execute on function public.link_team_event(uuid, uuid) to authenticated;

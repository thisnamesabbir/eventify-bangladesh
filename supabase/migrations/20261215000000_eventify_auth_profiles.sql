create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username = lower(username) and username ~ '^[a-z0-9_]{3,24}$'),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 80),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2048),
  cover_image_url text check (cover_image_url is null or char_length(cover_image_url) <= 2048),
  bio text not null default '' check (char_length(bio) <= 500),
  institution text check (institution is null or char_length(institution) <= 160),
  skills text[] not null default '{}',
  interests text[] not null default '{}',
  location text check (location is null or char_length(location) <= 120),
  social_links jsonb not null default '{}'::jsonb check (jsonb_typeof(social_links) = 'object'),
  terms_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_username_idx on public.profiles (username);
create index if not exists profiles_interests_idx on public.profiles using gin (interests);
create index if not exists profiles_skills_idx on public.profiles using gin (skills);

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant insert (id, username, full_name, avatar_url, cover_image_url, bio, institution, skills, interests, location, social_links)
  on table public.profiles to authenticated;
grant update (username, full_name, avatar_url, cover_image_url, bio, institution, skills, interests, location, social_links)
  on table public.profiles to authenticated;

drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
  on public.profiles for select to authenticated
  using (auth.uid() is not null);

drop policy if exists "Users can create their own profile" on public.profiles;
create policy "Users can create their own profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.set_profile_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists set_profile_updated_at on public.profiles;
create trigger set_profile_updated_at
  before update on public.profiles
  for each row execute function public.set_profile_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
begin
  if new.raw_user_meta_data ->> 'terms_accepted' is distinct from 'true' then
    raise exception using errcode = '23514', message = 'Terms acceptance is required';
  end if;

  requested_username := pg_catalog.lower(
    coalesce(
      nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'username'), ''),
      'student_' || pg_catalog.substr(pg_catalog.replace(new.id::text, '-', ''), 1, 16)
    )
  );

  insert into public.profiles (id, username, full_name, institution)
  values (
    new.id,
    requested_username,
    coalesce(nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''), requested_username),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'institution'), '')
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create or replace function public.is_username_available(candidate_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(candidate_username ~ '^[a-z0-9_]{3,24}$', false)
    and not exists (
      select 1
      from public.profiles
      where username = pg_catalog.lower(candidate_username)
    );
$$;

revoke all on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.set_profile_updated_at() from public, anon, authenticated;

create table if not exists public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin')),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

alter table public.user_roles enable row level security;
revoke all on table public.user_roles from anon, authenticated;
grant select on table public.user_roles to authenticated;

drop policy if exists "Users can view their own roles" on public.user_roles;
create policy "Users can view their own roles"
  on public.user_roles for select to authenticated
  using (auth.uid() = user_id);
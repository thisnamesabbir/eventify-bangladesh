begin;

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


end;
$$;

commit;

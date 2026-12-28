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

  select * into target_team
  from public.teams
  where id = target_team_id
  for update;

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

revoke all on function public.request_to_join_team_details(uuid, text, text[], text, text) from public, anon;
grant execute on function public.request_to_join_team_details(uuid, text, text[], text, text) to authenticated;

notify pgrst, 'reload schema';

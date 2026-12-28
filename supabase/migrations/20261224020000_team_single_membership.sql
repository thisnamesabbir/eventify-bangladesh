begin;

do $$
begin
  if exists (
    select 1
    from public.team_members
    group by user_id
    having count(*) > 1
  ) then
    raise exception using
      message = 'Cannot enforce one-team membership while users belong to multiple teams. Review duplicate memberships with: SELECT user_id, array_agg(team_id ORDER BY joined_at) FROM public.team_members GROUP BY user_id HAVING count(*) > 1; Resolve these memberships, then reapply this migration.';
  end if;
end;
$$;

create unique index if not exists team_members_one_team_per_user_idx
  on public.team_members (user_id);

create or replace function public.enforce_one_team_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_team_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.user_id::text, 0)
  );

  if tg_op = 'UPDATE' then
    select member.team_id into current_team_id
    from public.team_members member
    where member.user_id = new.user_id
      and (member.team_id, member.user_id) is distinct from (old.team_id, old.user_id)
    limit 1;
  else
    select member.team_id into current_team_id
    from public.team_members member
    where member.user_id = new.user_id
    limit 1;
  end if;

  if found then
    if current_team_id = new.team_id then
      raise exception using errcode = '23505', message = 'This user is already a member of this team.';
    end if;
    raise exception using errcode = '23505', message = 'Each person can belong to only one team. Leave the current team first.';
  end if;

  return new;
end;
$$;

create or replace function public.prevent_member_join_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.team_members member where member.user_id = new.user_id
  ) then
    raise exception using errcode = '23505', message = 'You already belong to a team. Leave it before applying to another team.';
  end if;
  return new;
end;
$$;

create or replace function public.prevent_inviting_existing_team_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.team_members member where member.user_id = new.invited_user_id
  ) then
    raise exception using errcode = '23505', message = 'This person already belongs to a team.';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_one_team_membership on public.team_members;
create trigger enforce_one_team_membership
  before insert or update of user_id, team_id on public.team_members
  for each row execute function public.enforce_one_team_membership();

drop trigger if exists prevent_member_join_request on public.team_join_requests;
create trigger prevent_member_join_request
  before insert on public.team_join_requests
  for each row execute function public.prevent_member_join_request();

drop trigger if exists prevent_inviting_existing_team_member on public.team_invitations;
create trigger prevent_inviting_existing_team_member
  before insert on public.team_invitations
  for each row execute function public.prevent_inviting_existing_team_member();

revoke all on function public.enforce_one_team_membership() from public, anon, authenticated;
revoke all on function public.prevent_member_join_request() from public, anon, authenticated;
revoke all on function public.prevent_inviting_existing_team_member() from public, anon, authenticated;

commit;
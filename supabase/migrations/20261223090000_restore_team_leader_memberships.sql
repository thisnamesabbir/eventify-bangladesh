update public.team_members member
set role = 'leader'
from public.teams team
where member.team_id = team.id
  and member.user_id = team.leader_id
  and member.role <> 'leader'
  and not exists (
    select 1
    from public.team_members existing_leader
    where existing_leader.team_id = team.id
      and existing_leader.role = 'leader'
  );

insert into public.team_members (team_id, user_id, role)
select team.id, team.leader_id, 'leader'
from public.teams team
where not exists (
  select 1
  from public.team_members existing_leader
  where existing_leader.team_id = team.id
    and existing_leader.role = 'leader'
)
on conflict (team_id, user_id) do update
set role = 'leader';

create or replace function public.create_team_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.team_members (team_id, user_id, role)
  values (new.id, new.leader_id, 'leader')
  on conflict (team_id, user_id) do update
  set role = 'leader';

  insert into public.team_activity (team_id, actor_id, activity_type)
  values (new.id, new.leader_id, 'team_created');
  return new;
end;
$$;

drop trigger if exists create_team_defaults on public.teams;
create trigger create_team_defaults
  after insert on public.teams
  for each row execute function public.create_team_defaults();

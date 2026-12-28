do $$
begin
  if (
    select count(*) from public.communities where is_official
  ) > 1 then
    raise exception 'Multiple official communities exist; resolve them before applying this migration.';
  end if;

  if exists (
    select 1 from public.communities
    where is_official
      and (
        slug <> 'eventify-official'
        or pg_catalog.lower(pg_catalog.btrim(name)) <> 'eventify official'
      )
  ) then
    raise exception 'The existing official community does not have the canonical name and slug; review it before applying this migration.';
  end if;
end
$$;

create or replace function public.guard_official_community_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_official and (
    new.slug <> 'eventify-official'
    or pg_catalog.lower(pg_catalog.btrim(new.name)) <> 'eventify official'
  ) then
    raise exception using errcode = '23514', message = 'The official community must use the reserved name and slug.';
  end if;

  if tg_op = 'UPDATE' and old.is_official and (
    not new.is_official
    or new.slug <> 'eventify-official'
    or pg_catalog.lower(pg_catalog.btrim(new.name)) <> 'eventify official'
  ) then
    raise exception using errcode = '42501', message = 'The official community identity cannot be changed.';
  end if;

  if new.is_official and not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Only an active Super Admin can manage the official community.';
  end if;
  return new;
end;
$$;

create or replace function public.add_active_user_to_official_community()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.account_status = 'active' then
    insert into public.community_members (community_id, user_id, role)
    select c.id, new.id, 'member'
    from public.communities c
    where c.is_official
      and c.owner_id <> new.id
      and not exists (
        select 1
        from public.community_bans b
        where b.community_id = c.id and b.user_id = new.id
      )
    on conflict (community_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists add_active_user_to_official_community on public.profiles;
create trigger add_active_user_to_official_community
  after insert on public.profiles
  for each row execute function public.add_active_user_to_official_community();
drop trigger if exists add_reactivated_user_to_official_community on public.profiles;
create trigger add_reactivated_user_to_official_community
  after update of account_status on public.profiles
  for each row execute function public.add_active_user_to_official_community();

create or replace function public.add_active_members_to_official_community()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_official then
    insert into public.community_members (community_id, user_id, role)
    select new.id, p.id, 'member'
    from public.profiles p
    where p.account_status = 'active'
      and p.id <> new.owner_id
      and not exists (
        select 1
        from public.community_bans b
        where b.community_id = new.id and b.user_id = p.id
      )
    on conflict (community_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists add_active_members_to_official_community on public.communities;
create trigger add_active_members_to_official_community
  after insert on public.communities
  for each row execute function public.add_active_members_to_official_community();
drop trigger if exists add_active_members_when_community_becomes_official on public.communities;
create trigger add_active_members_when_community_becomes_official
  after update of is_official on public.communities
  for each row execute function public.add_active_members_to_official_community();

drop policy if exists "Active super admins manage official community details" on public.communities;
create policy "Active super admins manage official community details"
  on public.communities for update to authenticated
  using (is_official and public.is_super_admin())
  with check (is_official and public.is_super_admin());

insert into public.community_members (community_id, user_id, role)
select c.id, p.id, 'member'
from public.communities c
cross join public.profiles p
where c.is_official
  and p.account_status = 'active'
  and p.id <> c.owner_id
  and not exists (
    select 1
    from public.community_bans b
    where b.community_id = c.id and b.user_id = p.id
  )
on conflict (community_id, user_id) do nothing;

drop policy if exists "Only super admins remove official community members" on public.community_members;
create policy "Only super admins remove official community members"
  on public.community_members as restrictive for delete to authenticated
  using (
    not exists (
      select 1 from public.communities c
      where c.id = community_id and c.is_official
    )
    or public.is_super_admin()
  );

create or replace function public.leave_community(target_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.communities
    where id = target_community_id and is_official
  ) then
    raise exception using errcode = '42501', message = 'Members cannot leave the official community.';
  end if;

  delete from public.community_members
  where community_id = target_community_id
    and user_id = auth.uid()
    and role <> 'owner';
  if not found and exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception using errcode = '23514', message = 'Transfer ownership or delete the community before leaving.';
  end if;
end;
$$;

create or replace function public.moderate_community_member(
  target_community_id uuid,
  target_user_id uuid,
  action text,
  duration_minutes integer default null,
  ban_reason text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.communities where id = target_community_id and is_official
  ) then
    if not public.is_super_admin() then
      raise exception using errcode = '42501', message = 'Only an active Super Admin can moderate official community membership.';
    end if;
  elsif not public.is_community_moderator(target_community_id) then
    raise exception using errcode = '42501', message = 'You do not have moderation permission.';
  end if;
  if target_user_id = auth.uid() or exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = target_user_id and role = 'owner'
  ) then
    raise exception using errcode = '42501', message = 'The owner or your own membership cannot be moderated.';
  end if;

  if action = 'mute' then
    if duration_minutes is null or duration_minutes < 1 or duration_minutes > 10080 then
      raise exception using errcode = '23514', message = 'Mute duration must be from 1 minute to 7 days.';
    end if;
    update public.community_members
    set muted_until = pg_catalog.now() + pg_catalog.make_interval(mins => duration_minutes)
    where community_id = target_community_id and user_id = target_user_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'Community member not found.';
    end if;
  elsif action = 'remove' then
    delete from public.community_members
    where community_id = target_community_id and user_id = target_user_id;
  elsif action = 'ban' then
    delete from public.community_members
    where community_id = target_community_id and user_id = target_user_id;
    insert into public.community_bans (community_id, user_id, banned_by, reason)
    values (target_community_id, target_user_id, auth.uid(), coalesce(ban_reason, ''))
    on conflict (community_id, user_id) do update
      set banned_by = excluded.banned_by, reason = excluded.reason, created_at = pg_catalog.now();
  else
    raise exception using errcode = '23514', message = 'Unknown moderation action.';
  end if;
end;
$$;

revoke all on function public.add_active_user_to_official_community() from public, anon, authenticated;
revoke all on function public.add_active_members_to_official_community() from public, anon, authenticated;

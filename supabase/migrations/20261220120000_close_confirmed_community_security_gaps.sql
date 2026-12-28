-- Close confirmed community membership deletion and ownership security gaps.

-- Direct REST DELETE is intentionally disabled for authenticated users.
-- Legitimate leave and moderation flows use security-definer RPCs below.
revoke delete on public.community_members from authenticated;

-- Remove all direct-delete policy paths. RPCs remain the sole authenticated
-- application entry points for member removal and leave operations.
drop policy if exists "Members leave their communities" on public.community_members;
drop policy if exists "Community moderators remove members" on public.community_members;
drop policy if exists "Only super admins remove official community members" on public.community_members;

-- Explicit service-role behavior: service_role retains table privileges for
-- controlled administrative maintenance and migration-time operations.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on public.community_members to service_role;
  end if;
end
$$;

create or replace function public.leave_community(target_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  comm record;
begin
  if caller_id is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;

  select id, owner_id, is_official, status
  into comm
  from public.communities
  where id = target_community_id;

  if comm.id is null or comm.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This community is unavailable.';
  end if;

  if comm.is_official then
    raise exception using errcode = '42501', message = 'Members cannot leave the official community.';
  end if;

  if comm.owner_id = caller_id then
    raise exception using errcode = '23514', message = 'Transfer ownership or delete the community before leaving.';
  end if;

  delete from public.community_members
  where community_id = target_community_id and user_id = caller_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Community membership not found.';
  end if;
end;
$$;

revoke all on function public.leave_community(uuid) from public, anon;
grant execute on function public.leave_community(uuid) to authenticated;

create or replace function public.set_community_member_role(
  target_community_id uuid,
  target_user_id uuid,
  target_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  comm record;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;

  select id, owner_id, status into comm
  from public.communities
  where id = target_community_id;

  if comm.id is null or comm.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This community is unavailable.';
  end if;

  if comm.owner_id is null then
    raise exception using errcode = '23514', message = 'The community ownership record is inconsistent.';
  end if;

  if comm.owner_id <> auth.uid() then
    raise exception using errcode = '42501', message = 'Only the owner can manage moderator roles.';
  end if;

  if target_role not in ('moderator', 'member') or target_user_id = auth.uid() then
    raise exception using errcode = '23514', message = 'Invalid role change.';
  end if;

  if comm.owner_id = target_user_id then
    raise exception using errcode = '42501', message = 'The community owner cannot change role.';
  end if;

  update public.community_members
  set role = target_role
  where community_id = target_community_id
    and user_id = target_user_id
    and role <> 'owner';

  if not found then
    raise exception using errcode = 'P0002', message = 'Community member not found.';
  end if;
end;
$$;

revoke all on function public.set_community_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_community_member_role(uuid, uuid, text) to authenticated;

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
declare
  caller_id uuid := auth.uid();
  comm record;
  target_mem record;
  caller_role text;
  is_caller_sa boolean := false;
  is_caller_owner boolean := false;
  is_caller_mod boolean := false;
begin
  if caller_id is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;

  select id, owner_id, is_official, status
  into comm
  from public.communities
  where id = target_community_id;

  if comm.id is null or comm.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This community is unavailable.';
  end if;

  if comm.owner_id is null then
    raise exception using errcode = '23514', message = 'The community ownership record is inconsistent.';
  end if;

  if target_user_id = caller_id then
    raise exception using errcode = '42501', message = 'Members cannot moderate their own membership.';
  end if;

  select community_id, user_id, role
  into target_mem
  from public.community_members
  where community_id = target_community_id and user_id = target_user_id;

  if target_mem.user_id is null then
    raise exception using errcode = 'P0002', message = 'Community member not found.';
  end if;

  -- communities.owner_id is the sole authoritative owner identity.
  if comm.owner_id = target_user_id then
    raise exception using errcode = '42501', message = 'The community owner cannot be moderated.';
  end if;

  select role into caller_role
  from public.community_members
  where community_id = target_community_id and user_id = caller_id;

  is_caller_sa := public.is_super_admin();
  is_caller_owner := comm.owner_id = caller_id;
  is_caller_mod := caller_role in ('owner', 'moderator');

  if comm.is_official then
    if not is_caller_sa then
      raise exception using errcode = '42501', message = 'Only an active Super Admin can moderate official community members.';
    end if;
  else
    if not is_caller_sa and not is_caller_owner and not (caller_role = 'moderator') then
      raise exception using errcode = '42501', message = 'You do not have moderation permission.';
    end if;

    if not is_caller_sa and not is_caller_owner
      and caller_role = 'moderator' and target_mem.role = 'moderator' then
      raise exception using errcode = '42501', message = 'Community moderators cannot moderate other moderators.';
    end if;
  end if;

  if action = 'mute' then
    if duration_minutes is null or duration_minutes < 1 or duration_minutes > 10080 then
      raise exception using errcode = '23514', message = 'Mute duration must be from 1 minute to 7 days.';
    end if;

    update public.community_members
    set muted_until = pg_catalog.now() + pg_catalog.make_interval(mins => duration_minutes)
    where community_id = target_community_id and user_id = target_user_id;

  elsif action = 'remove' then
    delete from public.community_members
    where community_id = target_community_id and user_id = target_user_id;

  elsif action = 'ban' then
    delete from public.community_members
    where community_id = target_community_id and user_id = target_user_id;

    insert into public.community_bans (community_id, user_id, banned_by, reason)
    values (target_community_id, target_user_id, caller_id, coalesce(ban_reason, ''))
    on conflict (community_id, user_id) do update
      set banned_by = excluded.banned_by,
          reason = excluded.reason,
          created_at = pg_catalog.now();

  else
    raise exception using errcode = '23514', message = 'Unknown moderation action.';
  end if;

  if action in ('remove', 'ban') and exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = target_user_id
  ) then
    raise exception using errcode = 'P0002', message = 'Community member could not be removed.';
  end if;
end;
$$;

revoke all on function public.moderate_community_member(uuid, uuid, text, integer, text) from public, anon;
grant execute on function public.moderate_community_member(uuid, uuid, text, integer, text) to authenticated;

create or replace function public.normalize_community_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.owner_id is not null then
      insert into public.community_members (community_id, user_id, role)
      values (new.id, new.owner_id, 'owner')
      on conflict (community_id, user_id) do update set role = 'owner';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id then
    if new.owner_id is null then
      raise exception using errcode = '23514', message = 'A community must have an owner.';
    end if;

    if not exists (
      select 1
      from public.community_members
      where community_id = new.id and user_id = new.owner_id
    ) then
      raise exception using errcode = '23514', message = 'The new owner must be a community member.';
    end if;

    update public.community_members
    set role = 'moderator'
    where community_id = new.id
      and user_id = old.owner_id
      and role = 'owner';

    update public.community_members
    set role = 'owner'
    where community_id = new.id and user_id = new.owner_id;
  end if;

  return new;
end;
$$;

revoke all on function public.normalize_community_owner_membership() from public, anon, authenticated;

drop trigger if exists normalize_community_owner_membership_insert on public.communities;
create trigger normalize_community_owner_membership_insert
  after insert on public.communities
  for each row execute function public.normalize_community_owner_membership();

drop trigger if exists normalize_community_owner_membership_update on public.communities;
create trigger normalize_community_owner_membership_update
  after update of owner_id on public.communities
  for each row execute function public.normalize_community_owner_membership();

create or replace function public.guard_community_owner_membership_role()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  authoritative_owner_id uuid;
begin
  if new.role <> 'owner' then
    return new;
  end if;

  select owner_id into authoritative_owner_id
  from public.communities
  where id = new.community_id;

  if authoritative_owner_id = new.user_id then
    return new;
  end if;

  -- Super Admin ownership-transfer operations may temporarily synchronize
  -- membership before the authoritative owner_id update is committed.
  if public.is_super_admin() or auth.uid() is null then
    return new;
  end if;

  raise exception using errcode = '23514',
    message = 'Only communities.owner_id is authoritative for owner role.';
end;
$$;

revoke all on function public.guard_community_owner_membership_role() from public, anon, authenticated;

drop trigger if exists guard_community_owner_membership_role on public.community_members;
create trigger guard_community_owner_membership_role
  before insert or update of role on public.community_members
  for each row execute function public.guard_community_owner_membership_role();

create or replace function public.guard_official_community_membership_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  comm record;
begin
  select id, owner_id, is_official
  into comm
  from public.communities
  where id = old.community_id;

  if comm.is_official then
    -- Protect owner_id even when the membership role is inconsistent.
    if comm.owner_id = old.user_id then
      raise exception using errcode = '42501', message = 'The official community owner membership cannot be removed.';
    end if;

    if old.role = 'owner' then
      raise exception using errcode = '42501', message = 'Owner membership cannot be removed from the official community.';
    end if;

    if auth.uid() is not null and old.user_id = auth.uid() then
      raise exception using errcode = '42501', message = 'Members cannot leave or self-delete their official community membership.';
    end if;

    if auth.uid() is not null and not public.is_super_admin() then
      raise exception using errcode = '42501', message = 'Only an active Super Admin can remove official community members.';
    end if;
  end if;

  return old;
end;
$$;

revoke all on function public.guard_official_community_membership_delete() from public, anon, authenticated;

drop trigger if exists guard_official_community_membership_delete on public.community_members;
create trigger guard_official_community_membership_delete
  before delete on public.community_members
  for each row execute function public.guard_official_community_membership_delete();

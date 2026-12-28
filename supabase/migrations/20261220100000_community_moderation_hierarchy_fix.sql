-- Community Moderation Hierarchy & Authorization Security Fix
-- 1. Enforce strict moderator hierarchy in moderate_community_member:
--    - Active account required for caller (error 28000).
--    - Target community must exist and be status = 'active' (error P0002).
--    - Target member must exist in community_members (error P0002).
--    - Self-moderation prohibited for all users (error 42501).
--    - Community owner is immune from all moderation (error 42501).
--    - Official Community moderation restricted exclusively to active Super Admins (error 42501).
--    - In regular communities: Active Super Admins and Owners can moderate members and moderators.
--    - Ordinary moderators can moderate ordinary members only, and cannot moderate other moderators (error 42501).
--    - Action name validation ('mute', 'remove', 'ban') (error 23514).
--    - Mute duration validation (1 to 10080 minutes) (error 23514).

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
  comm_row record;
  target_mem record;
  caller_mem record;
  is_caller_sa boolean := false;
  is_caller_owner boolean := false;
  is_caller_mod boolean := false;
begin
  -- 1. Validate caller authentication and active account status
  if caller_id is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;

  -- 2. Validate target community existence and active status
  select id, is_official, owner_id, status into comm_row
  from public.communities
  where id = target_community_id;

  if comm_row.id is null or comm_row.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This community is unavailable.';
  end if;

  -- 3. Self-moderation check
  if target_user_id = caller_id then
    raise exception using errcode = '42501', message = 'Members cannot moderate their own membership.';
  end if;

  -- 4. Validate target member existence
  select community_id, user_id, role into target_mem
  from public.community_members
  where community_id = target_community_id and user_id = target_user_id;

  if target_mem.user_id is null then
    raise exception using errcode = 'P0002', message = 'Community member not found.';
  end if;

  -- 5. Owner immunity check: Target owner cannot be moderated by anyone
  if target_mem.role = 'owner' or comm_row.owner_id = target_user_id then
    raise exception using errcode = '42501', message = 'The community owner cannot be moderated.';
  end if;

  -- 6. Evaluate caller privileges
  is_caller_sa := public.is_super_admin();

  select role into caller_mem
  from public.community_members
  where community_id = target_community_id and user_id = caller_id;

  if comm_row.owner_id = caller_id or (caller_mem.role is not null and caller_mem.role = 'owner') then
    is_caller_owner := true;
  end if;

  if caller_mem.role is not null and caller_mem.role in ('owner', 'moderator') then
    is_caller_mod := true;
  end if;

  -- 7. Authorization & Hierarchy Checks
  if comm_row.is_official then
    -- Official Community: Only active Super Admin can moderate official members
    if not is_caller_sa then
      raise exception using errcode = '42501', message = 'Only an active Super Admin can moderate official community members.';
    end if;
  else
    -- Regular Community: Caller must be active Super Admin, Community Owner, or Community Moderator
    if not is_caller_sa and not is_caller_owner and not is_caller_mod then
      raise exception using errcode = '42501', message = 'You do not have moderation permission.';
    end if;

    -- Moderator Hierarchy Guard: Ordinary moderators cannot moderate other moderators
    if not is_caller_sa and not is_caller_owner and is_caller_mod and target_mem.role = 'moderator' then
      raise exception using errcode = '42501', message = 'Community moderators cannot moderate other moderators.';
    end if;
  end if;

  -- 8. Action Execution & Validation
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
    values (target_community_id, target_user_id, caller_id, coalesce(ban_reason, ''))
    on conflict (community_id, user_id) do update
      set banned_by = excluded.banned_by, reason = excluded.reason, created_at = pg_catalog.now();

  else
    raise exception using errcode = '23514', message = 'Unknown moderation action.';
  end if;
end;
$$;

revoke all on function public.moderate_community_member(uuid, uuid, text, integer, text) from public, anon;
grant execute on function public.moderate_community_member(uuid, uuid, text, integer, text) to authenticated;

begin;

create or replace function public.join_community(
  target_community_id uuid,
  request_message text default ''
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_visibility text;
  is_banned boolean := false;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;

  select c.visibility into target_visibility
  from public.communities c
  where c.id = target_community_id
    and c.is_active
    and c.status = 'active'
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Community not found.';
  end if;

  if to_regclass('public.community_bans') is not null then
    execute
      'select exists (
         select 1 from public.community_bans
         where community_id = $1 and user_id = $2
       )'
      into is_banned
      using target_community_id, auth.uid();
    if is_banned then
      raise exception using errcode = '42501', message = 'You are banned from this community.';
    end if;
  end if;

  if exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid()
  ) then
    return 'member';
  end if;

  if target_visibility = 'public' then
    insert into public.community_members (community_id, user_id, role)
    values (target_community_id, auth.uid(), 'member')
    on conflict (community_id, user_id) do nothing;
    return 'joined';
  end if;

  insert into public.community_join_requests (community_id, user_id, message, status)
  values (
    target_community_id,
    auth.uid(),
    left(btrim(coalesce(request_message, '')), 1000),
    'pending'
  )
  on conflict (community_id, user_id) do update
  set message = excluded.message,
      status = 'pending',
      reviewed_by = null,
      reviewed_at = null,
      updated_at = pg_catalog.now()
  where public.community_join_requests.status in ('rejected', 'approved', 'withdrawn');

  return 'requested';
end;
$$;

revoke all on function public.join_community(uuid, text) from public, anon;
grant execute on function public.join_community(uuid, text) to authenticated;

notify pgrst, 'reload schema';

commit;

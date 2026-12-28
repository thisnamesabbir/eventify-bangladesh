begin;

create or replace function public.is_super_admin_with_reported_community_message(target_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select auth.uid() is not null
    and public.is_super_admin()
    and exists (
      select 1
      from public.community_message_reports r
      where r.message_id = target_message_id
    );
$$;

do $$
declare
  existing_policy record;
  policy_roles text;
begin
  for existing_policy in
    select policyname, permissive, roles, cmd, qual, with_check
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'community_messages'
      and cmd in ('SELECT', 'ALL')
  loop
    if existing_policy.cmd = 'ALL' then
      select pg_catalog.string_agg(
        case when role_name = 'public' then 'public' else pg_catalog.quote_ident(role_name) end,
        ', '
      )
      into policy_roles
      from unnest(existing_policy.roles) as roles(role_name);

      execute pg_catalog.format(
        'create policy %I on public.community_messages as %s for insert to %s with check (%s)',
        pg_catalog.left(existing_policy.policyname, 43) || '_preserved_insert',
        existing_policy.permissive,
        policy_roles,
        coalesce(existing_policy.with_check, existing_policy.qual, 'true')
      );
      execute pg_catalog.format(
        'create policy %I on public.community_messages as %s for update to %s using (%s) with check (%s)',
        pg_catalog.left(existing_policy.policyname, 42) || '_preserved_update',
        existing_policy.permissive,
        policy_roles,
        coalesce(existing_policy.qual, 'true'),
        coalesce(existing_policy.with_check, existing_policy.qual, 'true')
      );
      execute pg_catalog.format(
        'create policy %I on public.community_messages as %s for delete to %s using (%s)',
        pg_catalog.left(existing_policy.policyname, 43) || '_preserved_delete',
        existing_policy.permissive,
        policy_roles,
        coalesce(existing_policy.qual, 'true')
      );
    end if;

    execute pg_catalog.format(
      'drop policy %I on public.community_messages',
      existing_policy.policyname
    );
  end loop;
end
$$;

create policy "Community members read accessible messages"
  on public.community_messages for select to authenticated
  using (
    public.can_access_community_channel(channel_id)
    or public.is_super_admin_with_reported_community_message(id)
  );

revoke all on function public.is_super_admin_with_reported_community_message(uuid) from public, anon;
grant execute on function public.is_super_admin_with_reported_community_message(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;

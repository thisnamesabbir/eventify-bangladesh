begin;

-- The message SELECT policy checks for reports through this helper. The
-- moderator report SELECT policy also reads community_messages, so the helper
-- must bypass report-table RLS or that path can recurse back into the message
-- SELECT policy. Give the helper an owner that bypasses RLS (using the report
-- table owner when needed) and keep row_security off so the report lookup is
-- unfiltered only inside this narrowly scoped, super-admin-only boolean check.
-- BYPASSRLS does not bypass SQL privileges, so the migration also verifies the
-- function owner can SELECT the report table before committing.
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
      from public.community_message_reports as report
      where report.message_id = target_message_id
    );
$$;

do $$
declare
  report_owner name;
  report_owner_bypasses_rls boolean;
  reports_force_rls boolean;
  current_function_owner name;
  current_function_owner_bypasses_rls boolean;
  current_user_is_superuser boolean;
  messages_rls_enabled boolean;
  reports_rls_enabled boolean;
  message_read_policy_count bigint;
  message_select_policy text;
  report_select_policy text;
begin
  if pg_catalog.to_regclass('public.community_messages') is null
    or pg_catalog.to_regclass('public.community_message_reports') is null then
    raise exception 'Community Chat message and report tables are required before applying this migration.';
  end if;

  if pg_catalog.to_regprocedure('public.is_super_admin()') is null
    or pg_catalog.to_regprocedure('public.can_access_community_channel(uuid)') is null
    or pg_catalog.to_regprocedure('public.can_send_community_message(uuid)') is null
    or pg_catalog.to_regprocedure('public.can_write_community_channel(uuid)') is null
    or pg_catalog.to_regprocedure('public.can_moderate_community_channel(uuid)') is null then
    raise exception 'Community Chat authorization helper prerequisites are missing.';
  end if;

  select relation.relrowsecurity
    into messages_rls_enabled
  from pg_catalog.pg_class as relation
  where relation.oid = 'public.community_messages'::regclass;
  select relation.relrowsecurity
    into reports_rls_enabled
  from pg_catalog.pg_class as relation
  where relation.oid = 'public.community_message_reports'::regclass;
  if not messages_rls_enabled or not reports_rls_enabled then
    raise exception 'RLS must be enabled on community_messages and community_message_reports.';
  end if;

  select policy.qual
    into message_select_policy
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_messages'
    and policy.policyname = 'Community members read accessible messages'
    and policy.cmd = 'SELECT';
  if message_select_policy is null
    or pg_catalog.strpos(message_select_policy, 'can_access_community_channel') = 0
    or pg_catalog.strpos(message_select_policy, 'is_super_admin_with_reported_community_message') = 0 then
    raise exception 'Expected community_messages SELECT policy is missing or differs from the audited policy.';
  end if;
  select pg_catalog.count(*)
    into message_read_policy_count
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_messages'
    and policy.cmd in ('SELECT', 'ALL');
  if message_read_policy_count <> 1 then
    raise exception 'Expected exactly one community_messages SELECT/ALL policy; found %.',
      message_read_policy_count;
  end if;

  select policy.qual
    into report_select_policy
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_message_reports'
    and policy.policyname = 'Moderators review message reports'
    and policy.cmd = 'SELECT';
  if report_select_policy is null
    or pg_catalog.strpos(report_select_policy, 'community_messages') = 0
    or pg_catalog.strpos(report_select_policy, 'can_moderate_community_channel') = 0 then
    raise exception 'Expected community_message_reports moderator SELECT policy is missing or differs from the audited policy.';
  end if;

  select pg_catalog.pg_get_userbyid(relation.relowner),
         owner_role.rolbypassrls,
         relation.relforcerowsecurity
    into report_owner, report_owner_bypasses_rls, reports_force_rls
  from pg_catalog.pg_class as relation
  join pg_catalog.pg_roles as owner_role
    on owner_role.oid = relation.relowner
  where relation.oid = 'public.community_message_reports'::regclass;

  if report_owner is null then
    raise exception 'public.community_message_reports does not exist.';
  end if;
  if report_owner in ('anon', 'authenticated') then
    raise exception 'Refusing to assign the report-check helper to client role %.', report_owner;
  end if;
  select pg_catalog.pg_get_userbyid(proc.proowner), owner_role.rolbypassrls
    into current_function_owner, current_function_owner_bypasses_rls
  from pg_catalog.pg_proc as proc
  join pg_catalog.pg_roles as owner_role
    on owner_role.oid = proc.proowner
  where proc.oid = 'public.is_super_admin_with_reported_community_message(uuid)'::regprocedure;

  if current_function_owner is null then
    raise exception 'The reported-message authorization helper is missing.';
  end if;
  if current_function_owner in ('anon', 'authenticated') then
    raise exception 'Refusing to keep the report-check helper owned by client role %.',
      current_function_owner;
  end if;

  if not current_function_owner_bypasses_rls
    and current_function_owner is distinct from report_owner then
    if reports_force_rls and not report_owner_bypasses_rls then
      raise exception 'community_message_reports forces RLS and its owner cannot bypass it; review ownership before applying this migration.';
    end if;
    if not pg_catalog.has_schema_privilege(report_owner, 'public', 'CREATE') then
      raise exception 'Report table owner % cannot own the helper in schema public.', report_owner;
    end if;

    select role_record.rolsuper
      into current_user_is_superuser
    from pg_catalog.pg_roles as role_record
    where role_record.rolname = current_user;

    if current_user is distinct from report_owner
      and not coalesce(pg_catalog.pg_has_role(current_user, report_owner, 'MEMBER'), false)
      and not coalesce(current_user_is_superuser, false) then
      raise exception 'Migration role % cannot safely assign the report-check helper to report owner %.',
        current_user, report_owner;
    end if;

    execute pg_catalog.format(
      'alter function public.is_super_admin_with_reported_community_message(uuid) owner to %I',
      report_owner
    );
  end if;

  select pg_catalog.pg_get_userbyid(proc.proowner), role_record.rolbypassrls
    into current_function_owner, current_function_owner_bypasses_rls
  from pg_catalog.pg_proc as proc
  join pg_catalog.pg_roles as role_record
    on role_record.oid = proc.proowner
  where proc.oid = 'public.is_super_admin_with_reported_community_message(uuid)'::regprocedure;

  if not current_function_owner_bypasses_rls
    and (current_function_owner is distinct from report_owner or reports_force_rls) then
    raise exception 'Reported-message helper owner cannot safely bypass community_message_reports RLS.';
  end if;
  if not pg_catalog.has_table_privilege(
    current_function_owner,
    'public.community_message_reports',
    'SELECT'
  ) then
    raise exception 'Reported-message helper owner % cannot SELECT community_message_reports.',
      current_function_owner;
  end if;

  execute pg_catalog.format(
    'grant execute on function public.is_super_admin() to %I',
    current_function_owner
  );
end;
$$;

revoke all on function public.is_super_admin_with_reported_community_message(uuid)
  from public, anon, authenticated;
grant execute on function public.is_super_admin_with_reported_community_message(uuid)
  to authenticated;

notify pgrst, 'reload schema';
commit;

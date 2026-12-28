begin;

do $$
declare
  helper_oid oid;
  helper_owner oid;
  helper_settings text[];
  helper_body text;
  report_owner oid;
  helper_owner_bypasses_rls boolean;
  reports_force_rls boolean;
  messages_rls_enabled boolean;
  reports_rls_enabled boolean;
  message_select_policy text;
  message_read_policy_count bigint;
  report_select_policy text;
  report_insert_check text;
  report_moderator_update_policy text;
  report_moderator_update_check text;
  report_admin_select_policy text;
  report_admin_update_policy text;
  message_insert_check text;
  message_update_policy text;
  message_update_check text;
  message_delete_policy text;
begin
  select proc.oid, proc.proowner, proc.proconfig, proc.prosrc
    into helper_oid, helper_owner, helper_settings, helper_body
  from pg_catalog.pg_proc as proc
  where proc.oid = 'public.is_super_admin_with_reported_community_message(uuid)'::regprocedure
    and proc.prosecdef;

  if helper_oid is null then
    raise exception 'Reported-message helper must exist and be SECURITY DEFINER.';
  end if;
  if pg_catalog.pg_get_userbyid(helper_owner) in ('anon', 'authenticated') then
    raise exception 'Reported-message helper cannot be owned by a client role.';
  end if;
  if not coalesce(helper_settings @> array['search_path=""', 'row_security=off'], false) then
    raise exception 'Reported-message helper must pin search_path and set row_security=off.';
  end if;
  if pg_catalog.strpos(helper_body, 'auth.uid()') = 0
    or pg_catalog.strpos(helper_body, 'is_super_admin()') = 0
    or pg_catalog.strpos(helper_body, 'community_message_reports') = 0 then
    raise exception 'Reported-message helper must check caller identity, super-admin status, and report existence.';
  end if;
  if pg_catalog.has_function_privilege('anon', helper_oid, 'EXECUTE')
    or not pg_catalog.has_function_privilege('authenticated', helper_oid, 'EXECUTE') then
    raise exception 'Reported-message helper EXECUTE must be limited to authenticated users.';
  end if;
  if not pg_catalog.has_function_privilege(
    helper_owner,
    'public.is_super_admin()'::regprocedure,
    'EXECUTE'
  ) then
    raise exception 'Reported-message helper owner must be able to call the super-admin authorization function.';
  end if;

  select relation.relowner, relation.relforcerowsecurity
    into report_owner, reports_force_rls
  from pg_catalog.pg_class as relation
  where relation.oid = 'public.community_message_reports'::regclass;

  select role_record.rolbypassrls
    into helper_owner_bypasses_rls
  from pg_catalog.pg_roles as role_record
  where role_record.oid = helper_owner;

  if helper_owner is distinct from report_owner and not helper_owner_bypasses_rls then
    raise exception 'Reported-message helper must be owned by the report table owner or a BYPASSRLS role.';
  end if;
  if reports_force_rls and not helper_owner_bypasses_rls then
    raise exception 'Reported-message helper owner cannot bypass forced report-table RLS.';
  end if;
  if not pg_catalog.has_table_privilege(
    helper_owner,
    'public.community_message_reports',
    'SELECT'
  ) then
    raise exception 'Reported-message helper owner cannot SELECT community_message_reports.';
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
    raise exception 'RLS must remain enabled on community_messages and community_message_reports.';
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
    raise exception 'Community message SELECT policy must retain channel access and reported-message super-admin access.';
  end if;
  select pg_catalog.count(*)
    into message_read_policy_count
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_messages'
    and policy.cmd in ('SELECT', 'ALL');
  if message_read_policy_count <> 1 then
    raise exception 'Exactly one community_messages SELECT/ALL policy is expected.';
  end if;

  select policy.qual
    into report_select_policy
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_message_reports'
    and policy.policyname = 'Moderators review message reports'
    and policy.cmd = 'SELECT';
  if report_select_policy is null
    or pg_catalog.strpos(report_select_policy, 'community_messages') = 0 then
    raise exception 'Moderator report review policy is missing its authorized message/channel check.';
  end if;

  select policy.with_check
    into report_insert_check
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_message_reports'
    and policy.policyname = 'Members report messages in accessible channels'
    and policy.cmd = 'INSERT';
  if report_insert_check is null
    or pg_catalog.strpos(report_insert_check, 'reporter_id') = 0
    or pg_catalog.strpos(report_insert_check, 'community_messages') = 0
    or pg_catalog.strpos(report_insert_check, 'can_access_community_channel') = 0 then
    raise exception 'Message report INSERT policy must retain reporter identity and accessible-channel checks.';
  end if;

  select policy.qual
    into report_moderator_update_policy
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_message_reports'
    and policy.policyname = 'Moderators update message reports'
    and policy.cmd = 'UPDATE';
  select policy.with_check
    into report_moderator_update_check
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_message_reports'
    and policy.policyname = 'Moderators update message reports'
    and policy.cmd = 'UPDATE';
  if report_moderator_update_policy is null
    or report_moderator_update_check is null
    or pg_catalog.strpos(report_moderator_update_policy, 'community_messages') = 0
    or pg_catalog.strpos(report_moderator_update_policy, 'can_moderate_community_channel') = 0
    or pg_catalog.strpos(report_moderator_update_check, 'community_messages') = 0
    or pg_catalog.strpos(report_moderator_update_check, 'can_moderate_community_channel') = 0 then
    raise exception 'Moderator report UPDATE policy must retain its message/channel authorization check.';
  end if;

  select policy.qual
    into report_admin_select_policy
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_message_reports'
    and policy.policyname = 'Super admins view community reports'
    and policy.cmd = 'SELECT';
  if report_admin_select_policy is null
    or pg_catalog.strpos(report_admin_select_policy, 'is_super_admin') = 0 then
    raise exception 'Super-admin report SELECT policy is missing.';
  end if;

  select policy.qual
    into report_admin_update_policy
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_message_reports'
    and policy.policyname = 'Super admins update community reports'
    and policy.cmd = 'UPDATE';
  if report_admin_update_policy is null
    or pg_catalog.strpos(report_admin_update_policy, 'is_super_admin') = 0 then
    raise exception 'Super-admin report UPDATE policy is missing.';
  end if;

  select policy.with_check
    into message_insert_check
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_messages'
    and policy.policyname = 'Community members send messages to accessible channels'
    and policy.cmd = 'INSERT';
  if message_insert_check is null
    or pg_catalog.strpos(message_insert_check, 'author_id') = 0
    or pg_catalog.strpos(message_insert_check, 'can_send_community_message') = 0 then
    raise exception 'Message INSERT policy must retain author identity and channel-write checks.';
  end if;

  select policy.qual
    into message_update_policy
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_messages'
    and policy.policyname = 'Authors and moderators update accessible messages'
    and policy.cmd = 'UPDATE';
  select policy.with_check
    into message_update_check
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_messages'
    and policy.policyname = 'Authors and moderators update accessible messages'
    and policy.cmd = 'UPDATE';
  if message_update_policy is null
    or message_update_check is null
    or pg_catalog.strpos(message_update_policy, 'author_id') = 0
    or pg_catalog.strpos(message_update_policy, 'can_write_community_channel') = 0
    or pg_catalog.strpos(message_update_policy, 'can_moderate_community_channel') = 0
    or pg_catalog.strpos(message_update_check, 'author_id') = 0
    or pg_catalog.strpos(message_update_check, 'can_write_community_channel') = 0
    or pg_catalog.strpos(message_update_check, 'can_moderate_community_channel') = 0 then
    raise exception 'Message UPDATE policy must retain channel-write and author/moderator checks.';
  end if;

  select policy.qual
    into message_delete_policy
  from pg_catalog.pg_policies as policy
  where policy.schemaname = 'public'
    and policy.tablename = 'community_messages'
    and policy.policyname = 'Authors and moderators delete accessible messages'
    and policy.cmd = 'DELETE';
  if message_delete_policy is null
    or pg_catalog.strpos(message_delete_policy, 'author_id') = 0
    or pg_catalog.strpos(message_delete_policy, 'can_write_community_channel') = 0
    or pg_catalog.strpos(message_delete_policy, 'can_moderate_community_channel') = 0 then
    raise exception 'Message DELETE policy must retain channel-write and author/moderator checks.';
  end if;
end;
$$;

rollback;

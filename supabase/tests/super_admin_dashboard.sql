begin;

select set_config('eventify.test.super_admin', gen_random_uuid()::text, true);
select set_config('eventify.test.regular_user', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('eventify.test.super_admin')::uuid, 'authenticated', 'authenticated',
    'super-admin-' || left(current_setting('eventify.test.super_admin'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'superadmin_' || left(current_setting('eventify.test.super_admin'), 8), 'full_name', 'Test Super Admin', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.regular_user')::uuid, 'authenticated', 'authenticated',
    'regular-user-' || left(current_setting('eventify.test.regular_user'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'regularuser_' || left(current_setting('eventify.test.regular_user'), 8), 'full_name', 'Test Regular User', 'terms_accepted', true),
    now(), now()
  );

insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.super_admin')::uuid, 'super_admin');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);

select public.admin_dashboard_stats();
select public.admin_analytics();
select public.admin_manage(
  'verify',
  'user',
  current_setting('eventify.test.regular_user'),
  '{"verified":true}'::jsonb
);
select public.admin_manage(
  'account_status',
  'user',
  current_setting('eventify.test.regular_user'),
  '{"status":"suspended"}'::jsonb
);
select public.admin_manage(
  'publish_announcement',
  'announcement',
  null,
  '{"title":"Smoke-test announcement","body":"Temporary announcement for the Super Admin database test.","published":true}'::jsonb
);
select public.admin_manage(
  'platform_setting',
  'setting',
  null,
  '{"key":"maintenance_mode","value":true}'::jsonb
);

do $$
begin
  if not exists (
    select 1 from public.profiles
    where id = current_setting('eventify.test.regular_user')::uuid and is_verified
  ) then
    raise exception 'Super Admin profile verification did not persist.';
  end if;
  if not exists (
    select 1 from public.platform_announcements
    where title = 'Smoke-test announcement' and created_by = auth.uid()
  ) then
    raise exception 'Super Admin announcement was not created.';
  end if;
  if (public.platform_runtime_flags() ->> 'maintenance_mode')::boolean is distinct from true then
    raise exception 'The maintenance-mode setting was not applied.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where actor_id = auth.uid() and action = 'platform_setting' and entity = 'setting'
  ) then
    raise exception 'The administrative action was not audited.';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.regular_user'), true);
do $$
begin
  begin
    perform public.admin_dashboard_stats();
    raise exception 'A regular user unexpectedly accessed Super Admin statistics.';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.admin_manage(
      'verify',
      'user',
      current_setting('eventify.test.super_admin'),
      '{"verified":true}'::jsonb
    );
    raise exception 'A regular user unexpectedly used a Super Admin management RPC.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);
reset role;
select public.admin_manage(
  'platform_setting',
  'setting',
  null,
  '{"key":"registration_enabled","value":false}'::jsonb
);
do $$
declare
  test_user_id uuid := gen_random_uuid();
begin
  begin
    insert into auth.users (
      id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    )
    values (
      test_user_id, 'authenticated', 'authenticated',
      'registration-disabled-' || left(test_user_id::text, 8) || '@example.test',
      '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('username', 'regdisabled_' || left(test_user_id::text, 8), 'full_name', 'Disabled Registration', 'terms_accepted', true),
      now(), now()
    );
    raise exception 'Registration unexpectedly succeeded while disabled.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

select public.admin_manage(
  'account_status',
  'user',
  current_setting('eventify.test.super_admin'),
  '{"status":"suspended"}'::jsonb
);
set local role authenticated;
do $$
begin
  begin
    perform public.admin_dashboard_stats();
    raise exception 'A suspended Super Admin unexpectedly retained administrative access.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

rollback;

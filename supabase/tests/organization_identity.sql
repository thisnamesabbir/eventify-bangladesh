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
    'identity-admin-' || left(current_setting('eventify.test.super_admin'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'identityadmin_' || left(current_setting('eventify.test.super_admin'), 8), 'full_name', 'Identity Admin', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.regular_user')::uuid, 'authenticated', 'authenticated',
    'identity-user-' || left(current_setting('eventify.test.regular_user'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'identityuser_' || left(current_setting('eventify.test.regular_user'), 8), 'full_name', 'Identity User', 'terms_accepted', true),
    now(), now()
  );

insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.super_admin')::uuid, 'super_admin');

set local role anon;
do $$
declare
  identity jsonb := public.get_public_organization_identity();
begin
  if identity ->> 'organization_vision' not like '%every student in Bangladesh%' then
    raise exception 'Public organization identity did not include the approved vision.';
  end if;
  if identity ? 'maintenance_mode' or identity ? 'registration_enabled' then
    raise exception 'Public organization identity exposed operational settings.';
  end if;
end
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);

select public.admin_save_organization_identity(
  '{
    "organization_vision": "A connected innovation network for every student.",
    "organization_tagline": "Discover. Build. Belong."
  }'::jsonb
);
do $$
begin
  if public.get_public_organization_identity() ->> 'organization_vision'
    is distinct from 'A connected innovation network for every student.' then
    raise exception 'The Super Admin organization setting was not publicly reflected.';
  end if;
  if public.get_public_organization_identity() ->> 'organization_tagline'
    is distinct from 'Discover. Build. Belong.' then
    raise exception 'The bulk organization identity update was incomplete.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where actor_id = auth.uid()
      and action = 'organization_setting'
      and entity_id = 'organization_vision'
  ) then
    raise exception 'Organization identity changes were not audited.';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.regular_user'), true);
do $$
begin
  begin
    perform public.admin_save_organization_identity('{"organization_vision":"Unauthorized change"}'::jsonb);
    raise exception 'A regular user unexpectedly changed public organization identity.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

reset role;
rollback;

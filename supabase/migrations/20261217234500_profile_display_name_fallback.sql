create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
  registrations_enabled boolean;
begin
  select coalesce((ps.value #>> '{}')::boolean, true) into registrations_enabled
  from public.platform_settings ps where ps.key = 'registration_enabled';
  if registrations_enabled is false then
    raise exception using errcode = '42501', message = 'New registrations are currently disabled.';
  end if;
  if new.raw_user_meta_data ->> 'terms_accepted' is distinct from 'true' then
    raise exception using errcode = '23514', message = 'Terms acceptance is required';
  end if;
  requested_username := pg_catalog.lower(coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'username'), ''),
    'student_' || pg_catalog.substr(pg_catalog.replace(new.id::text, '-', ''), 1, 16)
  ));
  insert into public.profiles (id, username, full_name, institution)
  values (
    new.id,
    requested_username,
    coalesce(nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''), requested_username),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'institution'), '')
  );
  return new;
end;
$$;

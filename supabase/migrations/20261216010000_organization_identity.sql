insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'eventify-branding',
  'eventify-branding',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view Eventify brand assets" on storage.objects;
create policy "Public can view Eventify brand assets"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'eventify-branding');

drop policy if exists "Super admins upload Eventify brand assets" on storage.objects;
create policy "Super admins upload Eventify brand assets"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'eventify-branding' and public.is_super_admin() and public.is_active_account());

drop policy if exists "Super admins update Eventify brand assets" on storage.objects;
create policy "Super admins update Eventify brand assets"
  on storage.objects for update to authenticated
  using (bucket_id = 'eventify-branding' and public.is_super_admin() and public.is_active_account())
  with check (bucket_id = 'eventify-branding' and public.is_super_admin() and public.is_active_account());

drop policy if exists "Super admins delete Eventify brand assets" on storage.objects;
create policy "Super admins delete Eventify brand assets"
  on storage.objects for delete to authenticated
  using (bucket_id = 'eventify-branding' and public.is_super_admin() and public.is_active_account());

create or replace function public.admin_set_organization_setting(
  setting_key text,
  setting_value jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  text_value text;
  max_length integer;
begin
  if not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;

  if setting_key is null or setting_value is null or setting_key not in (
    'platform_name',
    'organization_tagline',
    'homepage_headline',
    'organization_positioning',
    'organization_purpose',
    'organization_vision',
    'organization_mission',
    'organization_focus_areas',
    'organization_objectives',
    'logo_url',
    'homepage_banner_url',
    'favicon_url',
    'homepage_hero_image_url',
    'organization_about',
    'organization_contact_email',
    'organization_contact_phone',
    'organization_contact_address',
    'organization_social_links',
    'homepage_primary_cta_label',
    'homepage_primary_cta_href',
    'homepage_secondary_cta_label',
    'homepage_secondary_cta_href'
  ) then
    raise exception using errcode = '22023', message = 'Unsupported organization setting.';
  end if;

  if jsonb_typeof(setting_value) is distinct from 'string' then
    raise exception using errcode = '22023', message = 'Organization settings must be text.';
  end if;

  text_value := setting_value #>> '{}';
  max_length := case setting_key
    when 'platform_name' then 120
    when 'organization_tagline' then 160
    when 'homepage_headline' then 140
    when 'organization_positioning' then 500
    when 'organization_purpose' then 1500
    when 'organization_vision' then 1500
    when 'organization_mission' then 3000
    when 'organization_focus_areas' then 2000
    when 'organization_objectives' then 4000
    when 'logo_url' then 2048
    when 'homepage_banner_url' then 2048
    when 'favicon_url' then 2048
    when 'homepage_hero_image_url' then 2048
    when 'organization_about' then 5000
    when 'organization_contact_email' then 320
    when 'organization_contact_phone' then 40
    when 'organization_contact_address' then 500
    when 'organization_social_links' then 3000
    when 'homepage_primary_cta_label' then 60
    when 'homepage_primary_cta_href' then 500
    when 'homepage_secondary_cta_label' then 60
    when 'homepage_secondary_cta_href' then 500
  end;

  if char_length(text_value) > max_length then
    raise exception using errcode = '22023', message = 'Organization setting exceeds its character limit.';
  end if;
  if setting_key = 'platform_name' and char_length(btrim(text_value)) = 0 then
    raise exception using errcode = '22023', message = 'Organization name cannot be blank.';
  end if;
  if setting_key in ('logo_url', 'homepage_banner_url', 'favicon_url', 'homepage_hero_image_url')
    and text_value <> ''
    and text_value !~ '^https://[^[:space:]]+$' then
    raise exception using errcode = '22023', message = 'Brand assets must use an HTTPS URL.';
  end if;

  insert into public.platform_settings (key, value, updated_by)
  values (setting_key, setting_value, auth.uid())
  on conflict (key) do update
    set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();

  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'organization_setting', 'organization', setting_key, jsonb_build_object('key', setting_key));
end;
$$;

revoke all on function public.admin_set_organization_setting(text, jsonb) from public, anon;
grant execute on function public.admin_set_organization_setting(text, jsonb) to authenticated;

create or replace function public.admin_save_organization_identity(identity_settings jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  setting record;
begin
  if not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  if identity_settings is null
    or jsonb_typeof(identity_settings) is distinct from 'object'
    or identity_settings = '{}'::jsonb then
    raise exception using errcode = '22023', message = 'Provide organization identity settings to save.';
  end if;

  for setting in select key, value from jsonb_each(identity_settings)
  loop
    perform public.admin_set_organization_setting(setting.key, setting.value);
  end loop;
end;
$$;

revoke all on function public.admin_save_organization_identity(jsonb) from public, anon;
grant execute on function public.admin_save_organization_identity(jsonb) to authenticated;

create or replace function public.get_public_organization_identity()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'platform_name', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'platform_name'), 'EVENTIFY'),
    'organization_tagline', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_tagline'), 'Connect. Create. Compete. Grow.'),
    'homepage_headline', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_headline'), 'A home for Bangladesh’s next generation of makers.'),
    'organization_positioning', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_positioning'), 'A student-focused organization building opportunities, communities and platforms for the next generation of Bangladesh.'),
    'organization_purpose', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_purpose'), 'Eventify exists to support students, young innovators, creators, developers, gamers and future entrepreneurs across Bangladesh.'),
    'organization_vision', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_vision'), 'To build a connected ecosystem where every student in Bangladesh gets the opportunity, resources and support to innovate, create, compete and grow.'),
    'organization_mission', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_mission'), 'Support students through technology and ICT, robotics and engineering, gaming and esports, cybersecurity, artificial intelligence, programming, science and innovation, entrepreneurship, game development, creative technology, student collaboration, competitions and events, mentorship and industry connections.'),
    'organization_focus_areas', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_focus_areas'), E'Technology and ICT\nRobotics and Engineering\nGaming and Esports\nCybersecurity\nArtificial Intelligence\nProgramming\nScience and Innovation\nEntrepreneurship\nGame Development\nCreative Technology\nStudent Collaboration\nCompetitions and Events\nMentorship and Industry Connections'),
    'organization_objectives', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_objectives'), E'Discover talented students across Bangladesh.\nGive students opportunities to showcase inventions.\nSupport student-led innovation projects.\nHelp students find teammates.\nOrganize technology and gaming events.\nConnect students with companies and sponsors.\nBuild communities in schools, colleges and universities.\nCreate opportunities for student leadership.\nSupport young developers and creators.\nBuild a nationwide student network.'),
    'logo_url', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'logo_url'), ''),
    'homepage_banner_url', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_banner_url'), ''),
    'favicon_url', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'favicon_url'), ''),
    'homepage_hero_image_url', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_hero_image_url'), ''),
    'organization_about', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_about'), ''),
    'organization_contact_email', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_contact_email'), ''),
    'organization_contact_phone', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_contact_phone'), ''),
    'organization_contact_address', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_contact_address'), ''),
    'organization_social_links', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_social_links'), '{}'),
    'homepage_primary_cta_label', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_primary_cta_label'), 'Explore opportunities'),
    'homepage_primary_cta_href', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_primary_cta_href'), '/events'),
    'homepage_secondary_cta_label', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_secondary_cta_label'), 'Find your community'),
    'homepage_secondary_cta_href', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_secondary_cta_href'), '/community')
  );
$$;

revoke all on function public.get_public_organization_identity() from public;
grant execute on function public.get_public_organization_identity() to anon, authenticated;

comment on function public.get_public_organization_identity() is
  'Returns only approved public organization identity fields; operational and private settings remain restricted.';

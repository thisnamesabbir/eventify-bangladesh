begin;

revoke all privileges on table public.community_message_reports
  from public, anon, authenticated;

do $migration$
declare
  column_grant record;
  target_grantee text;
begin
  for column_grant in
    select grantee, column_name, privilege_type
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'community_message_reports'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    target_grantee := case
      when column_grant.grantee = 'PUBLIC' then 'PUBLIC'
      else pg_catalog.quote_ident(column_grant.grantee)
    end;
    execute pg_catalog.format(
      'revoke %s (%I) on table public.community_message_reports from %s',
      column_grant.privilege_type,
      column_grant.column_name,
      target_grantee
    );
  end loop;
end;
$migration$;

grant select on table public.community_message_reports to authenticated;
grant insert (message_id, reporter_id, reason)
  on table public.community_message_reports to authenticated;
grant update (status)
  on table public.community_message_reports to authenticated;

drop policy if exists "Members download accessible legacy community attachments"
  on storage.objects;
create policy "Members download accessible legacy community attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'community-uploads'
    and public.can_access_storage_channel(name)
  );

notify pgrst, 'reload schema';

commit;
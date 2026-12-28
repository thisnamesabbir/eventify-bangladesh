begin;

do $$
declare
  policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and (
        coalesce(qual, '') ilike '%post-attachments%'
        or coalesce(with_check, '') ilike '%post-attachments%'
        or coalesce(qual, '') ilike '%direct-message-uploads%'
        or coalesce(with_check, '') ilike '%direct-message-uploads%'
      )
  loop
    execute pg_catalog.format(
      'drop policy %I on %I.%I',
      policy_row.policyname,
      policy_row.schemaname,
      policy_row.tablename
    );
  end loop;
end;
$$;

notify pgrst, 'reload schema';

commit;

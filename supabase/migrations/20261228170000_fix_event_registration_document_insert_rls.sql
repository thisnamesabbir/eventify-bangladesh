drop policy if exists "Participants submit their own documents"
on public.event_registration_documents;

create policy "Participants submit their own documents"
on public.event_registration_documents
for insert to authenticated
with check (
  event_registration_documents.user_id = auth.uid()
  and event_registration_documents.storage_path ~ (
    '^' || event_registration_documents.event_id::text
    || '/' || event_registration_documents.user_id::text
    || '/' || event_registration_documents.document_key
    || '[.](pdf|jpg|png|webp)$'
  )
  and exists (
    select 1
    from public.events e
    where e.id = event_registration_documents.event_id
      and e.required_documents @> jsonb_build_array(
        jsonb_build_object('key', event_registration_documents.document_key)
      )
      and e.status in ('Published', 'Ongoing')
  )
  and exists (
    select 1
    from public.event_registrations r
    where r.event_id = event_registration_documents.event_id
      and r.user_id = auth.uid()
      and r.status in ('pending', 'confirmed')
  )
);

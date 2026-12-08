-- Privé-bucket voor aangeleverde facturen en bonnetjes.
-- Pad: '<administration_id>/<document_id>.<ext>'. Alleen PDF en gangbare
-- beeldformaten, maximaal 20 MB per bestand.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents', 'documents', false, 20971520,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp']
)
on conflict (id) do nothing;

create or replace function private.administration_from_path(p_name text)
returns uuid language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when invalid_text_representation then
  return null;
end $$;

grant execute on function private.administration_from_path(text) to authenticated, service_role;

create policy documents_bucket_select on storage.objects for select to authenticated
  using (
    bucket_id = 'documents'
    and (select private.can_access_administration(private.administration_from_path(name)))
  );

create policy documents_bucket_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and (select private.can_upload_to_administration(private.administration_from_path(name)))
  );

create policy documents_bucket_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'documents'
    and exists (
      select 1 from public.administrations a
      where a.id = private.administration_from_path(name)
        and (select private.is_office_user(a.office_id))
    )
  );

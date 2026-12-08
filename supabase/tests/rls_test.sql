-- RLS-tests per rol. Draai met scripts/test-db.sh (kale Postgres) of tegen een
-- lokale Supabase met psql. Elke mislukte controle stopt het script met een fout.

\set ON_ERROR_STOP 1
begin;

create schema test;
grant usage on schema test to anon, authenticated, service_role;

create function test.eq(actual bigint, expected bigint, label text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FOUT: % (verwacht %, kreeg %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

create function test.ok(cond boolean, label text) returns void
language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FOUT: %', label; end if;
  raise notice 'ok: %', label;
end $$;

create function test.throws(stmt text, label text) returns void
language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok: % (%)', label, sqlerrm;
    return;
  end;
  raise exception 'FOUT: % (geen fout opgetreden)', label;
end $$;

create function test.login(p_user uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true)
$$;

grant execute on all functions in schema test to anon, authenticated, service_role;

-- Testdata ----------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@finova.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'medewerker@finova.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'klant@bakkerij.test'),
  ('00000000-0000-0000-0000-0000000000a4', 'klant-zonder-adm@test'),
  ('00000000-0000-0000-0000-0000000000b1', 'admin@ander-kantoor.test');

insert into public.offices (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'Finova Partners'),
  ('10000000-0000-0000-0000-00000000000b', 'Ander kantoor');

insert into public.profiles (user_id, office_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'office_admin'),
  ('00000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'office_staff'),
  ('00000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'client'),
  ('00000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-00000000000a', 'client'),
  ('00000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'office_admin');

insert into public.administrations (id, office_id, name, package) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Bakkerij Jansen B.V.', 'exact'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Garage De Vries', 'afas'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'Klant van ander kantoor', 'exact');

insert into public.administration_members (administration_id, user_id) values
  ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a3');

insert into public.connections (administration_id, package, exact_division) values
  ('20000000-0000-0000-0000-0000000000a1', 'exact', 123456);

insert into public.ref_accounts (administration_id, code, description) values
  ('20000000-0000-0000-0000-0000000000a1', '4000', 'Inkoop grondstoffen');

insert into public.suppliers (id, administration_id, name, vat_number) values
  ('30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'Meelfabriek B.V.', 'NL001234567B01');

insert into public.documents (id, administration_id, source, storage_path, sha256, mime_type) values
  ('40000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'mail', 'x/a1.pdf', 'hash-a1', 'application/pdf'),
  ('40000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-0000000000a2', 'app', 'x/a2.pdf', 'hash-a2', 'application/pdf'),
  ('40000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b1', 'app', 'x/b1.pdf', 'hash-b1', 'application/pdf');

insert into public.bookings (document_id, supplier_id, invoice_number) values
  ('40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', 'F-2026-001');

-- Triggers -----------------------------------------------------------------
select test.ok(
  (select office_id from public.documents where id = '40000000-0000-0000-0000-0000000000a1')
    = '10000000-0000-0000-0000-00000000000a',
  'office_id wordt afgeleid van de administratie');
select test.ok(
  (select inbound_alias ~ '^bakkerij-jansen-b-v\.[0-9a-f]{4}$' from public.administrations
   where id = '20000000-0000-0000-0000-0000000000a1'),
  'aanleveralias wordt gegenereerd uit de naam');
select test.ok((select count(*) > 0 from public.audit_log), 'audit log vult bij nieuwe documenten');

-- Kantoorbeheerder Finova --------------------------------------------------
select test.login('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select test.eq((select count(*) from public.offices), 1, 'beheerder ziet alleen eigen kantoor');
select test.eq((select count(*) from public.administrations), 2, 'beheerder ziet beide administraties van Finova');
select test.eq((select count(*) from public.documents), 2, 'beheerder ziet documenten van eigen kantoor');
select test.eq((select count(*) from public.profiles), 4, 'beheerder ziet alle profielen van eigen kantoor');
select test.eq((select count(*) from public.connections), 1, 'beheerder ziet koppelingen');
select test.ok((select count(*) > 0 from public.audit_log), 'beheerder ziet audit log');
reset role;

-- Kantoormedewerker Finova -------------------------------------------------
select test.login('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select test.eq((select count(*) from public.administrations), 2, 'medewerker ziet administraties');
select test.eq((select count(*) from public.bookings), 1, 'medewerker ziet boekingen');
select test.eq((select count(*) from public.suppliers), 1, 'medewerker ziet leveranciers');
select test.eq((select count(*) from public.ref_accounts), 1, 'medewerker ziet grootboek');
select test.eq((select count(*) from public.audit_log), 0, 'medewerker ziet geen audit log');
with d as (delete from public.administrations returning 1)
  select test.eq((select count(*) from d), 0, 'medewerker kan geen administratie verwijderen');
with u as (update public.documents set status = 'to_review'
           where id = '40000000-0000-0000-0000-0000000000a1' returning 1)
  select test.eq((select count(*) from u), 1, 'medewerker kan documentstatus wijzigen');
with u as (update public.connections set status = 'connected' returning 1)
  select test.eq((select count(*) from u), 0, 'medewerker kan koppeling niet wijzigen');
reset role;

-- Klant van Bakkerij Jansen ------------------------------------------------
select test.login('00000000-0000-0000-0000-0000000000a3');
set local role authenticated;
select test.eq((select count(*) from public.offices), 1, 'klant ziet eigen kantoor');
select test.eq((select count(*) from public.administrations), 1, 'klant ziet alleen eigen administratie');
select test.eq((select count(*) from public.documents), 1, 'klant ziet alleen eigen documenten');
select test.eq((select count(*) from public.profiles), 1, 'klant ziet alleen eigen profiel');
select test.eq((select count(*) from public.suppliers), 0, 'klant ziet geen leveranciers');
select test.eq((select count(*) from public.supplier_rules), 0, 'klant ziet geen leveranciersgeheugen');
select test.eq((select count(*) from public.bookings), 0, 'klant ziet geen boekingen');
select test.eq((select count(*) from public.connections), 0, 'klant ziet geen koppelingen');
select test.eq((select count(*) from public.ref_accounts), 0, 'klant ziet geen grootboek');
select test.eq((select count(*) from public.extractions), 0, 'klant ziet geen herkenning');
select test.eq((select count(*) from public.audit_log), 0, 'klant ziet geen audit log');

insert into public.documents (administration_id, office_id, source, storage_path, sha256, mime_type, uploaded_by)
values ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000b',
        'app', 'x/nieuw.jpg', 'hash-nieuw', 'image/jpeg', '00000000-0000-0000-0000-0000000000a3');
select test.ok(
  (select office_id = '10000000-0000-0000-0000-00000000000a' from public.documents where sha256 = 'hash-nieuw'),
  'klant kan uploaden in eigen administratie en office_id niet vervalsen');

select test.throws($$
  insert into public.documents (administration_id, source, storage_path, sha256, mime_type, uploaded_by)
  values ('20000000-0000-0000-0000-0000000000a2', 'app', 'x/y.jpg', 'h2', 'image/jpeg',
          '00000000-0000-0000-0000-0000000000a3') $$,
  'klant kan niet uploaden in andere administratie');
select test.throws($$
  insert into public.documents (administration_id, source, storage_path, sha256, mime_type, uploaded_by, status)
  values ('20000000-0000-0000-0000-0000000000a1', 'app', 'x/z.jpg', 'h3', 'image/jpeg',
          '00000000-0000-0000-0000-0000000000a3', 'approved') $$,
  'klant kan geen goedgekeurd document aanmaken');
select test.throws($$
  insert into public.documents (administration_id, source, storage_path, sha256, mime_type, uploaded_by)
  values ('20000000-0000-0000-0000-0000000000a1', 'app', 'x/w.jpg', 'h4', 'image/jpeg',
          '00000000-0000-0000-0000-0000000000a1') $$,
  'klant kan niet uploaden namens een ander');

with u as (update public.documents set status = 'approved' returning 1)
  select test.eq((select count(*) from u), 0, 'klant kan documentstatus niet wijzigen');
with u as (update public.profiles set role = 'office_admin' returning 1)
  select test.eq((select count(*) from u), 0, 'klant kan eigen rol niet wijzigen');
select test.throws($$
  insert into public.administration_members (administration_id, user_id)
  values ('20000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3') $$,
  'klant kan zichzelf niet aan een administratie toevoegen');

-- Storage
insert into storage.objects (bucket_id, name)
values ('documents', '20000000-0000-0000-0000-0000000000a1/nieuw.jpg');
select test.ok(true, 'klant kan bestand opslaan in eigen administratiemap');
select test.throws($$
  insert into storage.objects (bucket_id, name)
  values ('documents', '20000000-0000-0000-0000-0000000000a2/stiekem.jpg') $$,
  'klant kan geen bestand opslaan in andere administratiemap');
select test.throws($$
  insert into storage.objects (bucket_id, name) values ('documents', 'geen-uuid/x.jpg') $$,
  'ongeldig pad wordt geweigerd');
reset role;

insert into storage.objects (bucket_id, name)
values ('documents', '20000000-0000-0000-0000-0000000000a2/van-kantoor.pdf');

select test.login('00000000-0000-0000-0000-0000000000a3');
set local role authenticated;
select test.eq((select count(*) from storage.objects), 1, 'klant ziet alleen bestanden van eigen administratie');
reset role;

-- Klant zonder administratie ----------------------------------------------
select test.login('00000000-0000-0000-0000-0000000000a4');
set local role authenticated;
select test.eq((select count(*) from public.administrations), 0, 'klant zonder lidmaatschap ziet geen administraties');
select test.eq((select count(*) from public.documents), 0, 'klant zonder lidmaatschap ziet geen documenten');
reset role;

-- Beheerder van een ander kantoor -----------------------------------------
select test.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select test.eq((select count(*) from public.administrations), 1, 'ander kantoor ziet alleen eigen administratie');
select test.eq((select count(*) from public.documents), 1, 'ander kantoor ziet geen documenten van Finova');
select test.eq((select count(*) from public.profiles), 1, 'ander kantoor ziet geen gebruikers van Finova');
select test.eq((select count(*) from storage.objects), 0, 'ander kantoor ziet geen bestanden van Finova');
select test.throws($$
  insert into public.profiles (user_id, office_id, role)
  values ('00000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-00000000000a', 'office_admin') $$,
  'ander kantoor kan geen gebruikers aan Finova toevoegen');
reset role;

-- Wachtrij (M1) --------------------------------------------------------------
select test.eq((select count(*) from public.jobs where type = 'extract'), 4,
  'elk nieuw document krijgt een herkenningstaak');

select test.login('00000000-0000-0000-0000-0000000000a3');
set local role authenticated;
select test.eq((select count(*) from public.jobs), 0, 'klant ziet de wachtrij niet');
select test.throws($$ select * from public.claim_jobs('extract', 5) $$, 'klant kan geen taken oppakken');
select test.throws($$ select * from public.administration_by_alias('x') $$, 'klant kan aliassen niet opzoeken');
reset role;

select test.login('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select test.eq((select count(*) from public.jobs), 0, 'kantoorbeheerder ziet de wachtrij niet direct');
reset role;

select set_config('request.jwt.claims', '', true);
set local role service_role;
select test.eq((select count(*) from public.claim_jobs('extract', 2)), 2, 'server pakt maximaal het gevraagde aantal taken');
select test.eq((select count(*) from public.claim_jobs('extract', 10)), 2, 'een opgepakte taak wordt niet nog eens uitgedeeld');
select public.finish_job((select min(id) from public.jobs), 'testfout');
select test.ok((select status = 'queued' and run_after > now() from public.jobs where id = (select min(id) from public.jobs)),
  'mislukte taak wordt later opnieuw ingepland');
select test.eq((select count(*) from public.administration_by_alias(
  (select inbound_alias from public.administrations where id = '20000000-0000-0000-0000-0000000000a1'))), 1,
  'server vindt administratie op aanleveralias');
reset role;

-- Anoniem ------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
set local role anon;
select test.throws($$ select count(*) from public.documents $$, 'anoniem heeft geen toegang tot documenten');
reset role;

rollback;
\echo 'Alle RLS-tests geslaagd.'

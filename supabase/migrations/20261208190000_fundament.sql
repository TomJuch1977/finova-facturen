-- M0 Fundament: kantoren, gebruikers, administraties, documenten en boekingen.
-- Multi-tenant: elk record hangt onder een kantoor (office_id). Row Level Security
-- zorgt dat gebruikers alleen gegevens van hun eigen kantoor zien, en klanten
-- alleen de administraties waar ze lid van zijn.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.user_role as enum ('office_admin', 'office_staff', 'client');
create type public.accounting_package as enum ('exact', 'afas');
create type public.document_source as enum ('app', 'mail', 'office_upload');
create type public.document_status as enum (
  'received',     -- ontvangen
  'extracting',   -- herkennen
  'to_review',    -- te controleren
  'approved',     -- goedgekeurd
  'posted',       -- geboekt
  'rejected',     -- afgewezen
  'duplicate',    -- dubbel
  'post_failed'   -- boekfout
);

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------

create table public.offices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kvk text,
  -- Domein voor de aanleveradressen, bijv. 'facturen.finovapartners.nl'.
  inbound_mail_domain text,
  created_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  role public.user_role not null,
  full_name text,
  created_at timestamptz not null default now()
);
create index on public.profiles (office_id);

create table public.administrations (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete cascade,
  name text not null,
  package public.accounting_package not null,
  -- Lokaal deel van het aanleveradres; uniek over alle kantoren.
  inbound_alias text not null unique,
  default_purchase_journal text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.administrations (office_id);

create table public.administration_members (
  administration_id uuid not null references public.administrations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  can_upload boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (administration_id, user_id)
);
create index on public.administration_members (user_id);

-- Koppeling met Exact Online of AFAS. Tokens staan in Supabase Vault;
-- hier staat alleen de verwijzing.
create table public.connections (
  id uuid primary key default gen_random_uuid(),
  administration_id uuid not null unique references public.administrations (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  package public.accounting_package not null,
  exact_division integer,             -- Exact: divisienummer
  afas_environment text,              -- AFAS: omgevingsnummer
  afas_administration_code text,      -- AFAS: administratie binnen de omgeving
  vault_secret_id uuid,
  token_expires_at timestamptz,
  status text not null default 'not_connected'
    check (status in ('not_connected', 'connected', 'expiring', 'error')),
  last_error text,
  updated_at timestamptz not null default now()
);

-- Referentiedata uit het boekhoudpakket (nachtelijk gesynchroniseerd).
create table public.ref_accounts (
  id uuid primary key default gen_random_uuid(),
  administration_id uuid not null references public.administrations (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  external_id text,
  code text not null,
  description text not null,
  active boolean not null default true,
  synced_at timestamptz not null default now(),
  unique (administration_id, code)
);

create table public.ref_vat_codes (
  id uuid primary key default gen_random_uuid(),
  administration_id uuid not null references public.administrations (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  external_id text,
  code text not null,
  description text not null,
  percentage numeric(5, 2),
  active boolean not null default true,
  synced_at timestamptz not null default now(),
  unique (administration_id, code)
);

create table public.ref_cost_centers (
  id uuid primary key default gen_random_uuid(),
  administration_id uuid not null references public.administrations (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  external_id text,
  code text not null,
  description text not null,
  active boolean not null default true,
  synced_at timestamptz not null default now(),
  unique (administration_id, code)
);

create table public.ref_journals (
  id uuid primary key default gen_random_uuid(),
  administration_id uuid not null references public.administrations (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  external_id text,
  code text not null,
  description text not null,
  journal_type text,
  active boolean not null default true,
  synced_at timestamptz not null default now(),
  unique (administration_id, code)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  administration_id uuid not null references public.administrations (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  external_id text,                   -- crediteur-ID/-nummer in het pakket
  name text not null,
  kvk text,
  vat_number text,
  iban text,
  created_at timestamptz not null default now(),
  unique (administration_id, external_id)
);
create index on public.suppliers (administration_id, vat_number);
create index on public.suppliers (administration_id, kvk);
create index on public.suppliers (administration_id, iban);
create index suppliers_name_trgm on public.suppliers using gin (name extensions.gin_trgm_ops);

-- Leveranciersgeheugen: hoe wordt een leverancier in deze administratie geboekt.
create table public.supplier_rules (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null unique references public.suppliers (id) on delete cascade,
  administration_id uuid not null references public.administrations (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  gl_account_code text,
  vat_code text,
  cost_center_code text,
  description_template text,
  times_used integer not null default 0,
  last_confirmed_at timestamptz,
  last_confirmed_by uuid references auth.users (id) on delete set null
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  administration_id uuid not null references public.administrations (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  source public.document_source not null,
  -- Pad in bucket 'documents': '<administration_id>/<document_id>.<ext>'
  storage_path text not null,
  sha256 text not null,
  mime_type text not null,
  original_filename text,
  mail_from text,
  mail_subject text,
  status public.document_status not null default 'received',
  uploaded_by uuid references auth.users (id) on delete set null,
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (administration_id, sha256)
);
create index on public.documents (office_id, status);

-- Ruwe uitkomst van de herkenning, onveranderd bewaard.
create table public.extractions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  model text not null,
  result jsonb not null,
  confidence jsonb,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now()
);
create index on public.extractions (document_id);

-- Boekingsvoorstel zoals het kantoor het goedkeurt.
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null unique references public.documents (id) on delete cascade,
  office_id uuid not null references public.offices (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete set null,
  invoice_number text,
  invoice_date date,
  due_date date,
  currency text not null default 'EUR',
  total_excl numeric(14, 2),
  total_vat numeric(14, 2),
  total_incl numeric(14, 2),
  vat_lines jsonb not null default '[]'::jsonb,
  booking_lines jsonb not null default '[]'::jsonb,
  description text,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  posted_at timestamptz,
  external_booking_id text,
  last_error text,
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  office_id uuid not null references public.offices (id) on delete cascade,
  actor uuid,
  action text not null,
  object_type text not null,
  object_id uuid not null,
  old_value jsonb,
  new_value jsonb,
  at timestamptz not null default now()
);
create index on public.audit_log (office_id, at desc);

-- ---------------------------------------------------------------------------
-- Hulpfuncties voor RLS (security definer, zodat ze zelf geen RLS raken)
-- ---------------------------------------------------------------------------

create or replace function private.current_office_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select office_id from public.profiles where user_id = auth.uid() $$;

create or replace function private.current_user_role()
returns public.user_role language sql stable security definer set search_path = ''
as $$ select role from public.profiles where user_id = auth.uid() $$;

create or replace function private.is_office_user(p_office_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid()
      and office_id = p_office_id
      and role in ('office_admin', 'office_staff')
  )
$$;

create or replace function private.is_office_admin(p_office_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid()
      and office_id = p_office_id
      and role = 'office_admin'
  )
$$;

-- Mag de huidige gebruiker deze administratie zien? Kantoormedewerkers van
-- hetzelfde kantoor altijd; klanten alleen als lid.
create or replace function private.can_access_administration(p_administration_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.administrations a
    where a.id = p_administration_id
      and (
        private.is_office_user(a.office_id)
        or exists (
          select 1 from public.administration_members m
          where m.administration_id = a.id and m.user_id = auth.uid()
        )
      )
  )
$$;

create or replace function private.can_upload_to_administration(p_administration_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.administrations a
    where a.id = p_administration_id
      and a.active
      and (
        private.is_office_user(a.office_id)
        or exists (
          select 1 from public.administration_members m
          where m.administration_id = a.id and m.user_id = auth.uid() and m.can_upload
        )
      )
  )
$$;

grant execute on all functions in schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- office_id altijd afleiden van de administratie, zodat een client die nooit
-- kan vervalsen.
create or replace function private.set_office_from_administration()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select office_id into strict new.office_id
  from public.administrations where id = new.administration_id;
  return new;
end $$;

create or replace function private.set_office_from_document()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select office_id into strict new.office_id
  from public.documents where id = new.document_id;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'administration_members', 'connections', 'ref_accounts', 'ref_vat_codes',
    'ref_cost_centers', 'ref_journals', 'suppliers', 'supplier_rules', 'documents'
  ] loop
    execute format(
      'create trigger set_office before insert or update of administration_id on public.%I
       for each row execute function private.set_office_from_administration()', t);
  end loop;
  foreach t in array array['extractions', 'bookings'] loop
    execute format(
      'create trigger set_office before insert or update of document_id on public.%I
       for each row execute function private.set_office_from_document()', t);
  end loop;
end $$;

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

create trigger touch before update on public.documents
  for each row execute function private.touch_updated_at();
create trigger touch before update on public.bookings
  for each row execute function private.touch_updated_at();
create trigger touch before update on public.connections
  for each row execute function private.touch_updated_at();

-- Aanleveralias: '<naam-slug>.<4 tekens>' als er geen is opgegeven.
create or replace function private.set_inbound_alias()
returns trigger language plpgsql set search_path = ''
as $$
declare slug text;
begin
  if new.inbound_alias is null or new.inbound_alias = '' then
    slug := trim(both '-' from regexp_replace(lower(new.name), '[^a-z0-9]+', '-', 'g'));
    slug := left(coalesce(nullif(slug, ''), 'administratie'), 40);
    new.inbound_alias := slug || '.' || substr(md5(gen_random_uuid()::text), 1, 4);
  end if;
  new.inbound_alias := lower(new.inbound_alias);
  return new;
end $$;

create trigger set_alias before insert on public.administrations
  for each row execute function private.set_inbound_alias();

-- Audit: elke wijziging van documentstatus en elke wijziging van een boeking.
create or replace function private.write_audit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'documents' and tg_op = 'UPDATE' then
    if (to_jsonb(old) ->> 'status') is not distinct from (to_jsonb(new) ->> 'status') then
      return new;
    end if;
  end if;
  insert into public.audit_log (office_id, actor, action, object_type, object_id, old_value, new_value)
  values (
    new.office_id,
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    new.id,
    case when tg_op = 'UPDATE' then to_jsonb(old) end,
    to_jsonb(new)
  );
  return new;
end $$;

create trigger audit after insert or update on public.documents
  for each row execute function private.write_audit();
create trigger audit after insert or update on public.bookings
  for each row execute function private.write_audit();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.offices enable row level security;
alter table public.profiles enable row level security;
alter table public.administrations enable row level security;
alter table public.administration_members enable row level security;
alter table public.connections enable row level security;
alter table public.ref_accounts enable row level security;
alter table public.ref_vat_codes enable row level security;
alter table public.ref_cost_centers enable row level security;
alter table public.ref_journals enable row level security;
alter table public.suppliers enable row level security;
alter table public.supplier_rules enable row level security;
alter table public.documents enable row level security;
alter table public.extractions enable row level security;
alter table public.bookings enable row level security;
alter table public.audit_log enable row level security;

-- Kantoren: iedereen ziet het eigen kantoor; alleen de beheerder wijzigt.
create policy offices_select on public.offices for select to authenticated
  using (id = (select private.current_office_id()));
create policy offices_update on public.offices for update to authenticated
  using ((select private.is_office_admin(id)))
  with check ((select private.is_office_admin(id)));

-- Profielen: eigen profiel, of alle profielen van het kantoor voor kantoorgebruikers.
-- Alleen de kantoorbeheerder maakt gebruikers aan of wijzigt rollen.
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_office_user(office_id)));
create policy profiles_insert on public.profiles for insert to authenticated
  with check ((select private.is_office_admin(office_id)));
create policy profiles_update on public.profiles for update to authenticated
  using ((select private.is_office_admin(office_id)))
  with check ((select private.is_office_admin(office_id)));
create policy profiles_delete on public.profiles for delete to authenticated
  using ((select private.is_office_admin(office_id)) and user_id <> (select auth.uid()));

-- Administraties
create policy administrations_select on public.administrations for select to authenticated
  using ((select private.can_access_administration(id)));
create policy administrations_insert on public.administrations for insert to authenticated
  with check ((select private.is_office_user(office_id)));
create policy administrations_update on public.administrations for update to authenticated
  using ((select private.is_office_user(office_id)))
  with check ((select private.is_office_user(office_id)));
create policy administrations_delete on public.administrations for delete to authenticated
  using ((select private.is_office_admin(office_id)));

-- Leden van een administratie
create policy members_select on public.administration_members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_office_user(office_id)));
create policy members_write on public.administration_members for all to authenticated
  using ((select private.is_office_user(office_id)))
  with check ((select private.is_office_user(office_id)));

-- Koppelingen: alleen kantoor; schrijven door beheerder (tokens via service role).
create policy connections_select on public.connections for select to authenticated
  using ((select private.is_office_user(office_id)));
create policy connections_write on public.connections for all to authenticated
  using ((select private.is_office_admin(office_id)))
  with check ((select private.is_office_admin(office_id)));

-- Referentiedata: lezen door kantoor; schrijven alleen door de sync (service role).
create policy ref_accounts_select on public.ref_accounts for select to authenticated
  using ((select private.is_office_user(office_id)));
create policy ref_vat_codes_select on public.ref_vat_codes for select to authenticated
  using ((select private.is_office_user(office_id)));
create policy ref_cost_centers_select on public.ref_cost_centers for select to authenticated
  using ((select private.is_office_user(office_id)));
create policy ref_journals_select on public.ref_journals for select to authenticated
  using ((select private.is_office_user(office_id)));

-- Leveranciers en leveranciersgeheugen: alleen kantoor.
create policy suppliers_all on public.suppliers for all to authenticated
  using ((select private.is_office_user(office_id)))
  with check ((select private.is_office_user(office_id)));
create policy supplier_rules_all on public.supplier_rules for all to authenticated
  using ((select private.is_office_user(office_id)))
  with check ((select private.is_office_user(office_id)));

-- Documenten: klanten zien en uploaden stukken van hun eigen administraties;
-- alleen het kantoor wijzigt status of verwijdert.
create policy documents_select on public.documents for select to authenticated
  using ((select private.can_access_administration(administration_id)));
create policy documents_insert on public.documents for insert to authenticated
  with check (
    (select private.can_upload_to_administration(administration_id))
    and uploaded_by = (select auth.uid())
    and status = 'received'
  );
create policy documents_update on public.documents for update to authenticated
  using ((select private.is_office_user(office_id)))
  with check ((select private.is_office_user(office_id)));
create policy documents_delete on public.documents for delete to authenticated
  using ((select private.is_office_user(office_id)));

-- Herkenning: lezen door kantoor; schrijven door de worker (service role).
create policy extractions_select on public.extractions for select to authenticated
  using ((select private.is_office_user(office_id)));

-- Boekingen: alleen kantoor.
create policy bookings_all on public.bookings for all to authenticated
  using ((select private.is_office_user(office_id)))
  with check ((select private.is_office_user(office_id)));

-- Audit log: alleen lezen, door de kantoorbeheerder.
create policy audit_select on public.audit_log for select to authenticated
  using ((select private.is_office_admin(office_id)));

-- Anonieme gebruikers krijgen nergens toegang.
revoke all on all tables in schema public from anon;

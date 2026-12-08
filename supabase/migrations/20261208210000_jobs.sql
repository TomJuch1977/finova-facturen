-- M1: wachtrij voor achtergrondwerk (herkennen, later boeken en synchroniseren).
-- Bewust een gewone tabel in plaats van pgmq, zodat hij ook in de lokale tests
-- draait. Alleen de server (service role) leest en schrijft hier.

create type public.job_type as enum ('extract', 'post', 'sync');
create type public.job_status as enum ('queued', 'running', 'done', 'failed');

create table public.jobs (
  id bigint generated always as identity primary key,
  office_id uuid not null references public.offices (id) on delete cascade,
  type public.job_type not null,
  document_id uuid references public.documents (id) on delete cascade,
  status public.job_status not null default 'queued',
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  run_after timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jobs_pick on public.jobs (status, run_after) where status = 'queued';
create unique index jobs_one_open_per_document on public.jobs (type, document_id)
  where status in ('queued', 'running');

alter table public.jobs enable row level security;
-- Geen policies: gebruikers zien de wachtrij niet. Het kantoor ziet de status via documents.

create trigger touch before update on public.jobs
  for each row execute function private.touch_updated_at();

-- Elk nieuw document krijgt automatisch een herkenningstaak.
create or replace function private.enqueue_extract()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'received' then
    insert into public.jobs (office_id, type, document_id)
    values (new.office_id, 'extract', new.id)
    on conflict do nothing;
  end if;
  return new;
end $$;

create trigger enqueue_extract after insert on public.documents
  for each row execute function private.enqueue_extract();

-- Pakt maximaal p_limit taken op, veilig bij meerdere gelijktijdige workers.
create or replace function public.claim_jobs(p_type public.job_type, p_limit integer default 5)
returns setof public.jobs language plpgsql security definer set search_path = ''
as $$
begin
  return query
  update public.jobs j
     set status = 'running', attempts = j.attempts + 1
   where j.id in (
     select id from public.jobs
      where status = 'queued' and type = p_type and run_after <= now()
      order by run_after
      limit p_limit
      for update skip locked
   )
  returning j.*;
end $$;

-- Taak afronden; bij een fout opnieuw inplannen met oplopende wachttijd.
create or replace function public.finish_job(p_id bigint, p_error text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_error is null then
    update public.jobs set status = 'done', last_error = null where id = p_id;
  else
    update public.jobs
       set status = case when attempts >= max_attempts then 'failed'::public.job_status
                         else 'queued'::public.job_status end,
           last_error = p_error,
           run_after = now() + make_interval(mins => power(2, attempts)::int)
     where id = p_id;
  end if;
end $$;

revoke all on function public.claim_jobs(public.job_type, integer) from public, anon, authenticated;
revoke all on function public.finish_job(bigint, text) from public, anon, authenticated;
grant execute on function public.claim_jobs(public.job_type, integer) to service_role;
grant execute on function public.finish_job(bigint, text) to service_role;

-- Opzoeken van een administratie op aanleveralias (voor mail-inbound, service role).
create or replace function public.administration_by_alias(p_alias text)
returns table (id uuid, office_id uuid, active boolean)
language sql stable security definer set search_path = ''
as $$ select id, office_id, active from public.administrations where inbound_alias = lower(p_alias) $$;

revoke all on function public.administration_by_alias(text) from public, anon, authenticated;
grant execute on function public.administration_by_alias(text) to service_role;

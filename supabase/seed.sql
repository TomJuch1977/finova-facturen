-- Startgegevens voor lokale ontwikkeling (supabase db reset).
insert into public.offices (id, name, inbound_mail_domain)
values ('10000000-0000-0000-0000-00000000000a', 'Finova Partners', 'facturen.finovapartners.nl')
on conflict (id) do nothing;

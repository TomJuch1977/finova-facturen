# Finova Facturen

App waarmee klanten van Finova Partners facturen en bonnetjes aanleveren (foto, upload of mail).
De app herkent de gegevens, onthoudt per leverancier hoe er geboekt wordt, het kantoor keurt goed
in een werkvoorraad, en de boeking gaat met PDF naar Exact Online of AFAS Profit.

Bouwplan: https://claude.ai/artifact/9A1jNawqqiDqLPARAC6iY4

## Stand

- **M0 Fundament** (deze versie): datamodel, Row Level Security per rol, opslagbucket,
  inloggen met e-maillink, startpagina's voor kantoor en klant.
- M1 Aanleveren en herkennen, M2 Werkvoorraad en Exact, M3 AFAS: volgen.

## Techniek

- Next.js 16 (App Router, TypeScript, Tailwind) als PWA
- Supabase (Postgres, Auth, Storage) in de EU-regio
- Migraties in `supabase/migrations`, RLS-tests in `supabase/tests`

## Rollen

| Rol | Ziet | Mag |
| --- | --- | --- |
| `office_admin` | alles van het eigen kantoor, inclusief audit log | gebruikers, koppelingen en administraties beheren |
| `office_staff` | alles van het eigen kantoor behalve audit log | documenten beoordelen, boekingen en leveranciers beheren |
| `client` | alleen de eigen administraties en eigen documenten | documenten aanleveren |

## Lokaal draaien

```bash
cp .env.example .env.local      # vul Supabase-URL en publishable key in
npm install
npm run dev
```

Database-tests zonder Docker (Postgres 16+ nodig):

```bash
scripts/test-db.sh
```

Met de Supabase CLI kan het ook volledig lokaal: `npx supabase start` en daarna
`npx supabase db reset`.

## Eerste kantoorbeheerder aanmaken

Gebruikers loggen alleen in als ze zijn uitgenodigd. Na het toepassen van de migraties:

1. Nodig de gebruiker uit in het Supabase-dashboard (Authentication > Users > Invite).
2. Koppel het account aan het kantoor in de SQL-editor:

```sql
insert into public.profiles (user_id, office_id, role, full_name)
select id, (select id from public.offices where name = 'Finova Partners'), 'office_admin', 'Naam'
from auth.users where email = 'naam@finovapartners.nl';
```

# Finova Facturen

App waarmee klanten van Finova Partners facturen en bonnetjes aanleveren (foto, upload of mail).
De app herkent de gegevens, onthoudt per leverancier hoe er geboekt wordt, het kantoor keurt goed
in een werkvoorraad, en de boeking gaat met PDF naar Exact Online of AFAS Profit.

Bouwplan: https://claude.ai/artifact/9A1jNawqqiDqLPARAC6iY4

## Stand

- **M0 Fundament** (deze versie): datamodel, Row Level Security per rol, opslagbucket,
  inloggen met e-mail en wachtwoord (met wachtwoord vergeten), startpagina's voor kantoor en klant.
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

Gebruikers loggen in met e-mail en wachtwoord en kunnen zich niet zelf registreren.
Zet in het Supabase-dashboard onder Authentication > Sign In / Providers "Allow new users to sign up" uit,
en voeg `https://<app-domein>/auth/callback` toe aan de Redirect URLs. Daarna:

1. Nodig de gebruiker uit (Authentication > Users > Invite) met als redirect
   `https://<app-domein>/auth/callback?next=/wachtwoord-instellen`; de gebruiker kiest dan zelf een wachtwoord.
2. Koppel het account aan het kantoor in de SQL-editor:

```sql
insert into public.profiles (user_id, office_id, role, full_name)
select id, (select id from public.offices where name = 'Finova Partners'), 'office_admin', 'Naam'
from auth.users where email = 'naam@finovapartners.nl';
```

## M1: aanleveren en herkennen

- Klanten kiezen op `/aanleveren` een administratie en maken een foto of kiezen een PDF. Foto's worden in de browser verkleind; dubbele bestanden worden herkend op sha256.
- Elk nieuw document krijgt automatisch een taak in `jobs`. `/api/jobs` (cron, `Authorization: Bearer $CRON_SECRET`) en de upload zelf laten de wachtrij draaien.
- Herkenning: Claude leest kopvelden en btw-regels uit (model via `CLAUDE_EXTRACTION_MODEL`). Daarna controleert de code totalen, btw-tarieven, datums, IBAN (mod-97) en btw-nummer, zoekt de leverancier op btw-nummer, KvK, IBAN of naam en zet een boekingsvoorstel klaar (status `to_review`).
- Mail: Postmark inbound stuurt naar `/api/inbound/postmark` (basic auth). Het adres `<alias>@$INBOUND_MAIL_DOMAIN` bepaalt de administratie; elke PDF of foto wordt een document.
- Tests: `npm test` (unit), `scripts/test-db.sh` (RLS en wachtrij).

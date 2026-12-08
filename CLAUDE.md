# Finova Facturen

Lees ook `AGENTS.md` (Next.js 16 wijkt af van oudere versies; docs staan in `node_modules/next/dist/docs/`).

- UI-teksten in het Nederlands; code, tabellen en kolommen in het Engels.
- Elke tabel heeft RLS en een `office_id`; die wordt door triggers afgeleid, nooit door de client gezet.
- Nieuwe tabel of policy: voeg controles toe aan `supabase/tests/rls_test.sql` en draai `scripts/test-db.sh`.
- Migraties nooit aanpassen nadat ze op een echt Supabase-project zijn toegepast; maak een nieuwe.
- Pagina's die data ophalen: de data-component in `<Suspense>` zetten (Cache Components staat aan).
- Tokens van Exact en AFAS alleen in Supabase Vault, nooit in tabellen, logs of de browser.

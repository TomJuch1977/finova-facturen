#!/usr/bin/env bash
# Draait alle migraties en RLS-tests op een tijdelijke, kale Postgres (16+).
# Gebruik: scripts/test-db.sh            (start zelf een tijdelijke database)
#          DATABASE_URL=... scripts/test-db.sh   (gebruikt een lege bestaande database)
set -euo pipefail
cd "$(dirname "$0")/.."

run_all() {
  local url="$1"
  psql "$url" -q -v ON_ERROR_STOP=1 -f supabase/tests/stub_supabase.sql
  for f in supabase/migrations/*.sql; do
    echo "migratie: $f"
    psql "$url" -q -v ON_ERROR_STOP=1 -f "$f"
  done
  psql "$url" -qtA -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql 2>&1 | sed "s/^psql:[^ ]* NOTICE:  /  /" | grep -v "^$"
}

if [[ -n "${DATABASE_URL:-}" ]]; then
  run_all "$DATABASE_URL"
  exit 0
fi

PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
cleanup() { "$PG_BIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
"$PG_BIN/initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
"$PG_BIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
run_all "postgresql://postgres@/postgres?host=$TMP&port=$PORT"

#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
if command -v pg_config >/dev/null 2>&1; then
  export PATH="$(pg_config --bindir):$PATH"
fi

db_port=${VAYUTHON_TEST_PGPORT:-55432}
if [[ ! "$db_port" =~ ^[1-9][0-9]{0,4}$ ]] || (( db_port > 65535 )); then
  echo "VAYUTHON_TEST_PGPORT must be between 1 and 65535" >&2
  exit 2
fi
db_dir=$(mktemp -d /tmp/vayuthon-test-db.XXXXXX)
db_started=false

cleanup() {
  if [[ "$db_started" == true ]]; then
    pg_ctl -D "$db_dir/data" -m fast -w stop
  fi
  rm -rf -- "$db_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Tests use /tmp as their socket directory. Use a dedicated port and no TCP listener.
initdb -D "$db_dir/data" --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$db_dir/data" -l "$db_dir/postgres.log" \
  -o "-h '' -k /tmp -p $db_port -c unix_socket_permissions=0700" -w start
db_started=true
export PGPORT="$db_port"
export CONDUCT_TEST_PGPORT="$db_port"
export PGUSER="$(id -un)"
unset PGDATABASE PGSERVICE PGSERVICEFILE

psql -X -h /tmp -d postgres -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
SQL

pnpm test:db

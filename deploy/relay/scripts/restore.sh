#!/usr/bin/env bash
set -euo pipefail

[[ $# -eq 1 ]] || { echo "usage: $0 /absolute/path/unsigned-relay-TIMESTAMP.tar.gz" >&2; exit 2; }
ARCHIVE="$(readlink -f "$1")"
[[ -f "$ARCHIVE" ]] || { echo "backup not found: $ARCHIVE" >&2; exit 1; }
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[[ -f "$ROOT_DIR/.env" ]] || { echo "missing current deployment environment: $ROOT_DIR/.env" >&2; exit 1; }
stage_dir="$(mktemp -d "$ROOT_DIR/backups/.restore.XXXXXX")"
trap 'rm -rf -- "$stage_dir"' EXIT
tar -tzf "$ARCHIVE" | grep -Eq '(^|/)new-api.db$'
tar -xzf "$ARCHIVE" -C "$stage_dir" --no-same-owner
(cd "$stage_dir" && sha256sum -c SHA256SUMS)
set -a
source "$ROOT_DIR/.env"
set +a
cd "$ROOT_DIR"

current_newapi_domain="$NEWAPI_DOMAIN"
current_public_ipv4="$(curl -4fsS --max-time 10 https://api.ipify.org)"
current_newapi_legacy_domain="${NEWAPI_LEGACY_DOMAIN:-newapi.${current_public_ipv4//./-}.sslip.io}"
current_newapi_www_domain="${NEWAPI_WWW_DOMAIN:-www.$NEWAPI_DOMAIN}"
current_sub2api_domain="$SUB2API_DOMAIN"
current_acme_email="$ACME_EMAIL"
"$ROOT_DIR/scripts/backup.sh" >/dev/null
docker compose stop caddy new-api sub2api redis

# Restore application secrets while keeping this server's public endpoints.
set -a
source "$stage_dir/relay.env"
set +a
NEWAPI_DOMAIN="$current_newapi_domain"
NEWAPI_LEGACY_DOMAIN="$current_newapi_legacy_domain"
NEWAPI_WWW_DOMAIN="$current_newapi_www_domain"
SUB2API_DOMAIN="$current_sub2api_domain"
ACME_EMAIL="$current_acme_email"
env_file="$(mktemp "$ROOT_DIR/.env.restore.XXXXXX")"
chmod 0600 "$env_file"
{
  printf 'COMPOSE_PROJECT_NAME=%s\n' "${COMPOSE_PROJECT_NAME:-unsigned-relay}"
  printf 'NEWAPI_DOMAIN=%s\n' "$NEWAPI_DOMAIN"
  printf 'NEWAPI_LEGACY_DOMAIN=%s\n' "$NEWAPI_LEGACY_DOMAIN"
  printf 'NEWAPI_WWW_DOMAIN=%s\n' "$NEWAPI_WWW_DOMAIN"
  printf 'SUB2API_DOMAIN=%s\n' "$SUB2API_DOMAIN"
  printf 'ACME_EMAIL=%s\n' "$ACME_EMAIL"
  printf 'NEWAPI_ADMIN_USERNAME=%s\n' "$NEWAPI_ADMIN_USERNAME"
  printf 'NEWAPI_ADMIN_PASSWORD=%s\n' "$NEWAPI_ADMIN_PASSWORD"
  printf 'NEWAPI_SESSION_SECRET=%s\n' "$NEWAPI_SESSION_SECRET"
  printf 'NEWAPI_CRYPTO_SECRET=%s\n' "$NEWAPI_CRYPTO_SECRET"
  printf 'SUB2API_ADMIN_EMAIL=%s\n' "$SUB2API_ADMIN_EMAIL"
  printf 'SUB2API_ADMIN_PASSWORD=%s\n' "$SUB2API_ADMIN_PASSWORD"
  printf 'SUB2API_JWT_SECRET=%s\n' "$SUB2API_JWT_SECRET"
  printf 'SUB2API_TOTP_KEY=%s\n' "$SUB2API_TOTP_KEY"
  printf 'POSTGRES_PASSWORD=%s\n' "$POSTGRES_PASSWORD"
  printf 'REDIS_PASSWORD=%s\n' "$REDIS_PASSWORD"
  printf 'BACKUP_RETENTION_DAYS=%s\n' "${BACKUP_RETENTION_DAYS:-14}"
} >"$env_file"
mv -- "$env_file" "$ROOT_DIR/.env"
chmod 0600 "$ROOT_DIR/.env"

install -m 0640 "$stage_dir/new-api.db" "$ROOT_DIR/runtime/new-api-data/new-api.db"
sqlite3 "$ROOT_DIR/runtime/new-api-data/new-api.db" "PRAGMA busy_timeout=30000; DELETE FROM options WHERE key='HomePageContent' AND value='充值网站：https://pay.ldxp.cn/shop/RVIZBFKV'; DELETE FROM options WHERE key='DocsLink'; INSERT INTO options(key,value) VALUES('ServerAddress','https://$NEWAPI_DOMAIN'),('SystemName','unsigned 中转站'),('Logo','https://$NEWAPI_DOMAIN/theme/logo-mark.png?v=unassigned-20260812'),('HeaderNavModules','{\"home\":true,\"console\":true,\"pricing\":{\"enabled\":true,\"requireAuth\":false},\"rankings\":{\"enabled\":false,\"requireAuth\":false},\"docs\":true,\"about\":false}'),('general_setting.docs_link','https://$NEWAPI_DOMAIN/docs'),('TopUpLink','https://pay.ldxp.cn/shop/RVIZBFKV') ON CONFLICT(key) DO UPDATE SET value=excluded.value;"
find "$ROOT_DIR/runtime/sub2api-data" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
tar -xzf "$stage_dir/sub2api-data.tar.gz" -C "$ROOT_DIR/runtime/sub2api-data"
find "$ROOT_DIR/runtime/redis-data" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
install -m 0600 "$stage_dir/redis.rdb" "$ROOT_DIR/runtime/redis-data/dump.rdb"
chown 999:999 "$ROOT_DIR/runtime/redis-data/dump.rdb"
docker compose exec -T postgres dropdb -U sub2api --force --if-exists sub2api
docker compose exec -T postgres createdb -U sub2api sub2api
docker compose exec -T postgres pg_restore -U sub2api -d sub2api --no-owner --no-privileges <"$stage_dir/sub2api.dump"
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U sub2api -d sub2api \
  -v "postgres_password=$POSTGRES_PASSWORD" \
  -v "api_base_url=https://$SUB2API_DOMAIN" \
  -v "frontend_url=https://$SUB2API_DOMAIN" <<'SQL'
ALTER ROLE sub2api WITH PASSWORD :'postgres_password';
INSERT INTO settings (key, value, updated_at)
VALUES
  ('api_base_url', :'api_base_url', NOW()),
  ('frontend_url', :'frontend_url', NOW())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
SQL
"$ROOT_DIR/scripts/reconcile-newapi-routes.sh"
docker compose up -d --remove-orphans
"$ROOT_DIR/scripts/health.sh"

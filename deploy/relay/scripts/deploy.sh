#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR=/opt/unsigned-relay
PUBLIC_IPV4="${PUBLIC_IPV4:-$(curl -4fsS --max-time 10 https://api.ipify.org)}"
DOMAIN_IP="${PUBLIC_IPV4//./-}"

for command_name in docker openssl curl sqlite3; do
  command -v "$command_name" >/dev/null || { echo "missing required command: $command_name" >&2; exit 1; }
done
docker compose version >/dev/null

install -d -m 0750 "$TARGET_DIR" "$TARGET_DIR/scripts" "$TARGET_DIR/theme" "$TARGET_DIR/runtime/new-api-data" \
  "$TARGET_DIR/runtime/new-api-logs" "$TARGET_DIR/runtime/sub2api-data" \
  "$TARGET_DIR/runtime/postgres-data" "$TARGET_DIR/runtime/redis-data" \
  "$TARGET_DIR/runtime/caddy-data" "$TARGET_DIR/runtime/caddy-config" "$TARGET_DIR/backups"
install -m 0644 "$SOURCE_DIR/compose.yml" "$TARGET_DIR/compose.yml"
install -m 0644 "$SOURCE_DIR/Caddyfile" "$TARGET_DIR/Caddyfile"
install -m 0750 "$SOURCE_DIR/scripts/health.sh" "$TARGET_DIR/scripts/health.sh"
install -m 0750 "$SOURCE_DIR/scripts/backup.sh" "$TARGET_DIR/scripts/backup.sh"
install -m 0750 "$SOURCE_DIR/scripts/restore.sh" "$TARGET_DIR/scripts/restore.sh"
install -m 0750 "$SOURCE_DIR/scripts/reconcile-newapi-routes.sh" "$TARGET_DIR/scripts/reconcile-newapi-routes.sh"
cp -a "$SOURCE_DIR/theme/." "$TARGET_DIR/theme/"

if [[ ! -f "$TARGET_DIR/.env" ]]; then
  umask 077
  cat >"$TARGET_DIR/.env" <<EOF
COMPOSE_PROJECT_NAME=unsigned-relay
NEWAPI_DOMAIN=unassigned.top
NEWAPI_LEGACY_DOMAIN=newapi.${DOMAIN_IP}.sslip.io
NEWAPI_WWW_DOMAIN=www.unassigned.top
SUB2API_DOMAIN=sub2api.${DOMAIN_IP}.sslip.io
ACME_EMAIL=admin@unassigned.top
NEWAPI_ADMIN_USERNAME=admin
NEWAPI_ADMIN_PASSWORD=$(openssl rand -hex 18)
NEWAPI_SESSION_SECRET=$(openssl rand -hex 32)
NEWAPI_CRYPTO_SECRET=$(openssl rand -hex 32)
SUB2API_ADMIN_EMAIL=admin@${DOMAIN_IP}.sslip.io
SUB2API_ADMIN_PASSWORD=$(openssl rand -hex 18)
SUB2API_JWT_SECRET=$(openssl rand -hex 32)
SUB2API_TOTP_KEY=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 32)
REDIS_PASSWORD=$(openssl rand -hex 32)
BACKUP_RETENTION_DAYS=14
EOF
fi
chmod 0600 "$TARGET_DIR/.env"
grep -q '^NEWAPI_LEGACY_DOMAIN=' "$TARGET_DIR/.env" || printf 'NEWAPI_LEGACY_DOMAIN=newapi.%s.sslip.io\n' "$DOMAIN_IP" >>"$TARGET_DIR/.env"
grep -q '^NEWAPI_WWW_DOMAIN=' "$TARGET_DIR/.env" || printf 'NEWAPI_WWW_DOMAIN=www.%s\n' "$(sed -n 's/^NEWAPI_DOMAIN=//p' "$TARGET_DIR/.env")" >>"$TARGET_DIR/.env"

set -a
source "$TARGET_DIR/.env"
set +a
export NEWAPI_LEGACY_DOMAIN="${NEWAPI_LEGACY_DOMAIN:-newapi.${DOMAIN_IP}.sslip.io}"
export NEWAPI_WWW_DOMAIN="${NEWAPI_WWW_DOMAIN:-www.$NEWAPI_DOMAIN}"
for secret_name in NEWAPI_ADMIN_PASSWORD NEWAPI_SESSION_SECRET NEWAPI_CRYPTO_SECRET SUB2API_ADMIN_PASSWORD SUB2API_JWT_SECRET SUB2API_TOTP_KEY POSTGRES_PASSWORD REDIS_PASSWORD; do
  secret_value="${!secret_name:-}"
  [[ -n "$secret_value" && "$secret_value" != change_me ]] || { echo "invalid $secret_name in $TARGET_DIR/.env" >&2; exit 1; }
done
for domain_name in "$NEWAPI_DOMAIN" "$NEWAPI_LEGACY_DOMAIN" "$NEWAPI_WWW_DOMAIN" "$SUB2API_DOMAIN"; do
  [[ "$domain_name" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "invalid relay domain: $domain_name" >&2; exit 1; }
done

cd "$TARGET_DIR"
docker compose config --quiet
COMPOSE_PROGRESS=quiet docker compose pull
COMPOSE_PROGRESS=quiet docker compose up -d --remove-orphans

for container_name in unsigned-postgres unsigned-redis unsigned-new-api unsigned-sub2api; do
  for _ in $(seq 1 60); do
    [[ "$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_name" 2>/dev/null || true)" == healthy ]] && break
    sleep 2
  done
  [[ "$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_name")" == healthy ]] || {
    docker compose logs --tail 100 "${container_name#unsigned-}" >&2 || true
    echo "container did not become healthy: $container_name" >&2
    exit 1
  }
done

setup_status="$(docker exec unsigned-new-api wget -qO- http://127.0.0.1:3000/api/setup)"
if ! grep -Eq '"status"[[:space:]]*:[[:space:]]*true' <<<"$setup_status"; then
  setup_payload="$(printf '{"username":"%s","password":"%s","confirmPassword":"%s","SelfUseModeEnabled":false,"DemoSiteEnabled":false}' "$NEWAPI_ADMIN_USERNAME" "$NEWAPI_ADMIN_PASSWORD" "$NEWAPI_ADMIN_PASSWORD")"
  setup_response="$(printf '%s' "$setup_payload" | docker exec -i unsigned-new-api sh -c 'payload=$(cat); wget -qO- --header="Content-Type: application/json" --post-data="$payload" http://127.0.0.1:3000/api/setup')"
  grep -Eq '"success"[[:space:]]*:[[:space:]]*true' <<<"$setup_response" || { echo "New API initialization failed: $setup_response" >&2; exit 1; }
fi

# Persist public origins used by callbacks, generated links, and client imports.
# Remove only the known bad override that replaced the entire home page with one link.
sqlite3 "$TARGET_DIR/runtime/new-api-data/new-api.db" "PRAGMA busy_timeout=30000; DELETE FROM options WHERE key='HomePageContent' AND value='充值网站：https://pay.ldxp.cn/shop/RVIZBFKV'; DELETE FROM options WHERE key='DocsLink'; INSERT INTO options(key,value) VALUES('ServerAddress','https://$NEWAPI_DOMAIN'),('SystemName','unsigned 中转站'),('Logo','https://$NEWAPI_DOMAIN/theme/logo-mark.png?v=unassigned-20260812'),('HeaderNavModules','{\"home\":true,\"console\":true,\"pricing\":{\"enabled\":true,\"requireAuth\":false},\"rankings\":{\"enabled\":false,\"requireAuth\":false},\"docs\":true,\"about\":false}'),('general_setting.docs_link','https://$NEWAPI_DOMAIN/docs'),('TopUpLink','https://pay.ldxp.cn/shop/RVIZBFKV') ON CONFLICT(key) DO UPDATE SET value=excluded.value;"
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U sub2api -d sub2api \
  -v "api_base_url=https://$SUB2API_DOMAIN" \
  -v "frontend_url=https://$SUB2API_DOMAIN" <<'SQL'
INSERT INTO settings (key, value, updated_at)
VALUES
  ('api_base_url', :'api_base_url', NOW()),
  ('frontend_url', :'frontend_url', NOW())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
SQL
"$TARGET_DIR/scripts/reconcile-newapi-routes.sh"
docker compose restart new-api sub2api >/dev/null
for container_name in unsigned-new-api unsigned-sub2api; do
  for _ in $(seq 1 60); do
    [[ "$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_name" 2>/dev/null || true)" == healthy ]] && break
    sleep 2
  done
  [[ "$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_name")" == healthy ]] || {
    docker compose logs --tail 100 "${container_name#unsigned-}" >&2 || true
    echo "container did not become healthy after public-origin update: $container_name" >&2
    exit 1
  }
done

install -m 0644 "$SOURCE_DIR/systemd/unsigned-relay.service" /etc/systemd/system/unsigned-relay.service
install -m 0644 "$SOURCE_DIR/systemd/unsigned-relay-backup.service" /etc/systemd/system/unsigned-relay-backup.service
install -m 0644 "$SOURCE_DIR/systemd/unsigned-relay-backup.timer" /etc/systemd/system/unsigned-relay-backup.timer
systemctl daemon-reload
systemctl enable unsigned-relay.service unsigned-relay-backup.timer >/dev/null
systemctl start unsigned-relay.service unsigned-relay-backup.timer

"$TARGET_DIR/scripts/health.sh"
printf 'Deployment complete. Credentials: %s/.env\n' "$TARGET_DIR"

#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
set -a
source "$ROOT_DIR/.env"
set +a
cd "$ROOT_DIR"

for container_name in unsigned-caddy unsigned-new-api unsigned-sub2api unsigned-postgres unsigned-redis; do
  state="$(docker inspect --format '{{.State.Status}}' "$container_name" 2>/dev/null || true)"
  [[ "$state" == running ]] || { echo "not running: $container_name" >&2; exit 1; }
  health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container_name" 2>/dev/null || true)"
  [[ "$health" == healthy || ( "$container_name" == unsigned-caddy && "$health" == none ) ]] || {
    echo "not healthy: $container_name ($health)" >&2
    exit 1
  }
done

newapi_status="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/api/status")"
grep -Eq '"success"[[:space:]]*:[[:space:]]*true' <<<"$newapi_status" || { echo "New API status response is invalid" >&2; exit 1; }
grep -Fq "\"server_address\":\"https://$NEWAPI_DOMAIN\"" <<<"$newapi_status" || { echo "New API public address is invalid" >&2; exit 1; }
grep -Eq '"system_name"[[:space:]]*:[[:space:]]*"[^"]+"' <<<"$newapi_status" || { echo "New API brand name is invalid" >&2; exit 1; }
grep -Fq "\"docs_link\":\"https://$NEWAPI_DOMAIN/docs\"" <<<"$newapi_status" || { echo "New API docs link is invalid" >&2; exit 1; }
grep -Fq "\"logo\":\"https://$NEWAPI_DOMAIN/theme/logo-mark.png?v=unassigned-20260812\"" <<<"$newapi_status" || { echo "New API logo is invalid" >&2; exit 1; }
newapi_home="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/")"
grep -Fq '<title>unassigned 中转站</title>' <<<"$newapi_home" || { echo "New API theme entry is invalid" >&2; exit 1; }
grep -Fq 'v6-community-link' <<<"$newapi_home" || { echo "New API community runtime is invalid" >&2; exit 1; }
grep -Fq 'v7-brand-home' <<<"$newapi_home" || { echo "New API brand stylesheet is invalid" >&2; exit 1; }
! grep -Fq 'QuantumNous' <<<"$newapi_home" || { echo "New API attribution leaked into theme entry" >&2; exit 1; }
community_runtime="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/theme/runtime.js?v=v6-community-link")"
grep -Fq 'https://t.me/unassigned66' <<<"$community_runtime" || { echo "New API community link is invalid" >&2; exit 1; }
newapi_docs="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/docs")"
grep -Fq 'Unsigned Relay Handbook' <<<"$newapi_docs" || { echo "New API docs theme is invalid" >&2; exit 1; }
curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/theme/unsigned.css?v=v7-brand-home" >/dev/null
wallet_commerce="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/theme/wallet-commerce.js?v=v1")"
grep -Fq "https://pay.ldxp.cn/shop/RVIZBFKV" <<<"$wallet_commerce" || { echo "New API wallet purchase link is invalid" >&2; exit 1; }
topup_link="$(sqlite3 "$ROOT_DIR/runtime/new-api-data/new-api.db" "SELECT value FROM options WHERE key='TopUpLink';")"
[[ "$topup_link" == "https://pay.ldxp.cn/shop/RVIZBFKV" ]] || { echo "New API TopUpLink is invalid" >&2; exit 1; }
home_page_content="$(sqlite3 "$ROOT_DIR/runtime/new-api-data/new-api.db" "SELECT value FROM options WHERE key='HomePageContent';")"
[[ "$home_page_content" != "充值网站：https://pay.ldxp.cn/shop/RVIZBFKV" ]] || { echo "New API home page is replaced by the top-up link" >&2; exit 1; }
header_nav_modules="$(sqlite3 "$ROOT_DIR/runtime/new-api-data/new-api.db" "SELECT value FROM options WHERE key='HeaderNavModules';")"
[[ "$header_nav_modules" == *'"rankings":{"enabled":false'* && "$header_nav_modules" == *'"about":false'* ]] || { echo "New API hidden navigation modules are invalid" >&2; exit 1; }
claude_kiro_channels="$(sqlite3 "$ROOT_DIR/runtime/new-api-data/new-api.db" "SELECT COUNT(*) FROM channels WHERE base_url = 'https://$SUB2API_DOMAIN' AND (',' || replace(trim(\"group\", ','), ' ', '') || ',') LIKE '%,claude-kiro,%';")"
claude_kiro_models="$(sqlite3 "$ROOT_DIR/runtime/new-api-data/new-api.db" "SELECT COUNT(*) FROM abilities WHERE \"group\" = 'claude-kiro' AND enabled = 1;")"
claude_kiro_tokens="$(sqlite3 "$ROOT_DIR/runtime/new-api-data/new-api.db" "SELECT COUNT(*) FROM tokens WHERE lower(\"group\") = 'claude-kiro' AND \"group\" != 'claude-kiro';")"
[[ "$claude_kiro_channels" -gt 0 ]] || { echo "New API claude-kiro channel route is missing" >&2; exit 1; }
[[ "$claude_kiro_models" -gt 0 ]] || { echo "New API claude-kiro models are missing" >&2; exit 1; }
[[ "$claude_kiro_tokens" -eq 0 ]] || { echo "New API claude-kiro token group is not normalized" >&2; exit 1; }
legacy_status="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_LEGACY_DOMAIN/api/status")"
grep -Eq '"success"[[:space:]]*:[[:space:]]*true' <<<"$legacy_status" || { echo "New API legacy domain is invalid" >&2; exit 1; }
www_redirect="$(curl -sS -o /dev/null -w '%{redirect_url}' --max-time 10 "https://$NEWAPI_WWW_DOMAIN/health-check?source=www")"
[[ "$www_redirect" == "https://$NEWAPI_DOMAIN/health-check?source=www" ]] || { echo "New API www redirect is invalid" >&2; exit 1; }
curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$SUB2API_DOMAIN/health" >/dev/null
sub2api_settings="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$SUB2API_DOMAIN/api/v1/settings/public")"
grep -Fq "\"api_base_url\":\"https://$SUB2API_DOMAIN\"" <<<"$sub2api_settings" || { echo "Sub2API public address is invalid" >&2; exit 1; }

newapi_relay_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://$NEWAPI_DOMAIN/v1/models")"
sub2api_relay_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://$SUB2API_DOMAIN/v1/models")"
[[ "$newapi_relay_code" != 000 && "$newapi_relay_code" -lt 500 ]]
[[ "$sub2api_relay_code" != 000 && "$sub2api_relay_code" -lt 500 ]]

printf 'New API: https://%s (relay HTTP %s)\n' "$NEWAPI_DOMAIN" "$newapi_relay_code"
printf 'Theme: https://%s/ and https://%s/docs\n' "$NEWAPI_DOMAIN" "$NEWAPI_DOMAIN"
printf 'Sub2API: https://%s (relay HTTP %s)\n' "$SUB2API_DOMAIN" "$sub2api_relay_code"
docker compose ps

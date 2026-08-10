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
grep -Fq '"system_name":"unsigned 中转站"' <<<"$newapi_status" || { echo "New API brand name is invalid" >&2; exit 1; }
newapi_home="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/")"
grep -Fq '<title>unsigned 中转站</title>' <<<"$newapi_home" || { echo "New API theme entry is invalid" >&2; exit 1; }
newapi_docs="$(curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/docs")"
grep -Fq 'Unsigned Relay Handbook' <<<"$newapi_docs" || { echo "New API docs theme is invalid" >&2; exit 1; }
curl -fsS --retry 12 --retry-delay 5 --max-time 10 "https://$NEWAPI_DOMAIN/theme/unsigned.css?v=v4-unassigned" >/dev/null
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

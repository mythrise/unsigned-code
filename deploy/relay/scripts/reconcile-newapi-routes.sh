#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="${RELAY_ROOT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
[[ -f "$ROOT_DIR/.env" ]] || { echo "missing deployment environment: $ROOT_DIR/.env" >&2; exit 1; }

set -a
source "$ROOT_DIR/.env"
set +a

database="$ROOT_DIR/runtime/new-api-data/new-api.db"
[[ -f "$database" ]] || { echo "missing New API database: $database" >&2; exit 1; }

sqlite3 "$database" <<SQL
PRAGMA busy_timeout=30000;
BEGIN IMMEDIATE;

UPDATE options
SET value = json_remove(
  json_set(
    value,
    '$.claude-kiro',
    COALESCE(
      json_extract(value, '$.claude-kiro'),
      json_extract(value, '$.Claude-Kiro'),
      0.09
    )
  ),
  '$.Claude-Kiro'
)
WHERE key = 'GroupRatio' AND json_valid(value);

UPDATE options
SET value = json_remove(
  json_set(
    value,
    '$.claude-kiro',
    COALESCE(
      json_extract(value, '$.claude-kiro'),
      json_extract(value, '$.Claude-Kiro'),
      'Anthropic Claude Kiro 专用分组'
    )
  ),
  '$.Claude-Kiro'
)
WHERE key = 'UserUsableGroups' AND json_valid(value);

UPDATE tokens
SET "group" = 'claude-kiro'
WHERE lower("group") = 'claude-kiro' AND "group" != 'claude-kiro';

UPDATE channels
SET "group" = trim("group", ',') || ',claude-kiro'
WHERE base_url = 'https://$SUB2API_DOMAIN'
  AND models LIKE '%claude-%'
  AND (',' || replace(trim("group", ','), ' ', '') || ',') LIKE '%,claude,%'
  AND (',' || replace(trim("group", ','), ' ', '') || ',') NOT LIKE '%,claude-kiro,%';

INSERT OR REPLACE INTO abilities ("group", model, channel_id, enabled, priority, weight, tag)
SELECT 'claude-kiro', ability.model, ability.channel_id, ability.enabled,
       ability.priority, ability.weight, ability.tag
FROM abilities AS ability
JOIN channels AS channel ON channel.id = ability.channel_id
WHERE ability."group" = 'claude'
  AND channel.base_url = 'https://$SUB2API_DOMAIN'
  AND (',' || replace(trim(channel."group", ','), ' ', '') || ',') LIKE '%,claude-kiro,%';

COMMIT;
SQL

channel_count="$(sqlite3 "$database" "SELECT COUNT(*) FROM channels WHERE base_url = 'https://$SUB2API_DOMAIN' AND (',' || replace(trim(\"group\", ','), ' ', '') || ',') LIKE '%,claude-kiro,%';")"
model_count="$(sqlite3 "$database" "SELECT COUNT(*) FROM abilities WHERE \"group\" = 'claude-kiro' AND enabled = 1;")"
[[ "$channel_count" -gt 0 ]] || { echo "claude-kiro has no Sub2API channel" >&2; exit 1; }
[[ "$model_count" -gt 0 ]] || { echo "claude-kiro has no enabled models" >&2; exit 1; }

printf 'New API claude-kiro route: %s channel(s), %s enabled model(s)\n' "$channel_count" "$model_count"

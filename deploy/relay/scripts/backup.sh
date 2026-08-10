#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
set -a
source "$ROOT_DIR/.env"
set +a
cd "$ROOT_DIR"

timestamp="$(date -u +%Y%m%dT%H%M%S.%NZ)"
stage_dir="$(mktemp -d "$ROOT_DIR/backups/.stage.XXXXXX")"
archive="$ROOT_DIR/backups/unsigned-relay-$timestamp.tar.gz"
partial_archive="$(mktemp "$ROOT_DIR/backups/.unsigned-relay-$timestamp.XXXXXX.tar.gz")"
cleanup() {
  rm -rf -- "$stage_dir"
  [[ -z "$partial_archive" ]] || rm -f -- "$partial_archive"
}
trap cleanup EXIT

sqlite3 "$ROOT_DIR/runtime/new-api-data/new-api.db" ".timeout 30000" ".backup '$stage_dir/new-api.db'"
docker compose exec -T postgres pg_dump -U sub2api -d sub2api --format=custom >"$stage_dir/sub2api.dump"
tar -C "$ROOT_DIR/runtime/sub2api-data" -czf "$stage_dir/sub2api-data.tar.gz" .
docker compose exec -T redis redis-cli --rdb /data/backup.rdb >/dev/null
install -m 0600 "$ROOT_DIR/runtime/redis-data/backup.rdb" "$stage_dir/redis.rdb"
rm -f -- "$ROOT_DIR/runtime/redis-data/backup.rdb"
docker compose config --images >"$stage_dir/images.txt"
install -m 0600 "$ROOT_DIR/.env" "$stage_dir/relay.env"
(cd "$stage_dir" && sha256sum new-api.db sub2api.dump sub2api-data.tar.gz redis.rdb images.txt relay.env >SHA256SUMS)
tar -C "$stage_dir" -czf "$partial_archive" .
chmod 0600 "$partial_archive"
mv -- "$partial_archive" "$archive"
partial_archive=""
find "$ROOT_DIR/backups" -maxdepth 1 -type f -name 'unsigned-relay-*.tar.gz' -mtime "+${BACKUP_RETENTION_DAYS:-14}" -delete
printf '%s\n' "$archive"

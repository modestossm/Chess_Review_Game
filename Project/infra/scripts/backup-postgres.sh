#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="${POSTGRES_CONTAINER:-chess-review-postgres}"
DB_USER="${POSTGRES_USER:-chess}"
DB_NAME="${POSTGRES_DB:-chess_review}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/chess-review}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/chess_review_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"

echo "[backup] Dumping database '${DB_NAME}' from container '${CONTAINER_NAME}'..."
docker exec "${CONTAINER_NAME}" pg_dump -U "${DB_USER}" -d "${DB_NAME}" --clean --if-exists --no-owner | gzip -9 > "${OUT_FILE}"

chmod 600 "${OUT_FILE}"
echo "[backup] Created ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"

if [[ -n "${BACKUP_REMOTE_DEST:-}" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    echo "[backup] Syncing to remote via rclone: ${BACKUP_REMOTE_DEST}"
    rclone copy "${OUT_FILE}" "${BACKUP_REMOTE_DEST}"
  elif command -v rsync >/dev/null 2>&1; then
    echo "[backup] Syncing to remote via rsync: ${BACKUP_REMOTE_DEST}"
    rsync -az "${OUT_FILE}" "${BACKUP_REMOTE_DEST}"
  else
    echo "[backup] WARNING: BACKUP_REMOTE_DEST is set, but neither rclone nor rsync is installed." >&2
    exit 1
  fi
fi

find "${BACKUP_DIR}" -type f -name 'chess_review_*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete
echo "[backup] Done."

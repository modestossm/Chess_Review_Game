#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <path-to-backup.sql.gz> [target-container]" >&2
  exit 1
fi

BACKUP_FILE="$1"
CONTAINER_NAME="${2:-${POSTGRES_CONTAINER:-chess-review-postgres}}"
DB_USER="${POSTGRES_USER:-chess}"
DB_NAME="${POSTGRES_DB:-chess_review}"

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "[restore] Backup file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

echo "[restore] Restoring ${BACKUP_FILE} into '${DB_NAME}' on container '${CONTAINER_NAME}'..."
gunzip -c "${BACKUP_FILE}" | docker exec -i "${CONTAINER_NAME}" psql -v ON_ERROR_STOP=1 -U "${DB_USER}" -d "${DB_NAME}"
echo "[restore] Verification query (schemas & table counts):"
docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d "${DB_NAME}" -c "
  SELECT 'identity.users' AS table_name, COUNT(*) FROM identity.users
  UNION ALL
  SELECT 'games.games', COUNT(*) FROM games.games
  UNION ALL
  SELECT 'review.reviews', COUNT(*) FROM review.reviews;
"
echo "[restore] Completed successfully."

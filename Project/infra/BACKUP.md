# Backup e Restauração do PostgreSQL (`postgres-chess`)

## Backup diário via Cron (VPS)

1. Torne os scripts executáveis:
   ```bash
   chmod +x Project/infra/scripts/backup-postgres.sh Project/infra/scripts/restore-postgres.sh
   ```
2. Configure o destino externo (ex.: `rclone` para B2/S3/Google Drive ou `rsync` via SSH) e adicione ao `crontab -e` do host:
   ```cron
   0 3 * * * BACKUP_DIR=/var/backups/chess-review BACKUP_REMOTE_DEST="remote-b2:chess-review-backups" /caminho/para/Project/infra/scripts/backup-postgres.sh >> /var/log/chess-backup.log 2>&1
   ```

## Teste mensal de restauração (em container descartável)

Nunca teste restauração diretamente no banco de produção. Use um container descartável:

```bash
docker run -d --rm --name chess-restore-test \
  -e POSTGRES_USER=chess \
  -e POSTGRES_PASSWORD=testpass \
  -e POSTGRES_DB=chess_review \
  postgres:17-alpine

# Aguarde o Postgres iniciar
sleep 4

POSTGRES_USER=chess POSTGRES_DB=chess_review \
  ./Project/infra/scripts/restore-postgres.sh /var/backups/chess-review/chess_review_YYYYMMDDTHHMMSSZ.sql.gz chess-restore-test

docker stop chess-restore-test
```

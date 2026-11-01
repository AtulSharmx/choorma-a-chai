#!/usr/bin/env bash
# Daily backup of the SQLite database and uploaded menu photos.
# Run as root from cron, for example:
#   15 3 * * * /home/ubuntu/choorma-a-chai/deploy/backup.sh >> /var/log/choorma-backup.log 2>&1
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$APP_DIR/backups"
STAMP="$(date +%F-%H%M)"
mkdir -p "$BACKUP_DIR"

# .backup is safe while the app is running (the database uses WAL mode).
sqlite3 "$APP_DIR/data/app.db" ".backup '$BACKUP_DIR/app-$STAMP.db'"

# Menu photos, if any. (No photos yet is not an error.)
if [ -d "$APP_DIR/data/uploads" ]; then
  tar -czf "$BACKUP_DIR/uploads-$STAMP.tar.gz" -C "$APP_DIR/data" uploads
fi

# Keep two weeks.
find "$BACKUP_DIR" -type f -mtime +14 -delete

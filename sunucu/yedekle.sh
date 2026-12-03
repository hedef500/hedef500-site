#!/bin/bash
# Canlı veritabanının tutarlı kopyası (sqlite3 .backup, WAL ile güvenli) → gzip → 14 günden eskiyi sil.
# hedef500-yedek.service çalıştırır (hedef500 kullanıcısı). Elle: sudo -u hedef500 bash yedekle.sh
set -euo pipefail
VT="${HEDEF500_DB:-/var/lib/hedef500/isaret.db}"
KLASOR="${HEDEF500_YEDEK:-/var/backups/hedef500}"
GUN="${HEDEF500_YEDEK_GUN:-14}"
[ -f "$VT" ] || { echo "veritabanı yok: $VT" >&2; exit 1; }
f="$KLASOR/isaret-$(date +%Y%m%d-%H%M).db"
sqlite3 "$VT" ".backup '$f'"
[ "$(sqlite3 "$f" 'PRAGMA integrity_check;')" = "ok" ] || { rm -f "$f"; echo "yedek bozuk" >&2; exit 1; }
gzip -9f "$f"
find "$KLASOR" -maxdepth 1 -name 'isaret-*.db.gz' -mtime +"$((GUN - 1))" -delete

#!/bin/bash
# Sunucuda (root) bir sürümü canlıya alır. yayinla_sunucu.sh yükledikten sonra çağırır:
#   bash /opt/hedef500/surumler/<sürüm>/uygulama/sunucu/etkinlestir.sh <sürüm>
# Adımlar: Caddyfile + systemd birimlerini kur (Caddyfile önce doğrulanır) → "guncel" bağını atomik değiştir
# → API'yi yeniden başlat → sağlık denetimi (başarısızsa önceki sürüme dön) → Caddy'yi yeniden yükle
# → son 5 sürümü tut.
set -euo pipefail
KOK=/opt/hedef500
S="${1:?sürüm adı gerekli}"
YENI="$KOK/surumler/$S"
U="$YENI/uygulama/sunucu"
[ -d "$YENI/site" ] && [ -f "$U/calistir.mjs" ] || { echo "eksik sürüm klasörü: $YENI" >&2; exit 1; }

ONCEKI="$(readlink "$KOK/guncel" 2>/dev/null || true)"

bagla() { ln -sfn "$1" "$KOK/guncel.yeni" && mv -T "$KOK/guncel.yeni" "$KOK/guncel"; }
saglikli() {
  local i kod
  for i in $(seq 1 20); do
    kod="$(curl -s -o /dev/null -w '%{http_code}' 'http://127.0.0.1:8787/api/isaret' || true)"
    case "$kod" in 2??|4??) return 0 ;; esac
    sleep 0.5
  done
  return 1
}

caddy validate --adapter caddyfile --config "$U/Caddyfile" >/dev/null
install -m 644 "$U/Caddyfile" /etc/caddy/Caddyfile
for b in hedef500.service hedef500-yedek.service hedef500-yedek.timer; do
  install -m 644 "$U/$b" "/etc/systemd/system/$b"
done
systemctl daemon-reload

bagla "$YENI"
systemctl enable -q hedef500 hedef500-yedek.timer
systemctl restart hedef500
systemctl start hedef500-yedek.timer
if ! saglikli; then
  echo "HATA: API yanıt vermiyor" >&2
  journalctl -u hedef500 -n 30 --no-pager >&2 || true
  if [ -n "$ONCEKI" ] && [ "$ONCEKI" != "$YENI" ]; then
    echo "önceki sürüme dönülüyor: $ONCEKI" >&2
    bagla "$ONCEKI"
    install -m 644 "$ONCEKI/uygulama/sunucu/Caddyfile" /etc/caddy/Caddyfile || true
    systemctl restart hedef500 || true
  fi
  exit 1
fi

systemctl enable -q caddy
if systemctl is-active -q caddy; then systemctl reload caddy; else systemctl start caddy; fi

# Son 5 sürüm kalır (canlı olan asla silinmez)
CANLI="$(readlink "$KOK/guncel")"
ls -1dt "$KOK"/surumler/*/ 2>/dev/null | sed 's:/$::' | tail -n +6 | while read -r d; do
  [ "$d" = "$CANLI" ] || rm -rf "$d"
done

echo "CANLI: $S  (önceki: ${ONCEKI:-yok})"

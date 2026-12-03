#!/bin/bash
# hedef500.tr'yi Türkiye'deki sunucuya (Natro VPS) yayımlar: statik site + /api (Node) tek sürüm klasöründe.
#
#   bash yayinla_sunucu.sh <IP>            HEAD'i yükler ve canlıya alır (sunucu/etkinlestir.sh)
#   bash yayinla_sunucu.sh --kur <IP>      tek seferlik sunucu hazırlığı (sunucu/kur.sh)
#   bash yayinla_sunucu.sh --paket <klasör> yalnız paketi hazırlar (yükleme yok; deneme için)
#
# Yalnız COMMIT EDİLMİŞ hâl gider (git archive HEAD). SSH anahtarı: ~/.ssh/hedef500_vps (HEDEF500_ANAHTAR ile değişir).
# Sunucuda: /opt/hedef500/surumler/<commit>/{site,uygulama}, canlı olan /opt/hedef500/guncel bağı.
# Siteye GİRMEZ (yayinla.sh ile aynı): README.md, CNAME, .nojekyll, .gitattributes, functions/, testler/, goc/,
# sema.sql, wrangler.toml, yayinla.sh, yayinla_sunucu.sh, sunucu/. Uygulamaya giden: functions/, sunucu/, sema.sql.
set -euo pipefail
DEPO="$(cd "$(dirname "$0")" && pwd)"
ANAHTAR="${HEDEF500_ANAHTAR:-$HOME/.ssh/hedef500_vps}"

baglan() { ssh -i "$ANAHTAR" -o IdentitiesOnly=yes -o ConnectTimeout=15 "root@$1" "${@:2}"; }

paketle() { # $1: boş/yeni klasör → içine site/ ve uygulama/
  local P="$1" K
  rm -rf "$P"; mkdir -p "$P/site" "$P/uygulama"
  K="$(mktemp -d)"
  git -C "$DEPO" -c core.autocrlf=false archive HEAD | tar -x -C "$K"
  (
    cd "$K"
    for f in * .[!.]*; do
      [ -e "$f" ] || continue
      case "$f" in
        functions|sunucu|sema.sql) mv "$f" "$P/uygulama/" ;;
        README.md|CNAME|.nojekyll|.gitattributes|testler|goc|wrangler.toml|yayinla.sh|yayinla_sunucu.sh) ;;
        *) mv "$f" "$P/site/" ;;
      esac
    done
  )
  rm -rf "$K"
  printf '{ "private": true, "type": "module" }\n' > "$P/uygulama/package.json"
  [ -f "$P/site/index.html" ] && [ -f "$P/uygulama/sunucu/calistir.mjs" ] || { echo "paket eksik" >&2; exit 1; }
}

case "${1:-}" in
  --kur)
    IP="${2:?IP gerekli}"
    git -C "$DEPO" -c core.autocrlf=false show HEAD:sunucu/kur.sh | baglan "$IP" 'cat > /root/kur.sh'
    baglan "$IP" 'bash /root/kur.sh'
    ;;
  --paket)
    paketle "${2:?klasör gerekli}"
    echo "paket: $2"
    ;;
  ""|-*)
    sed -n '2,12p' "$0" >&2; exit 2 ;;
  *)
    IP="$1"
    [ -z "$(git -C "$DEPO" status --porcelain)" ] || echo "UYARI: commit edilmemiş değişiklikler GİTMEZ (yalnız HEAD)" >&2
    S="$(git -C "$DEPO" rev-parse --short HEAD)"
    P="$(mktemp -d)/paket"
    paketle "$P"
    echo "yükleniyor: $S → $IP"
    tar -C "$P" -czf - . | baglan "$IP" "set -e; d=/opt/hedef500/surumler/$S; rm -rf \$d.yukleniyor; mkdir -p \$d.yukleniyor; tar -xzf - -C \$d.yukleniyor --no-same-owner; chmod -R u=rwX,go=rX \$d.yukleniyor; rm -rf \$d; mv \$d.yukleniyor \$d"
    rm -rf "$(dirname "$P")"
    baglan "$IP" "bash /opt/hedef500/surumler/$S/uygulama/sunucu/etkinlestir.sh $S"
    ;;
esac

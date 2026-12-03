#!/bin/bash
# hedef500.tr'yi Cloudflare Pages'e yayımlar (statik site + Pages Functions /api + D1 bağlaması).
# Kullanım: bash yayinla.sh <hazırlık klasörü>
# Hazırlık: git archive HEAD → statik dosyalar site/'e; functions/ ve wrangler.toml köke.
# Siteye GİRMEZ: README.md, CNAME, .nojekyll, .gitattributes, functions/, testler/, goc/, sema.sql, wrangler.toml, yayinla.sh, yayinla_sunucu.sh, sunucu/
set -euo pipefail
DEPO="$(cd "$(dirname "$0")" && pwd)"
HAZ="${1:?hazırlık klasörü gerekli}"
rm -rf "$HAZ"; mkdir -p "$HAZ/kaynak" "$HAZ/site"
git -C "$DEPO" archive HEAD | tar -x -C "$HAZ/kaynak"
cd "$HAZ/kaynak"
for f in * .[!.]*; do
  [ -e "$f" ] || continue
  case "$f" in
    README.md|CNAME|.nojekyll|.gitattributes|functions|testler|sema.sql|wrangler.toml|yayinla.sh|yayinla_sunucu.sh|goc|sunucu) ;;
    *) mv "$f" "$HAZ/site/" ;;
  esac
done
mv functions wrangler.toml "$HAZ/"
cd "$HAZ"; rm -rf kaynak
H="$(git -C "$DEPO" rev-parse --short HEAD)"
NODE_OPTIONS=--use-system-ca npx -y wrangler@3 pages deploy --project-name hedef500 --branch main \
  --commit-hash "$H" --commit-message "GitHub $H" --commit-dirty=true

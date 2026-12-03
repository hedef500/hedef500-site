#!/bin/bash
# hedef500.tr sunucusunun TEK SEFERLİK hazırlığı (Ubuntu 24.04, root). Tekrar çalıştırmak güvenlidir;
# tekrar çalıştırınca Node'u son 24.x'e günceller.
# Site ve API'yi bu betik KURMAZ: onu yerelden yayinla_sunucu.sh yapar (sürüm klasörü + etkinlestir.sh).
#
#   Yerelden:  bash yayinla_sunucu.sh --kur <IP>
#   (betiği /root/kur.sh olarak kopyalar ve çalıştırır; "bash -s < kur.sh" KULLANMAYIN: apt girdiyi yutar)
#
# Yapılanlar: güncellemeler + otomatik güvenlik güncellemesi (gece 04:30 gerekirse yeniden başlatma),
# saat dilimi, 1 GB takas, SSH yalnız anahtarla, ufw (22, 80, 443 tcp/udp), fail2ban (ssh),
# journald 7 gün, Node 24 (resmî arşiv + SHA-256), Caddy (resmî apt deposu), sqlite3,
# hedef500 sistem kullanıcısı ve klasörleri.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

adim() { printf '\n== %s\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "root olarak çalıştırın" >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = ubuntu ] || { echo "yalnız Ubuntu için yazıldı (bulunan: ${ID:-?})" >&2; exit 1; }
[ "${VERSION_ID:-}" = 24.04 ] || echo "UYARI: Ubuntu 24.04 bekleniyordu, bulunan $VERSION_ID" >&2

adim "Paketler"
apt-get update -q
apt-get -y -q -o Dpkg::Options::=--force-confold full-upgrade
apt-get -y -q install ufw fail2ban unattended-upgrades sqlite3 curl ca-certificates gnupg xz-utils \
  debian-keyring debian-archive-keyring apt-transport-https

adim "Saat dilimi"
timedatectl set-timezone Europe/Istanbul

adim "Takas alanı (1 GB)"
if ! swapon --show=NAME --noheadings | grep -q .; then
  fallocate -l 1G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/90-hedef500.conf
  sysctl -q -p /etc/sysctl.d/90-hedef500.conf
else
  echo "takas zaten var"
fi

adim "SSH: yalnız anahtarla giriş"
if [ -s /root/.ssh/authorized_keys ] && grep -q '^ssh-' /root/.ssh/authorized_keys; then
  cat > /etc/ssh/sshd_config.d/10-hedef500.conf <<'EOF'
# hedef500 kur.sh — 50-cloud-init.conf'tan önce okunur, bu değerler geçerlidir.
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
  sshd -t
  systemctl reload ssh
else
  echo "UYARI: /root/.ssh/authorized_keys boş — şifreyle giriş KAPATILMADI (kilitlenmemek için)" >&2
fi

adim "Güvenlik duvarı (ufw)"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable
ufw status verbose

adim "fail2ban (ssh)"
cat > /etc/fail2ban/jail.d/hedef500.local <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban
systemctl restart fail2ban

adim "Otomatik güvenlik güncellemeleri"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
cat > /etc/apt/apt.conf.d/52hedef500-unattended <<'EOF'
Unattended-Upgrade::Origins-Pattern {
        "site=dl.cloudsmith.io";
};
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF
systemctl enable --now unattended-upgrades

adim "journald: 7 gün, en çok 200 MB"
mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/hedef500.conf <<'EOF'
[Journal]
MaxRetentionSec=7day
SystemMaxUse=200M
EOF
systemctl restart systemd-journald

adim "Node 24 (nodejs.org resmî arşiv, SHA-256 doğrulamalı)"
case "$(uname -m)" in
  x86_64) MIM=x64 ;;
  aarch64) MIM=arm64 ;;
  *) echo "desteklenmeyen mimari: $(uname -m)" >&2; exit 1 ;;
esac
GECICI="$(mktemp -d)"
trap 'rm -rf "$GECICI"' EXIT
curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$GECICI/SHASUMS256.txt"
ARSIV="$(grep -oE "node-v24\.[0-9]+\.[0-9]+-linux-$MIM\.tar\.xz" "$GECICI/SHASUMS256.txt" | head -n1)"
[ -n "$ARSIV" ] || { echo "Node arşiv adı bulunamadı" >&2; exit 1; }
SURUM="${ARSIV%-linux-*}"
if [ -x "/usr/local/lib/nodejs/$SURUM-linux-$MIM/bin/node" ]; then
  echo "$SURUM zaten kurulu"
else
  curl -fsSL "https://nodejs.org/dist/latest-v24.x/$ARSIV" -o "$GECICI/$ARSIV"
  (cd "$GECICI" && grep " $ARSIV\$" SHASUMS256.txt | sha256sum -c -)
  mkdir -p /usr/local/lib/nodejs
  tar -xJf "$GECICI/$ARSIV" -C /usr/local/lib/nodejs
fi
ln -sfn "/usr/local/lib/nodejs/$SURUM-linux-$MIM/bin/node" /usr/local/bin/node
node --version
# Eski Node sürümlerini sil (son kurulan kalır)
find /usr/local/lib/nodejs -mindepth 1 -maxdepth 1 -type d ! -name "$SURUM-linux-$MIM" -exec rm -rf {} +
if systemctl is-active -q hedef500 2>/dev/null; then systemctl restart hedef500; fi

adim "Caddy (resmî apt deposu)"
if [ ! -s /usr/share/keyrings/caddy-stable-archive-keyring.gpg ]; then
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key \
    | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg
fi
if [ ! -s /etc/apt/sources.list.d/caddy-stable.list ]; then
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt \
    -o /etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
fi
apt-get -y -q install caddy
caddy version

adim "hedef500 kullanıcısı ve klasörler"
id hedef500 >/dev/null 2>&1 || useradd --system --user-group --home-dir /nonexistent --no-create-home \
  --shell /usr/sbin/nologin hedef500
install -d -m 755 -o root -g root /opt/hedef500 /opt/hedef500/surumler
install -d -m 700 -o hedef500 -g hedef500 /var/lib/hedef500 /var/backups/hedef500

adim "TAMAM"
echo "Sırada (yerelden): bash yayinla_sunucu.sh <IP>"

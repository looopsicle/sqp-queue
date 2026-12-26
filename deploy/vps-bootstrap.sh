#!/usr/bin/env bash
# Idempotent Ubuntu 24.04 VPS bootstrap for SQP Virtual Queue (2 vCPU / 2 GB RAM)
# Usage:
#   sudo bash vps-bootstrap.sh                # Lean mode: Nginx + Certbot (recommended on 2 GB RAM)
#   sudo bash vps-bootstrap.sh --with-aapanel # Installs aaPanel instead of native Nginx/Certbot
set -euo pipefail

WITH_AAPANEL=false
if [[ "${1:-}" == "--with-aapanel" ]]; then
  WITH_AAPANEL=true
fi

echo "==> [1/6] Configuring 3 GB swapfile (prevents OOM during npm ci / next build)..."
if ! swapon --show | grep -q '/swapfile'; then
  if [[ ! -f /swapfile ]]; then
    fallocate -l 3G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=3072 status=progress
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi
sysctl -w vm.swappiness=20 >/dev/null
if ! grep -q '^vm.swappiness=' /etc/sysctl.conf; then
  echo 'vm.swappiness=20' >> /etc/sysctl.conf
fi

echo "==> [2/6] Installing core packages & PostgreSQL..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y git curl ca-certificates gnupg ufw postgresql postgresql-contrib

echo "==> [3/6] Tuning PostgreSQL for 2 GB RAM & localhost-only binding..."
PG_CONF_DIR="$(find /etc/postgresql -maxdepth 2 -type d -name main | head -n 1)/conf.d"
mkdir -p "$PG_CONF_DIR"
cat > "$PG_CONF_DIR/99-sqp-2gb.conf" <<'EOF'
listen_addresses = '127.0.0.1'
max_connections = 40
shared_buffers = 128MB
work_mem = 4MB
maintenance_work_mem = 64MB
effective_cache_size = 512MB
EOF
systemctl enable postgresql
systemctl restart postgresql

echo "==> [4/6] Installing Node.js 22 LTS & PM2..."
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

echo "==> [5/6] Setting up web proxy layer..."
if [[ "$WITH_AAPANEL" == true ]]; then
  echo "Installing aaPanel for Ubuntu..."
  URL="https://www.aapanel.com/script/install_7.0_en.sh"
  if command -v curl >/dev/null 2>&1; then
    curl -ksSO "$URL"
  else
    wget --no-check-certificate -O install_7.0_en.sh "$URL"
  fi
  bash install_7.0_en.sh aapanel
else
  apt-get install -y nginx certbot python3-certbot-nginx
  systemctl enable nginx
  systemctl start nginx
fi

echo "==> [6/6] Hardening UFW firewall & preparing backup directory..."
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
mkdir -p /var/backups/sqp-db /var/www/sqp-queue

echo "==> Bootstrap complete."
echo "    Node: $(node -v) | npm: $(npm -v) | PM2: $(pm2 -v)"
echo "    Swap: $(swapon --show --noheadings | awk '{print $1, $3}')"
echo "    Note: Build with NODE_OPTIONS='--max-old-space-size=1536' npm run build"

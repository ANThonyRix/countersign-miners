#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/ANThonyRix/countersign-miners.git"
APP_DIR="/opt/countersign-miners"
DATA_DIR="/var/lib/countersign-miners"
SERVICE_USER="countersign"
CADDYFILE="/etc/caddy/Caddyfile"

echo "=== 1. Ensure service user and directories ==="
id "$SERVICE_USER" >/dev/null 2>&1 || useradd --system --home-dir "$DATA_DIR" --create-home --shell /usr/sbin/nologin "$SERVICE_USER"
install -d -o "$SERVICE_USER" -g "$SERVICE_USER" -m 750 "$DATA_DIR"

echo "=== 2. Clone or update $APP_DIR ==="
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch origin main
  git -C "$APP_DIR" reset --hard origin/main
else
  rm -rf "$APP_DIR"
  git clone --branch main --depth 1 "$REPO_URL" "$APP_DIR"
fi

echo "=== 3. Install dependencies, typecheck, validate YAMLs, and run tests ==="
cd "$APP_DIR"
npm ci --no-audit --no-fund
npm run typecheck
npm run yaml:hash
npm test

echo "=== 4. Sync official government sanctions lists into $DATA_DIR ==="
chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR" "$DATA_DIR"
su -s /bin/sh "$SERVICE_USER" -c "cd '$APP_DIR' && MINERS_DATA_DIR='$DATA_DIR' npm run sync:sanctions"

echo "=== 5. Install and start systemd service countersign-miners ==="
install -m 0644 "$APP_DIR/deploy/countersign-miners.service" /etc/systemd/system/countersign-miners.service
systemctl daemon-reload
systemctl enable countersign-miners
systemctl restart countersign-miners

for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:4403/healthz >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
echo "Local 4403 healthz:"
curl -fsS http://127.0.0.1:4403/healthz
echo ""

echo "=== 6. Safely add /miners.html, /miners/*, /api/miners/* to Caddyfile ==="
if ! grep -q "127.0.0.1:4403" "$CADDYFILE"; then
  mkdir -p /root/countersign-backups
  BACKUP="/root/countersign-backups/Caddyfile.$(date -u +%Y%m%dT%H%M%SZ).bak"
  cp "$CADDYFILE" "$BACKUP"
  echo "Backed up Caddyfile to $BACKUP"

  python3 - "$CADDYFILE" <<'PY'
import pathlib, re, sys

p = pathlib.Path(sys.argv[1])
text = p.read_text(encoding="utf-8")
snippet = """    handle /miners.html {
        reverse_proxy 127.0.0.1:4403
    }

    handle /miners/* {
        reverse_proxy 127.0.0.1:4403
    }

    handle /api/miners/* {
        reverse_proxy 127.0.0.1:4403
    }

"""

m = re.search(r'(^[ \t]*reverse_proxy\s+127\.0\.0\.1:4402\b)', text, flags=re.MULTILINE)
if not m:
    sys.stderr.write("Could not find 'reverse_proxy 127.0.0.1:4402' in Caddyfile\n")
    sys.exit(1)

updated = text[:m.start()] + snippet + text[m.start():]
p.write_text(updated, encoding="utf-8")
PY

  if ! caddy validate --config "$CADDYFILE"; then
    echo "Caddy validation failed, restoring backup $BACKUP" >&2
    cp "$BACKUP" "$CADDYFILE"
    exit 1
  fi
  systemctl reload caddy
else
  echo "Caddyfile already routes to 127.0.0.1:4403; skipping edit."
fi

echo "=== 7. Verify all services & public endpoints ==="
systemctl is-active countersign countersign-miners caddy
curl -fsSI https://countersign.ink/healthz | head -n 1
curl -fsSI https://countersign.ink/miners.html | head -n 1
for slug in countersign-registry countersign-sanctions countersign-reconcile; do
  HASH=$(curl -fsS "https://countersign.ink/miners/${slug}.yaml" | sha256sum | awk '{print "0x"$1}')
  echo "  https://countersign.ink/miners/${slug}.yaml -> ${HASH}"
done
echo "DONE: https://countersign.ink/miners.html is live."

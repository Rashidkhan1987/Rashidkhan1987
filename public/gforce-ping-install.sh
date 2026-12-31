#!/usr/bin/env bash
# GForce — install a small, isolated HTTPS latency endpoint on the existing VPS.
# Does not change WireGuard, VPN peers, routing, firewall or subscriptions.
set -euo pipefail
umask 077
ROOT=/opt/gforce-ping
ACME=/var/lib/gforce-ping
UNIT=/etc/systemd/system/gforce-ping.service
TIMER=/etc/systemd/system/gforce-ping-renew.timer
RENEW=/etc/systemd/system/gforce-ping-renew.service
test "$(id -u)" = 0 || { echo 'Run as root (sudo).'; exit 1; }
for tool in ip ss python3 systemctl curl; do command -v "$tool" >/dev/null || { echo "Missing: $tool"; exit 1; }; done
test "$(uname -s)" = Linux || exit 1
# Do not replace or stop existing listeners, including an earlier installation.
if [[ -e "$UNIT" || -e "$TIMER" || -e "$RENEW" ]]; then
  echo 'GForce ping already installed (or partially installed). Check systemctl status gforce-ping; no changes made.'
  exit 1
fi
if ss -H -ltn '( sport = :80 or sport = :443 )' | grep -q .; then
  echo 'TCP 80 or 443 is already occupied. No changes made; use the existing HTTPS server instead.'
  exit 1
fi
# The expected public IPv4 must belong to the VPS; never request a certificate for another address.
IP="$(python3 - <<'PY'
import subprocess,json,ipaddress
route=json.loads(subprocess.check_output(['ip','-j','-4','route','get','1.1.1.1']))[0]
ip=ipaddress.IPv4Address(route['prefsrc'])
assert ip.is_global and not ip.is_multicast, 'A directly assigned public IPv4 is required'
assert any(str(ip)==a.get('local') for i in json.loads(subprocess.check_output(['ip','-j','-4','addr','show'])) for a in i.get('addr_info',[]))
print(ip)
PY
)"
if [[ $# -gt 1 || ( $# == 1 && "$1" != "$IP" ) ]]; then
  echo 'The expected server IP does not match the locally assigned public IP. No changes made.'
  exit 1
fi
echo "Configuring HTTPS ping for $IP. TCP 80/443 must be reachable."
mkdir -p "$ROOT" "$ACME/config" "$ACME/work" "$ACME/logs"
# A private environment avoids changing any existing certbot or system Python packages.
if [[ ! -x "$ROOT/venv/bin/pip" ]]; then
  if ! python3 -m venv "$ROOT/venv"; then
    echo 'Python venv is missing. Install python3-venv and retry.'
    exit 1
  fi
fi
"$ROOT/venv/bin/pip" --disable-pip-version-check install 'certbot>=5.4,<6'
CERTBOT="$ROOT/venv/bin/certbot"
# Let's Encrypt short-lived IP certificates. The dedicated config is isolated from any other certificates.
"$CERTBOT" certonly --standalone --non-interactive --agree-tos --register-unsafely-without-email \
  --preferred-profile shortlived --ip-address "$IP" --cert-name gforce-ping \
  --config-dir "$ACME/config" --work-dir "$ACME/work" --logs-dir "$ACME/logs"
cat > "$ROOT/server.py" <<'PY'
import os, ssl, socket, socketserver, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ORIGIN='https://fitness-ai-bot-kappa.vercel.app'

class Handler(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    server_version='GForce'
    sys_version=''
    def log_message(self, *args): pass
    def do_GET(self):
        if self.path != '/gforce-ping':
            self.send_error(404)
            return
        data=b'GForce'
        self.send_response(200)
        self.send_header('Content-Type','text/plain; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Access-Control-Allow-Origin',ORIGIN)
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers()
        self.wfile.write(data)

class Server(socketserver.ThreadingMixIn, HTTPServer):
    daemon_threads=True
    request_queue_size=32
    def __init__(self,address,handler,context):
        self.context=context
        self.slots=threading.BoundedSemaphore(20)
        super().__init__(address,handler)
    def process_request(self,request,client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request,client_address)
        except BaseException:
            self.slots.release()
            raise
    def process_request_thread(self,request,client_address):
        try:
            request.settimeout(5)
            with self.context.wrap_socket(request,server_side=True) as conn:
                self.finish_request(conn,client_address)
        except (OSError, ssl.SSLError):
            pass
        finally:
            self.shutdown_request(request)
            self.slots.release()

def main():
    directory=Path(os.environ['CREDENTIALS_DIRECTORY'])
    context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version=ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(directory/'tls.crt',directory/'tls.key')
    Server(('0.0.0.0',443),Handler,context).serve_forever()

if __name__=='__main__':main()
PY
# Script contains no private data. systemd securely provides copies of the key and certificate.
chmod 755 "$ROOT"
chmod 644 "$ROOT/server.py"
cat > "$UNIT" <<UNITFILE
[Unit]
Description=GForce HTTPS latency probe
After=network-online.target
Wants=network-online.target
[Service]
Type=simple
DynamicUser=yes
LoadCredential=tls.crt:$ACME/config/live/gforce-ping/fullchain.pem
LoadCredential=tls.key:$ACME/config/live/gforce-ping/privkey.pem
ExecStart=/usr/bin/python3 -I -B $ROOT/server.py
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
RestrictAddressFamilies=AF_INET AF_UNIX
Restart=on-failure
RestartSec=5
[Install]
WantedBy=multi-user.target
UNITFILE
cat > "$RENEW" <<UNITFILE
[Unit]
Description=Renew GForce short-lived IP certificate
After=network-online.target
[Service]
Type=oneshot
ExecStart=$CERTBOT renew --quiet --config-dir $ACME/config --work-dir $ACME/work --logs-dir $ACME/logs --deploy-hook "/usr/bin/systemctl restart gforce-ping.service"
UNITFILE
cat > "$TIMER" <<'UNITFILE'
[Unit]
Description=Check GForce IP certificate renewal twice a day
[Timer]
OnCalendar=*-*-* 00,12:00:00
RandomizedDelaySec=15m
Persistent=true
[Install]
WantedBy=timers.target
UNITFILE
chmod 644 "$UNIT" "$RENEW" "$TIMER"
systemctl daemon-reload
systemctl enable --now gforce-ping.service
# Verify the real, publicly trusted IP certificate via local socket before enabling renewal.
SUCCESS=0
for i in {1..8}; do
  if [[ "$(curl --silent --show-error --fail --max-time 6 --connect-to "$IP:443:127.0.0.1:443" "https://$IP/gforce-ping" 2>/dev/null || true)" == GForce ]]; then SUCCESS=1; break; fi
  sleep 2
done
if [[ $SUCCESS != 1 ]]; then
  echo 'HTTPS self-test did not pass. Inspect systemctl status gforce-ping; VPN has not been modified.'
  exit 1
fi
systemctl enable --now gforce-ping-renew.timer
printf '\nGForce ping ready: https://%s/gforce-ping\n' "$IP"
echo 'Local TLS verification passed. Check external reachability (TCP 443) and reopen GForce VPN.'

#!/usr/bin/env bash
# Add TLS/443 transport to one explicitly selected, directly addressed regional VPS.
set -euo pipefail
umask 077
ROOT=/opt/gforce-ping
BACKUP=$ROOT/server.before-sakh-tcp.py
UNIT=gforce-ping.service
[[ "$(id -u)" = 0 ]] || { echo "Run as root"; exit 1; }
for tool in ip wg systemctl python3 curl sha256sum; do command -v "$tool" >/dev/null; done
[[ $# = 1 ]] || { echo "Usage: bash sakhvpn-region-tcp-install.sh PUBLIC_IPV4"; exit 1; }
IP="$1"
# Do not allow this regional installer to touch the already functioning NL node.
[[ "$IP" != 72.56.77.232 ]] || { echo "Existing NL node protected; no changes."; exit 1; }
python3 - "$IP" <<'PY_IP'
import ipaddress,json,subprocess,sys
addr=ipaddress.IPv4Address(sys.argv[1])
assert addr.is_global and not addr.is_multicast and not addr.is_reserved
route=json.loads(subprocess.check_output(["ip","-j","-4","route","get","1.1.1.1"]))[0]
assert route.get("prefsrc")==str(addr), "Public IP must be the VPS default-route source"
assert any(row.get("local")==str(addr) for dev in json.loads(subprocess.check_output(["ip","-j","-4","addr","show"])) for row in dev.get("addr_info",[])), "Public IP not assigned locally"
PY_IP
test "$(wg show wgclub listen-port)" = 51821 || { echo "Unexpected WireGuard port; no changes."; exit 1; }
systemctl is-active --quiet "$UNIT" || { echo "HTTPS ping is not running; no changes."; exit 1; }
sha="$(sha256sum "$ROOT/server.py" | cut -d' ' -f1)"
if [[ "$sha" != fa2528145cdc7bfbedeff4f6a1096dfb2478ac7367c6416f7eff004716633aec ]]; then
  echo "HTTPS service differs from expected original; no changes."; exit 1
fi
test ! -e "$BACKUP" || { echo "Backup already exists; no changes."; exit 1; }
tmp="$(mktemp "$ROOT/.tcp-server.XXXXXX")"
changed=0
committed=0
cleanup() {
  rm -f -- "$tmp"
  if [[ "$changed" = 1 && "$committed" = 0 ]]; then
    install -m 644 -- "$BACKUP" "$ROOT/server.py"
    systemctl restart "$UNIT" || true
    echo "TLS upgrade failed, original HTTPS service restored."
  fi
}
trap cleanup EXIT
cat > "$tmp" <<'PY_SERVER'
"""GForce HTTPS ping and bounded TLS transport for encrypted WireGuard datagrams."""
import asyncio
import os
import socket
import ssl
from collections import Counter
from pathlib import Path

PORT = 443
WG_PORT = 51821
MAX_FRAME = 4096
MAX_SESSIONS = 96
MAX_PER_IP = 12
ORIGIN = 'https://fitness-ai-bot-kappa.vercel.app'
UPGRADE = b'sakh-wg-tcp/1'
active = Counter()

def valid_packet(data):
    if len(data) < 4 or len(data) > MAX_FRAME or data[1:4] != b'\0\0\0':
        return False
    kind = data[0]
    return ((kind == 1 and len(data) == 148) or
            (kind == 2 and len(data) == 92) or
            (kind == 3 and len(data) == 64) or
            (kind == 4 and len(data) >= 32 and len(data) % 16 == 0))

async def drain(writer):
    await asyncio.wait_for(writer.drain(), 12)

async def reply(writer, status, body=b'', keep=False, cors=False):
    headers = (f'HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\n'
               f'Content-Length: {len(body)}\r\nCache-Control: no-store\r\n'
               f'X-Content-Type-Options: nosniff\r\nConnection: {"keep-alive" if keep else "close"}\r\n')
    if cors:
        headers += 'Access-Control-Allow-Origin: ' + ORIGIN + '\r\n'
    writer.write(headers.encode('ascii') + b'\r\n' + body)
    await drain(writer)

async def tunnel(reader, writer, wg_port):
    loop = asyncio.get_running_loop()
    udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    udp.setblocking(False)
    # The destination is fixed; no open forward proxy or arbitrary UDP target.
    udp.connect(('127.0.0.1', wg_port))
    async def incoming():
        while True:
            size = int.from_bytes(await asyncio.wait_for(reader.readexactly(2), 150), 'big')
            if not 4 <= size <= MAX_FRAME:
                raise ValueError('frame length')
            packet = await asyncio.wait_for(reader.readexactly(size), 10)
            if not valid_packet(packet):
                raise ValueError('frame format')
            await loop.sock_sendall(udp, packet)
    async def outgoing():
        while True:
            packet = await loop.sock_recv(udp, MAX_FRAME + 1)
            if not valid_packet(packet):
                continue
            writer.write(len(packet).to_bytes(2, 'big') + packet)
            await drain(writer)
    tasks = [asyncio.create_task(incoming()), asyncio.create_task(outgoing())]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        udp.close()

async def handle(reader, writer, wg_port=WG_PORT):
    peer = writer.get_extra_info('peername')
    ip = peer[0] if peer else 'unknown'
    if sum(active.values()) >= MAX_SESSIONS or active[ip] >= MAX_PER_IP:
        writer.close()
        return
    active[ip] += 1
    try:
        # Limit requests and headers per connection, keeping the original ping API.
        for _ in range(32):
            raw = await asyncio.wait_for(reader.readuntil(b'\r\n\r\n'), 10)
            if len(raw) > 8192:
                break
            lines = raw[:-4].split(b'\r\n')
            if not lines or len(lines) > 40:
                break
            request = lines[0].split()
            if len(request) != 3 or request[0] != b'GET' or request[2] not in (b'HTTP/1.1', b'HTTP/1.0'):
                await reply(writer, '400 Bad Request')
                break
            headers = {}
            for line in lines[1:]:
                name, sep, value = line.partition(b':')
                if not sep or name.strip().lower() in headers:
                    raise ValueError('header')
                headers[name.strip().lower()] = value.strip().lower()
            if b'transfer-encoding' in headers or headers.get(b'content-length', b'0') != b'0':
                break
            connection = [x.strip() for x in headers.get(b'connection', b'').split(b',')]
            if request[1] == b'/gforce-ping':
                keep = request[2] == b'HTTP/1.1' and b'close' not in connection
                await reply(writer, '200 OK', b'GForce', keep, True)
                if not keep:
                    break
            elif (request[1] == b'/sakh-tcp-v1' and b'upgrade' in connection
                  and headers.get(b'upgrade') == UPGRADE):
                writer.write(b'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: sakh-wg-tcp/1\r\n\r\n')
                await drain(writer)
                await tunnel(reader, writer, wg_port)
                break
            else:
                await reply(writer, '404 Not Found')
                break
    except (OSError, ValueError, asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError):
        pass
    finally:
        active[ip] -= 1
        if not active[ip]:
            del active[ip]
        writer.close()
        try:
            await asyncio.wait_for(writer.wait_closed(), 2)
        except (OSError, asyncio.TimeoutError):
            pass

async def main():
    directory = Path(os.environ['CREDENTIALS_DIRECTORY'])
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(directory / 'tls.crt', directory / 'tls.key')
    server = await asyncio.start_server(handle, '0.0.0.0', PORT, ssl=ctx,
        ssl_handshake_timeout=5, limit=8192, backlog=64)
    async with server:
        await server.serve_forever()

if __name__ == '__main__':
    asyncio.run(main())

PY_SERVER
python3 -c 'import ast,sys; ast.parse(open(sys.argv[1]).read())' "$tmp"
cp -p -- "$ROOT/server.py" "$BACKUP"
chmod 600 "$BACKUP"
chmod 644 "$tmp"
changed=1
mv -f -- "$tmp" "$ROOT/server.py"
# Restart only HTTPS ping, not WireGuard or the subscription agent.
systemctl restart "$UNIT"
ok=0
for i in {1..10}; do
  if [[ "$(curl --silent --show-error --fail --max-time 4 --connect-to "$IP:443:127.0.0.1:443" "https://$IP/gforce-ping" 2>/dev/null || true)" = GForce ]]; then
    ok=1; break
  fi
  sleep 1
done
test "$ok" = 1
python3 - "$IP" <<'PY_CHECK'
import socket,ssl,sys
host=sys.argv[1]
with socket.create_connection(('127.0.0.1',443),timeout=5) as sock:
    with ssl.create_default_context().wrap_socket(sock,server_hostname=host) as tls:
        tls.sendall((f'GET /sakh-tcp-v1 HTTP/1.1\r\nHost: {host}\r\nConnection: Upgrade\r\nUpgrade: sakh-wg-tcp/1\r\n\r\n').encode('ascii'))
        response=b''
        while b'\r\n\r\n' not in response and len(response) < 2048:
            chunk=tls.recv(1024)
            if not chunk: break
            response+=chunk
        assert response.startswith(b'HTTP/1.1 101 Switching Protocols\r\n'), 'TLS upgrade failed'
        assert b'Upgrade: sakh-wg-tcp/1\r\n' in response, 'Wrong protocol'
print('TLS certificate and TCP upgrade verified.')
PY_CHECK
committed=1
echo "SAKH TCP READY: HTTPS ping and TCP/TLS 443 active; WireGuard UDP 51821 unchanged."

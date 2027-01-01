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

import asyncio
import socket
import unittest
import tcp_server as server

class RelayTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.udp=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
        self.udp.bind(('127.0.0.1',0))
        self.udp.setblocking(False)
        self.port=self.udp.getsockname()[1]
        self.tcp=await asyncio.start_server(lambda r,w: server.handle(r,w,self.port),'127.0.0.1',0,limit=8192)
    async def asyncTearDown(self):
        self.tcp.close()
        await self.tcp.wait_closed()
        self.udp.close()
    async def connect(self):
        return await asyncio.open_connection('127.0.0.1',self.tcp.sockets[0].getsockname()[1])
    async def test_ping_and_wireguard_framing(self):
        r,w=await self.connect()
        try:
            w.write(b'GET /gforce-ping HTTP/1.1\r\nHost: test\r\n\r\n')
            await w.drain()
            h=await asyncio.wait_for(r.readuntil(b'\r\n\r\n'),2)
            self.assertIn(b'200 OK',h)
            self.assertEqual(await r.readexactly(6),b'GForce')
            w.write(b'GET /sakh-tcp-v1 HTTP/1.1\r\nHost: test\r\nConnection: Upgrade\r\nUpgrade: sakh-wg-tcp/1\r\n\r\n')
            await w.drain()
            h=await asyncio.wait_for(r.readuntil(b'\r\n\r\n'),2)
            self.assertIn(b'101 Switching Protocols',h)
            packet=b'\x01\0\0\0'+b'a'*144
            w.write(len(packet).to_bytes(2,'big')+packet)
            await w.drain()
            loop=asyncio.get_running_loop()
            data,address=await asyncio.wait_for(loop.sock_recvfrom(self.udp,4096),2)
            self.assertEqual(data,packet)
            response=b'\x02\0\0\0'+b'b'*88
            await loop.sock_sendto(self.udp,response,address)
            self.assertEqual(await asyncio.wait_for(r.readexactly(2+len(response)),2),len(response).to_bytes(2,'big')+response)
        finally:
            w.close()
            await w.wait_closed()
    async def test_invalid_packet_rejected(self):
        r,w=await self.connect()
        try:
            w.write(b'GET /sakh-tcp-v1 HTTP/1.1\r\nHost: test\r\nConnection: Upgrade\r\nUpgrade: sakh-wg-tcp/1\r\n\r\n')
            await w.drain()
            await r.readuntil(b'\r\n\r\n')
            w.write(b'\0\x04bad!')
            await w.drain()
            self.assertEqual(await asyncio.wait_for(r.read(),2),b'')
        finally:
            w.close()
            await w.wait_closed()

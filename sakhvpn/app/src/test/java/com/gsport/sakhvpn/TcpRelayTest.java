package com.gsport.sakhvpn;

import org.junit.Test;
import static org.junit.Assert.*;
public class TcpRelayTest {
    @Test public void validFramesOnly(){
        byte[] handshake=new byte[148];handshake[0]=1;
        assertTrue(TcpRelay.valid(handshake,148));
        assertFalse(TcpRelay.valid(handshake,147));
        byte[] data=new byte[1312];data[0]=4;assertTrue(TcpRelay.valid(data,data.length));
        data[1]=1;assertFalse(TcpRelay.valid(data,data.length));
        assertFalse(TcpRelay.valid(new byte[5000],5000));
    }
    @Test public void rewriteEndpointKeepsOtherFields(){
        String original="[Interface]\r\nPrivateKey = test\r\nAddress = 10.78.0.2/32\r\n[Peer]\r\nPublicKey = test\r\nEndpoint = 72.56.77.232:51821\r\nAllowedIPs = 0.0.0.0/0\r\n";
        assertEquals(original.replace("72.56.77.232:51821","127.0.0.1:43210"),VpnEngine.loopback(original,43210));
    }
}

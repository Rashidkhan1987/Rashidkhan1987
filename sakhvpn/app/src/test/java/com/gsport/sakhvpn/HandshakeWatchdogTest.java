package com.gsport.sakhvpn;
import org.junit.Test;
import static org.junit.Assert.*;

public class HandshakeWatchdogTest {
    @Test public void retriesBeforeReset(){
        HandshakeWatchdog w=new HandshakeWatchdog();
        assertFalse(w.sentInitiation(0));
        assertFalse(w.sentInitiation(5000));
        assertFalse(w.sentInitiation(10000));
        assertTrue(w.sentInitiation(15000));
    }
    @Test public void responseResetsWatchdog(){
        HandshakeWatchdog w=new HandshakeWatchdog();
        assertFalse(w.sentInitiation(0));
        assertFalse(w.sentInitiation(5000));
        w.receivedResponse();
        assertFalse(w.sentInitiation(60000));
        assertFalse(w.sentInitiation(65000));
        assertTrue(w.sentInitiation(75000));
    }
}

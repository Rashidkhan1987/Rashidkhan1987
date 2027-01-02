package com.gsport.sakhvpn;

/** Per-TLS-session watchdog. Only triggers on repeated WireGuard initiation frames,
 * not on idle sessions or a mere lack of application traffic. */
final class HandshakeWatchdog {
    private static final long LIMIT_MS=12000;
    private long first=-1;
    private int attempts;
    synchronized boolean sentInitiation(long now){
        if(first<0)first=now;
        attempts++;
        return attempts>=3&&now-first>=LIMIT_MS;
    }
    synchronized void receivedResponse(){
        first=-1;attempts=0;
    }
}

package com.gsport.sakhvpn;

import android.content.Context;
import com.wireguard.android.backend.GoBackend;
import com.wireguard.android.backend.Statistics;
import com.wireguard.android.backend.Tunnel;
import java.util.HashMap;
import java.util.Map;

final class VpnEngine {
    private static VpnEngine singleton;
    static synchronized VpnEngine get(Context c){if(singleton==null)singleton=new VpnEngine(c.getApplicationContext());return singleton;}
    private final GoBackend backend;
    private final Map<String,SakhTunnel> tunnels=new HashMap<>();
    private VpnEngine(Context ctx){backend=new GoBackend(ctx);}
    private SakhTunnel tunnel(Profile p){return tunnels.computeIfAbsent(p.id,k->new SakhTunnel(p.tunnelName()));}
    synchronized boolean isUp(Profile p) throws Exception {return backend.getState(tunnel(p))==Tunnel.State.UP;}
    synchronized void set(Profile p,boolean enable) throws Exception {
        Tunnel.State result=backend.setState(tunnel(p),enable?Tunnel.State.UP:Tunnel.State.DOWN,enable?p.config:null);
        if(result!=(enable?Tunnel.State.UP:Tunnel.State.DOWN))throw new IllegalStateException();
    }
    synchronized Snapshot stats(Profile p) throws Exception {
        if(!isUp(p))return new Snapshot(false,0,0,0);
        Statistics s=backend.getStatistics(tunnel(p));
        long handshake=0;
        for(var peer:s.peers()){
            var row=s.peer(peer);
            if(row!=null)handshake=Math.max(handshake,row.latestHandshakeEpochMillis());
        }
        return new Snapshot(true,s.totalRx(),s.totalTx(),handshake);
    }
    static final class SakhTunnel implements Tunnel {
        private final String name;
        SakhTunnel(String name){this.name=name;}
        @Override public String getName(){return name;}
        @Override public void onStateChange(Tunnel.State newState){}
    }
    static final class Snapshot {
        final boolean up;final long rx,tx,handshake;
        Snapshot(boolean up,long rx,long tx,long handshake){this.up=up;this.rx=rx;this.tx=tx;this.handshake=handshake;}
    }
}

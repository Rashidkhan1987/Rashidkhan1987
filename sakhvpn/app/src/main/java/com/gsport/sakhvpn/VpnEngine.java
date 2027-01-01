package com.gsport.sakhvpn;

import android.content.Context;
import com.wireguard.android.backend.GoBackend;
import com.wireguard.android.backend.Statistics;
import com.wireguard.android.backend.Tunnel;
import com.wireguard.config.Config;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

final class VpnEngine {
    enum Mode { AUTO, WIREGUARD, TCP }
    private static VpnEngine singleton;
    static synchronized VpnEngine get(Context c){if(singleton==null)singleton=new VpnEngine(c.getApplicationContext());return singleton;}
    private final GoBackend backend;
    private final Context ctx;
    private final Map<String,SakhTunnel> tunnels=new HashMap<>();
    private volatile TcpRelay relay;
    private volatile String activeId;
    private Mode actual=Mode.WIREGUARD;
    private boolean checked,verified;
    private VpnEngine(Context ctx){this.ctx=ctx;backend=new GoBackend(ctx);}
    private SakhTunnel tunnel(Profile p){return tunnels.computeIfAbsent(p.id,k->new SakhTunnel(p.tunnelName(),p.id));}
    synchronized boolean isUp(Profile p) throws Exception {return backend.getState(tunnel(p))==Tunnel.State.UP;}
    private void state(Profile p,Tunnel.State state,Config config) throws Exception {
        if(backend.setState(tunnel(p),state,config)!=state)throw new IllegalStateException();
    }
    private void closeRelay(){if(relay!=null){relay.close();relay=null;}}
    static String loopback(String original,int port){
        if(port<1||port>65535)throw new IllegalArgumentException();
        String changed=original.replaceAll("(?im)^[ \\t]*Endpoint[ \\t]*=[^\\r\\n]*","Endpoint = 127.0.0.1:"+port);
        if(changed.equals(original))throw new IllegalArgumentException();
        return changed;
    }
    private void tcp(Profile p) throws Exception {
        if(!TcpRelay.supports(p))throw new IllegalArgumentException("No TCP transport for this server");
        TcpRelay next=new TcpRelay(ctx,p);
        try{
            // Test the authenticated TLS upgrade before replacing an active direct tunnel.
            next.start();
            Config local=Config.parse(new ByteArrayInputStream(loopback(p.text,next.port()).getBytes(StandardCharsets.UTF_8)));
            state(p,Tunnel.State.UP,local);
            relay=next;actual=Mode.TCP;
        }catch(Exception e){next.close();throw e;}
    }
    synchronized void set(Profile p,boolean enable,Mode mode) throws Exception {
        if(!enable){
            state(p,Tunnel.State.DOWN,null);closeRelay();activeId=null;checked=false;verified=false;actual=Mode.WIREGUARD;
            return;
        }
        closeRelay();checked=false;verified=false;actual=Mode.WIREGUARD;
        if(mode==Mode.TCP){
            try{tcp(p);activeId=p.id;checked=true;verified=TunnelProbe.reachable(ctx);return;}catch(Exception e){closeRelay();if(isUp(p))state(p,Tunnel.State.DOWN,null);activeId=null;throw e;}
        }
        state(p,Tunnel.State.UP,p.config);activeId=p.id;
        if(mode==Mode.AUTO){
            checked=true;verified=TunnelProbe.reachable(ctx);
            if(!verified&&TcpRelay.supports(p)){
                try{tcp(p);verified=TunnelProbe.reachable(ctx);}
                catch(Exception e){
                    closeRelay();actual=Mode.WIREGUARD;
                    state(p,Tunnel.State.UP,p.config);
                }
            }
        }
    }
    synchronized Snapshot verify(Profile p) throws Exception {
        if(isUp(p)){verified=TunnelProbe.reachable(ctx);checked=true;}
        return stats(p);
    }
    synchronized Snapshot stats(Profile p) throws Exception {
        if(!isUp(p)){if(p.id.equals(activeId)){closeRelay();activeId=null;}return new Snapshot(false,0,0,0);}
        Statistics s=backend.getStatistics(tunnel(p));
        long handshake=0;
        for(var peer:s.peers()){
            var row=s.peer(peer);
            if(row!=null)handshake=Math.max(handshake,row.latestHandshakeEpochMillis());
        }
        return new Snapshot(true,s.totalRx(),s.totalTx(),handshake,actual,checked,verified,relay!=null&&relay.online());
    }
    final class SakhTunnel implements Tunnel {
        private final String name,id;
        SakhTunnel(String name,String id){this.name=name;this.id=id;}
        @Override public String getName(){return name;}
        @Override public void onStateChange(Tunnel.State newState){
            // Stop reconnecting if Android revokes/stops the active VPN in the background.
            TcpRelay current=relay;if(newState==Tunnel.State.DOWN&&id.equals(activeId)&&current!=null)current.close();
        }
    }
    static final class Snapshot {
        final boolean up;final long rx,tx,handshake;
        final Mode mode;final boolean checked,verified,relayOnline;
        Snapshot(boolean up,long rx,long tx,long handshake){this(up,rx,tx,handshake,Mode.WIREGUARD,false,false,false);}
        Snapshot(boolean up,long rx,long tx,long handshake,Mode mode,boolean checked,boolean verified,boolean relayOnline){
            this.up=up;this.rx=rx;this.tx=tx;this.handshake=handshake;this.mode=mode;this.checked=checked;this.verified=verified;this.relayOnline=relayOnline;
        }
    }
}

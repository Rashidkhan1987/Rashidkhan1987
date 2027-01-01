package com.gsport.sakhvpn;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.SystemClock;
import java.net.URL;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import javax.net.ssl.HttpsURLConnection;

/** HTTPS RTT measured on a physical network, not through a selected VPN tunnel. */
final class Latency {
    private Latency(){}
    private static int rank(NetworkCapabilities caps,boolean active){
        if(caps==null)return -1;
        return NetworkSelection.rank(caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET),
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)&&!caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN),
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED),active,caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI));
    }
    static List<Network> networks(Context ctx){
        ConnectivityManager cm=(ConnectivityManager)ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        List<Network> result=new ArrayList<>();
        if(cm==null)return result;
        Network active=cm.getActiveNetwork();
        java.util.Map<Network,Integer> ranked=new java.util.LinkedHashMap<>();
        if(active!=null){
            int r=rank(cm.getNetworkCapabilities(active),true);if(r>=0)ranked.put(active,r);
        }
        for(Network n:cm.getAllNetworks()){
            int r=rank(cm.getNetworkCapabilities(n),n.equals(active));
            if(r>=0)ranked.put(n,r);
        }
        // Some carriers block Android's validation endpoint while HTTPS itself works.
        // Never select a VPN network; TLS must still validate the server certificate.
        result.addAll(ranked.keySet());result.sort((a,b)->Integer.compare(ranked.get(b),ranked.get(a)));
        return result;
    }
    static Network network(Context ctx){
        List<Network> candidates=networks(ctx);return candidates.isEmpty()?null:candidates.get(0);
    }
    static int measure(Context ctx,String host){
        String address=ProbePolicy.url(host);
        if(address==null)return -1;
        try{
            Network n=network(ctx);if(n==null)return -1;
            URL url=new URL(address);
            if(request(n,url)<0)return -1; // warm up TLS
            List<Integer> samples=new ArrayList<>();
            for(int i=0;i<3;i++)samples.add(request(n,url));
            return ProbePolicy.median(samples);
        }catch(Exception e){return -1;}
    }
    private static int request(Network n,URL url){
        HttpsURLConnection c=null;
        long start=SystemClock.elapsedRealtime();
        try{
            c=(HttpsURLConnection)n.openConnection(url);
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(2500);c.setReadTimeout(2500);
            c.setUseCaches(false);c.setRequestMethod("GET");
            c.setRequestProperty("Accept","text/plain");
            if(c.getResponseCode()!=200)return -1;
            try(InputStream input=c.getInputStream()){
                byte[] buf=new byte[7];int total=0,r;
                while(total<7&&(r=input.read(buf,total,7-total))!=-1)total+=r;
                if(total!=6||!"GForce".equals(new String(buf,0,total,StandardCharsets.UTF_8)))return -1;
            }
            return (int)Math.min(Integer.MAX_VALUE,SystemClock.elapsedRealtime()-start);
        }catch(Exception e){return -1;}
        finally{if(c!=null)c.disconnect();}
    }
}

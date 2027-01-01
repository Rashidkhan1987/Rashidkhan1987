package com.gsport.sakhvpn;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.SystemClock;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

/** Verify actual tunneled HTTPS to the service's own public static endpoint. Never use direct network for this check. */
final class TunnelProbe {
    static boolean reachable(Context ctx) {
        ConnectivityManager cm=(ConnectivityManager)ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        if(cm==null)return false;
        for(int attempt=0;attempt<2;attempt++){
            HttpsURLConnection c=null;
            try{
                Network n=cm.getActiveNetwork();
                NetworkCapabilities caps=n==null?null:cm.getNetworkCapabilities(n);
                if(caps==null||!caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)){
                    n=null;
                    // Android may keep the physical route as the default until a new VPN is validated.
                    // Never probe through that physical route.
                    for(Network candidate:cm.getAllNetworks()){
                        NetworkCapabilities available=cm.getNetworkCapabilities(candidate);
                        if(available!=null&&available.hasTransport(NetworkCapabilities.TRANSPORT_VPN)){
                            n=candidate;break;
                        }
                    }
                    if(n==null){SystemClock.sleep(600);continue;}
                }
                c=(HttpsURLConnection)n.openConnection(new URL("https://fitness-ai-bot-kappa.vercel.app/sakhvpn-connectivity.txt"));
                c.setConnectTimeout(3500);c.setReadTimeout(3500);c.setUseCaches(false);
                c.setInstanceFollowRedirects(false);
                if(c.getResponseCode()!=200)continue;
                try(InputStream in=c.getInputStream()){
                    byte[] b=new byte[9];int total=0,r;
                    while(total<b.length&&(r=in.read(b,total,b.length-total))!=-1)total+=r;
                    if(total==8&&"SakhVPN\n".equals(new String(b,0,total,StandardCharsets.US_ASCII)))return true;
                }
            }catch(Exception ignored){}finally{if(c!=null)c.disconnect();}
        }
        return false;
    }
}

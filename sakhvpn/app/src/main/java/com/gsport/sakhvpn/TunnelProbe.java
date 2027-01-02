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

/** Test HTTPS only on the Android VPN network, never on the physical route. */
final class TunnelProbe {
    enum Result { VERIFIED, IP_ONLY, NO_VPN_NETWORK, FAILED }
    static Result check(Context ctx) {
        ConnectivityManager cm=(ConnectivityManager)ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        if(cm==null)return Result.NO_VPN_NETWORK;
        Network n=null;
        for(int i=0;i<5&&n==null;i++){
            n=vpnNetwork(cm);
            if(n==null)SystemClock.sleep(400);
        }
        if(n==null)return Result.NO_VPN_NETWORK;
        if(request(n,"https://fitness-ai-bot-kappa.vercel.app/sakhvpn-connectivity.txt",true))return Result.VERIFIED;
        if(request(n,"https://example.com/",false))return Result.VERIFIED;
        // A successful IP request with failed hostname checks suggests DNS or hostname-specific filtering.
        if(request(n,"https://1.1.1.1/cdn-cgi/trace",false))return Result.IP_ONLY;
        return Result.FAILED;
    }
    private static Network vpnNetwork(ConnectivityManager cm){
        Network active=cm.getActiveNetwork();
        if(isVpn(cm,active))return active;
        for(Network candidate:cm.getAllNetworks())if(isVpn(cm,candidate))return candidate;
        return null;
    }
    private static boolean isVpn(ConnectivityManager cm,Network n){
        NetworkCapabilities c=n==null?null:cm.getNetworkCapabilities(n);
        return c!=null&&c.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
    }
    private static boolean request(Network n,String url,boolean own){
        HttpsURLConnection c=null;
        try{
            c=(HttpsURLConnection)n.openConnection(new URL(url));
            c.setConnectTimeout(3500);c.setReadTimeout(3500);c.setUseCaches(false);
            c.setInstanceFollowRedirects(false);
            if(c.getResponseCode()!=200)return false;
            if(!own)return true;
            try(InputStream in=c.getInputStream()){
                byte[] b=new byte[9];int total=0,r;
                while(total<b.length&&(r=in.read(b,total,b.length-total))>0)total+=r;
                return total==8&&"SakhVPN\n".equals(new String(b,0,total,StandardCharsets.US_ASCII));
            }
        }catch(Exception ignored){return false;}finally{if(c!=null)c.disconnect();}
    }
}

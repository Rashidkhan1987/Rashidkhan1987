package com.gsport.sakhvpn;

import android.content.Context;
import android.net.Network;
import org.json.JSONArray;
import org.json.JSONObject;
import com.wireguard.crypto.KeyPair;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;

/** The server receives only a device public key. The private key and capability remain encrypted locally. */
final class BundleClient {
    private static final String API="https://fitness-ai-bot-kappa.vercel.app/api/miniapp";
    static final class Denied extends Exception {}
    static final class Rejected extends Exception {
        final int status;
        Rejected(int status){this.status=status;}
    }
    static String claimFailure(Exception error){
        if(error instanceof Denied)return "Ссылка недействительна (403). Обнови Gsport VPN и попробуй новую ссылку.";
        if(error instanceof Rejected){
            int status=((Rejected)error).status;
            if(status==409)return "Подписка изменилась (409). Обнови раздел VPN в Gsport.";
            if(status==429)return "Слишком много запросов (429). Подожди минуту.";
            if(status>=500)return "Сервер привязки временно недоступен ("+status+"). Попробуй через минуту.";
            return "Сервер отклонил привязку ("+status+"). Сообщи этот код администратору.";
        }
        if(error instanceof IOException)return "Нет связи с сервером привязки. Проверь интернет или попробуй другую сеть (сбой HTTPS).";
        return "Не удалось обработать ответ сервера. Обнови Gsport VPN и попробуй снова.";
    }
    static final class Session {
        final String token,privateKey,id,ip;
        final long until;
        final boolean active;
        final JSONArray regions;
        final List<Profile> profiles=new ArrayList<>();
        Session(String token,String privateKey,String id,JSONObject data) throws Exception {
            if(!token.matches("bundle\\.[a-f0-9]{16}\\.[012]\\.[a-f0-9]{64}"))throw new IllegalArgumentException();
            this.token=token;this.privateKey=privateKey;this.id=UUID.fromString(id).toString();
            ip=data.getString("ip");if(!ip.matches("10\\.78\\.0\\.[0-9]{1,3}/32"))throw new IllegalArgumentException();
            until=data.getLong("until");active=data.getBoolean("active");
            regions=data.getJSONArray("regions");if(regions.length()>4)throw new IllegalArgumentException();
            Set<String> seen=new HashSet<>();
            for(int i=0;i<regions.length();i++){
                JSONObject r=regions.getJSONObject(i);
                String country=r.getString("region").toUpperCase(Locale.ROOT);
                if(!country.matches("JP|NL|SG|DE")||!seen.add(country))throw new IllegalArgumentException();
                String pub=r.getString("pub"),endpoint=r.getString("endpoint");
                if(!pub.matches("[A-Za-z0-9+/]{43}=")||!endpoint.matches("(?:[0-9]{1,3}\\.){3}[0-9]{1,3}:51821"))throw new IllegalArgumentException();
                String config="[Interface]\nPrivateKey = "+privateKey+"\nAddress = "+ip+"\nDNS = 1.1.1.1, 8.8.8.8\nMTU = 1280\n\n[Peer]\nPublicKey = "+pub+"\nEndpoint = "+endpoint+"\nAllowedIPs = 0.0.0.0/0, ::/0\nPersistentKeepalive = 25\n";
                profiles.add(new Profile(UUID.nameUUIDFromBytes((id+":"+country).getBytes(StandardCharsets.UTF_8)).toString(),country,config));
            }
        }
        boolean usable(){return active&&until>System.currentTimeMillis();}
        boolean contains(String id){for(Profile p:profiles)if(p.id.equals(id))return true;return false;}
        JSONObject json() throws Exception{return new JSONObject().put("token",token).put("privateKey",privateKey).put("id",id).put("ip",ip).put("until",until).put("active",active).put("regions",regions);}
        static Session parse(String raw) throws Exception {
            JSONObject data=new JSONObject(raw);return new Session(data.getString("token"),data.getString("privateKey"),data.getString("id"),data);
        }
        Session disabled() throws Exception {return new Session(token,privateKey,id,json().put("active",false));}
    }
    static Session claim(Context c,String ticket) throws Exception{
        KeyPair pair=new KeyPair();
        JSONObject response=request(c,new JSONObject().put("action","vpn_bundle_claim").put("ticket",ticket)
            .put("key",pair.getPublicKey().toBase64()).put("consent",true),null);
        return new Session(response.getString("token"),pair.getPrivateKey().toBase64(),UUID.randomUUID().toString(),response);
    }
    static Session sync(Context c,Session old) throws Exception{
        try{
            JSONObject response=request(c,new JSONObject().put("action","vpn_bundle_sync"),old.token);
            return new Session(old.token,old.privateKey,old.id,response);
        }catch(Denied denied){return old.disabled();}
    }
    private static JSONObject request(Context ctx,JSONObject body,String token) throws Exception{
        // Use Android's default route, including an existing working VPN.
        // If transport fails, try a validated physical network. Reuse the exact
        // body/key on retry: the server treats a repeated signed claim idempotently.
        return BundleTransport.retry(()->requestOnce(body,token,null),
            ()->requestOnce(body,token,Latency.network(ctx)));
    }
    private static JSONObject requestOnce(JSONObject body,String token,Network network) throws Exception{
        URL url=new URL(API);
        HttpsURLConnection c=(HttpsURLConnection)(network==null?url.openConnection():network.openConnection(url));
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(20000);c.setUseCaches(false);
            c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
            if(token!=null)c.setRequestProperty("Authorization","Bearer "+token);
            byte[] data=body.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(data.length);
            try(java.io.OutputStream out=c.getOutputStream()){out.write(data);}
            int status=c.getResponseCode();if(status==403)throw new Denied();if(status!=200)throw new Rejected(status);
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[4096];int k;while((k=in.read(buf))!=-1){if(out.size()+k>65536)throw new IllegalStateException();out.write(buf,0,k);}
                return new JSONObject(out.toString(StandardCharsets.UTF_8.name()));
            }
        }finally{c.disconnect();}
    }
}

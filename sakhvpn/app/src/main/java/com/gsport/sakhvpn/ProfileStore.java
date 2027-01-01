package com.gsport.sakhvpn;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.List;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Profile private keys never leave device storage through the app. */
final class ProfileStore {
    private static final String ALIAS="sakhvpn.profile.aes.v1";
    private final SharedPreferences prefs;
    ProfileStore(Context c) {prefs=c.getSharedPreferences("sakhvpn_encrypted_v1",Context.MODE_PRIVATE);}
    private SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias(ALIAS))return (SecretKey)ks.getKey(ALIAS,null);
        KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).setRandomizedEncryptionRequired(true).build());
        return kg.generateKey();
    }
    List<Profile> load() throws Exception {
        String raw=read("payload");
        List<Profile> result=new ArrayList<>();
        if(raw==null)return result;
        JSONArray a=new JSONArray(raw);
        for(int i=0;i<a.length();i++){
            JSONObject row=a.getJSONObject(i);
            result.add(new Profile(row.getString("id"),row.getString("country"),row.getString("config")));
        }
        return result;
    }
    BundleClient.Session loadBundle() throws Exception {
        String raw=read("bundle");return raw==null?null:BundleClient.Session.parse(raw);
    }
    void saveBundle(BundleClient.Session s) throws Exception {write("bundle",s.json().toString());}
    /** Forget only this phone's encrypted subscription. Manual profiles remain intact. */
    void clearBundle() throws Exception {
        if(!prefs.edit().remove("bundle").commit())throw new IllegalStateException();
    }
    private String read(String name) throws Exception {
        String stored=prefs.getString(name,null);
        if(stored==null)return null;
        String[] fields=stored.split(":",2);
        if(fields.length!=2)throw new IllegalStateException();
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(fields[0],Base64.NO_WRAP)));
        byte[] raw=c.doFinal(Base64.decode(fields[1],Base64.NO_WRAP));
        return new String(raw,StandardCharsets.UTF_8);
    }
    void save(List<Profile> profiles) throws Exception {
        JSONArray a=new JSONArray();
        for(Profile p:profiles)a.put(new JSONObject().put("id",p.id).put("country",p.country).put("config",p.text));
        write("payload",a.toString());
    }
    private void write(String name,String raw) throws Exception {
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
        byte[] sealed=c.doFinal(raw.getBytes(StandardCharsets.UTF_8));
        if(!prefs.edit().putString(name,Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(sealed,Base64.NO_WRAP)).commit())throw new IllegalStateException();
    }
}

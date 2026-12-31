package com.gsport.sakhvpn;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Only contact global IPv4 literal endpoints from user-imported profiles. */
final class ProbePolicy {
    private ProbePolicy() {}
    static String url(String host) {
        if (host == null || !host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) return null;
        String[] parts = host.split("\\.");
        int[] p = new int[4];
        for (int i=0;i<4;i++) {
            try { p[i]=Integer.parseInt(parts[i]); } catch(NumberFormatException e) {return null;}
            if(p[i]>255 || !parts[i].equals(Integer.toString(p[i]))) return null;
        }
        int a=p[0], b=p[1], c=p[2];
        if(a==0||a>=224||a==10||a==127||(a==100&&b>=64&&b<=127)||(a==169&&b==254)
            ||(a==172&&b>=16&&b<=31)||(a==192&&(b==168||b==0||b==88&&c==99))
            ||(a==198&&(b==18||b==19||b==51&&c==100))||(a==203&&b==0&&c==113))return null;
        return "https://"+host+"/gforce-ping";
    }
    static int median(List<Integer> samples) {
        List<Integer> ok=new ArrayList<>();
        for(Integer ms:samples)if(ms!=null&&ms>=0)ok.add(ms);
        if(ok.isEmpty())return -1;
        Collections.sort(ok);
        int middle=ok.size()/2;
        return ok.size()%2==0?(int)(((long)ok.get(middle-1)+ok.get(middle))/2):ok.get(middle);
    }
}

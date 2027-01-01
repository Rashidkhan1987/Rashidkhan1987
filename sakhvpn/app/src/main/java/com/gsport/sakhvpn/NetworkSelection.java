package com.gsport.sakhvpn;

/** Android validation is a preference, not a requirement for a verified TLS connection. */
final class NetworkSelection {
    private NetworkSelection(){}
    static int rank(boolean internet,boolean notVpn,boolean validated,boolean active,boolean wifi){
        if(!internet||!notVpn)return -1;
        return (active?8:0)+(validated?4:0)+(wifi?2:0);
    }
}

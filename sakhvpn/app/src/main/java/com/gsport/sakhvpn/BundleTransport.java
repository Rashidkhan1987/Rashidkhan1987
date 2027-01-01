package com.gsport.sakhvpn;

import java.io.IOException;

/** Retry a transport failure once, with exactly the same signed claim. */
final class BundleTransport {
    private BundleTransport(){}
    interface Request<T>{T run() throws Exception;}
    static <T> T retry(Request<T> primary,Request<T> fallback) throws Exception {
        try{return primary.run();}
        catch(IOException transport){return fallback.run();}
    }
}

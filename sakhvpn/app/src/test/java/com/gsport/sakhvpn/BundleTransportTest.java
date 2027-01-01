package com.gsport.sakhvpn;

import java.io.IOException;
import java.net.SocketTimeoutException;
import org.junit.Test;
import static org.junit.Assert.*;

public class BundleTransportTest {
    @Test public void defaultRouteSuccessDoesNotRetry() throws Exception {
        assertEquals("ok",BundleTransport.retry(()->"ok",()->{throw new AssertionError("unexpected retry");}));
    }
    @Test public void networkTimeoutRetriesExactlyOnce() throws Exception {
        int[] attempts={0};
        String result=BundleTransport.retry(()->{attempts[0]++;throw new SocketTimeoutException();},
            ()->{attempts[0]++;return "same claim";});
        assertEquals("same claim",result);assertEquals(2,attempts[0]);
    }
    @Test public void explicitHttpDenialIsNotRetried() throws Exception {
        Exception denied=new Exception("403");
        try{BundleTransport.retry(()->{throw denied;},()->{throw new AssertionError("unexpected retry");});fail();}
        catch(Exception e){assertSame(denied,e);}
    }
    @Test public void failedFallbackReturnsOnlyTheFailure() throws Exception {
        int[] attempts={0};
        try{BundleTransport.retry(()->{attempts[0]++;throw new IOException();},
            ()->{attempts[0]++;throw new IOException();});fail();}
        catch(IOException expected){assertEquals(2,attempts[0]);}
    }
}

package com.gsport.sakhvpn;
import org.junit.Test;
import java.util.Arrays;
import static org.junit.Assert.*;
public class ProbePolicyTest {
    @Test public void globalAddressOnly(){
        assertEquals("https://72.56.77.232/gforce-ping",ProbePolicy.url("72.56.77.232"));
        for(String bad:Arrays.asList("127.0.0.1","10.0.0.1","192.168.1.1","169.254.169.254","100.64.0.1","192.0.2.1","224.0.0.1","1.2.3.256","1.02.3.4","example.com","1.2.3.4:443","https://1.2.3.4"))assertNull(ProbePolicy.url(bad));
    }
    @Test public void measuredMedianAndFailures(){
        assertEquals(65,ProbePolicy.median(Arrays.asList(100,50,65)));
        assertEquals(75,ProbePolicy.median(Arrays.asList(-1,50,100)));
        assertEquals(-1,ProbePolicy.median(Arrays.asList(-1,-1)));
    }
}

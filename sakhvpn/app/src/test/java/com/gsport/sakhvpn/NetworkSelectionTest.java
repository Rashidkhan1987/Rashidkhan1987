package com.gsport.sakhvpn;

import org.junit.Test;
import static org.junit.Assert.*;

public class NetworkSelectionTest {
    @Test public void physicalUnvalidatedInternetIsUsable(){
        assertTrue(NetworkSelection.rank(true,true,false,true,false)>=0);
    }
    @Test public void vpnAndLocalOnlyNetworksAreExcluded(){
        assertEquals(-1,NetworkSelection.rank(true,false,true,true,true));
        assertEquals(-1,NetworkSelection.rank(false,true,true,true,true));
    }
    @Test public void activePhysicalNetworkWins(){
        assertTrue(NetworkSelection.rank(true,true,false,true,false)>
                   NetworkSelection.rank(true,true,true,false,true));
    }
    @Test public void validatedFallbackPreferredOverUnvalidated(){
        assertTrue(NetworkSelection.rank(true,true,true,false,false)>
                   NetworkSelection.rank(true,true,false,false,true));
    }
}

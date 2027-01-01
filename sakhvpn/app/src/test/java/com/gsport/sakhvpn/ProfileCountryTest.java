package com.gsport.sakhvpn;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class ProfileCountryTest {
    @Test public void registeredLocationsAreRecognizedWithoutAnotherDialog(){
        assertEquals("JP",Profile.countryForHost("167.179.66.114"));
        assertEquals("NL",Profile.countryForHost("72.56.77.232"));
        assertEquals("OTHER",Profile.countryForHost("192.0.2.1"));
        assertEquals("OTHER",Profile.countryForHost("167.179.66.114.example.test"));
    }
}

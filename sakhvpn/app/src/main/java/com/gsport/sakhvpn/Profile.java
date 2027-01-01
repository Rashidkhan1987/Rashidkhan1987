package com.gsport.sakhvpn;

import com.wireguard.config.Config;
import com.wireguard.config.InetEndpoint;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

final class Profile {
    static final int LIMIT=65536;
    final String id, country, host, text;
    final Config config;
    Profile(String id,String country,String text) throws Exception {
        if(text==null||text.getBytes(StandardCharsets.UTF_8).length>LIMIT)throw new IllegalArgumentException();
        this.config=Config.parse(new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
        if(config.getPeers().size()!=1 || config.getPeers().get(0).getEndpoint().isEmpty())throw new IllegalArgumentException();
        InetEndpoint e=config.getPeers().get(0).getEndpoint().get();
        this.host=e.getHost();
        this.id=id==null?UUID.randomUUID().toString():UUID.fromString(id).toString();
        this.country=country==null?countryForHost(host):country;
        this.text=text;
    }
    static String countryForHost(String host){
        if("72.56.77.232".equals(host))return "NL";
        if("167.179.66.114".equals(host))return "JP";
        return "OTHER";
    }
    private Profile(Profile source,String country){this.id=source.id;this.country=country;this.host=source.host;this.text=source.text;this.config=source.config;}
    Profile withCountry(String country){return new Profile(this,country);}
    String tunnelName(){return "sv"+id.replace("-","").substring(0,12);}
    String countryName(){
        switch(country){case "NL": return "Нидерланды";case "JP": return "Япония";case "SG": return "Сингапур";case "DE":return "Германия";default:return "Своя локация";}
    }
    String city(){switch(country){case "NL":return "Амстердам";case "JP":return "Токио";case "SG":return "Сингапур";case "DE":return "Франкфурт";default:return "WireGuard";}}
    String flag(){switch(country){case "NL":return "🇳🇱";case "JP":return "🇯🇵";case "SG":return "🇸🇬";case "DE":return "🇩🇪";default:return "🌐";}}
}

package com.gsport.sakhvpn;

import android.content.Context;
import android.net.Network;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.List;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/** Local relay for already encrypted WireGuard packets. The upstream uses verified TLS 443. */
final class TcpRelay implements AutoCloseable {
    private static final int MAX=4096;
    private final String host;
    private final Context ctx;
    private final DatagramSocket udp;
    private volatile Session session;
    private volatile long generation;
    private volatile SocketAddress source;
    private volatile boolean closed;
    private Thread sender,receiver;

    static boolean supports(Profile p){
        return p!=null&&supportsEndpoint(p.country,p.host,p.config.getPeers().get(0).getEndpoint().get().getPort());
    }
    static boolean supportsEndpoint(String country,String host,int port){
        return port==51821&&ProbePolicy.url(host)!=null&&
            ("72.56.77.232".equals(host)||"JP".equals(country)||"NL".equals(country)||"SG".equals(country)||"DE".equals(country));
    }
    TcpRelay(Context c,Profile profile) throws IOException {
        if(!supports(profile))throw new IllegalArgumentException("Unsupported TCP endpoint");
        host=profile.host;
        ctx=c.getApplicationContext();
        udp=new DatagramSocket(new InetSocketAddress(InetAddress.getByName("127.0.0.1"),0));
    }
    int port(){return udp.getLocalPort();}
    long generation(){return generation;}
    boolean online(){return !closed&&session!=null;}
    void start() throws IOException {
        try{
            session=open();generation++;
            sender=new Thread(this::sendLoop,"sakh-tcp-send");
            receiver=new Thread(this::receiveLoop,"sakh-tcp-receive");
            sender.setDaemon(true);receiver.setDaemon(true);sender.start();receiver.start();
        }catch(IOException|RuntimeException e){close();throw e;}
    }
    private enum Stage { NETWORK, CONNECT, TLS, UPGRADE }
    private static final class TransportFailure extends IOException {
        final Stage stage;
        TransportFailure(Stage stage,Throwable cause){super(stage.name(),cause);this.stage=stage;}
    }
    static String failureMessage(Throwable error){
        if(error instanceof TransportFailure){
            switch(((TransportFailure)error).stage){
                case NETWORK:return "Android не предоставил доступную физическую сеть. Проверь Wi-Fi или мобильные данные.";
                case CONNECT:return "Нет TCP-соединения с сервером (порт 443). Попробуй другую сеть или локацию.";
                case TLS:return "Не удалось проверить защищённое TLS-соединение. Проверь дату и время телефона, сеть и сертификат сервера.";
                case UPGRADE:return "HTTPS доступен, но сервер не подтвердил TCP-туннель. Сообщи администратору: TCP Upgrade.";
            }
        }
        return "Не удалось запустить VPN-туннель. Проверь системное разрешение VPN и отключи другие VPN-приложения.";
    }
    private Session open() throws IOException {
        List<Network> candidates=Latency.networks(ctx);
        if(candidates.isEmpty())throw new TransportFailure(Stage.NETWORK,null);
        IOException first=null;
        for(int i=0;i<Math.min(2,candidates.size());i++){
            if(closed)throw new IOException("Closed");
            try{return open(candidates.get(i));}
            catch(IOException error){if(first==null)first=error;}
        }
        throw first!=null?first:new TransportFailure(Stage.NETWORK,null);
    }
    private Session open(Network net) throws IOException {
        Socket raw=null;
        SSLSocket tls=null;Stage stage=Stage.CONNECT;
        try{
            raw=net.getSocketFactory().createSocket();
            raw.connect(new InetSocketAddress(host,443),5000);
            raw.setSoTimeout(5000);raw.setTcpNoDelay(true);
            stage=Stage.TLS;
            tls=(SSLSocket)((SSLSocketFactory)SSLSocketFactory.getDefault()).createSocket(raw,host,443,true);
            SSLParameters p=tls.getSSLParameters();
            p.setEndpointIdentificationAlgorithm("HTTPS");
            tls.setSSLParameters(p);tls.setSoTimeout(5000);
            tls.startHandshake();
            stage=Stage.UPGRADE;
            DataInputStream in=new DataInputStream(new BufferedInputStream(tls.getInputStream()));
            DataOutputStream out=new DataOutputStream(new BufferedOutputStream(tls.getOutputStream()));
            out.write(("GET /sakh-tcp-v1 HTTP/1.1\r\nHost: "+host+"\r\nConnection: Upgrade\r\nUpgrade: sakh-wg-tcp/1\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            out.flush();
            StringBuilder headers=new StringBuilder();
            while(headers.length()<4096){
                int b=in.read();if(b<0)throw new IOException("No upgrade");
                headers.append((char)b);
                int n=headers.length();
                if(n>=4&&headers.substring(n-4).equals("\r\n\r\n"))break;
            }
            String h=headers.toString().toLowerCase(Locale.ROOT);
            if(!h.startsWith("http/1.1 101 ")||!h.contains("\r\nupgrade: sakh-wg-tcp/1\r\n")||!h.endsWith("\r\n\r\n"))
                throw new IOException("TCP transport unavailable");
            tls.setSoTimeout(140000);
            if(closed)throw new IOException("Closed");
            return new Session(tls,in,out);
        }catch(IOException|RuntimeException e){
            try{if(tls!=null)tls.close();else if(raw!=null)raw.close();}catch(IOException ignored){}
            throw new TransportFailure(stage,e);
        }
    }
    static boolean valid(byte[] b,int n){
        if(b==null||n<4||n>MAX||n>b.length||b[1]!=0||b[2]!=0||b[3]!=0)return false;
        return (b[0]==1&&n==148)||(b[0]==2&&n==92)||(b[0]==3&&n==64)||(b[0]==4&&n>=32&&n%16==0);
    }
    private void sendLoop(){
        byte[] b=new byte[MAX+1];
        while(!closed){
            try{
                DatagramPacket packet=new DatagramPacket(b,b.length);udp.receive(packet);
                if(!valid(b,packet.getLength()))continue;
                SocketAddress addr=packet.getSocketAddress();
                if(source==null){
                    if(b[0]!=1)continue;
                    source=addr;
                }
                if(!source.equals(addr))continue;
                Session s=session;
                if(s==null)continue;
                if(b[0]==1&&s.watchdog.sentInitiation(android.os.SystemClock.elapsedRealtime())){invalidate(s);continue;}
                try{s.out.writeShort(packet.getLength());s.out.write(b,0,packet.getLength());s.out.flush();}
                catch(IOException e){invalidate(s);}
            }catch(IOException|RuntimeException e){if(!closed)close();}
        }
    }
    private void receiveLoop(){
        long retry=1000;
        while(!closed){
            Session s=session;
            if(s==null){
                try{
                    Thread.sleep(retry);if(closed)return;
                    Session next=open();
                    synchronized(this){if(closed)next.close();else{generation++;session=next;}}
                    retry=1000;
                }catch(InterruptedException e){return;}
                catch(IOException|RuntimeException e){retry=Math.min(8000,retry*2);}
                continue;
            }
            try{
                int size=s.in.readUnsignedShort();
                if(size<4||size>MAX)throw new IOException("Invalid frame length");
                byte[] b=new byte[size];s.in.readFully(b);
                if(!valid(b,size))throw new IOException("Invalid frame");
                if(b[0]==2)s.watchdog.receivedResponse();
                SocketAddress addr=source;
                if(addr!=null)udp.send(new DatagramPacket(b,size,addr));
            }catch(IOException|RuntimeException e){invalidate(s);}
        }
    }
    private synchronized void invalidate(Session s){
        if(session==s){session=null;s.close();}
    }
    @Override public synchronized void close(){
        if(closed)return;closed=true;
        udp.close();
        if(session!=null){session.close();session=null;}
        if(sender!=null)sender.interrupt();if(receiver!=null)receiver.interrupt();
    }
    private static final class Session {
        final SSLSocket socket;final DataInputStream in;final DataOutputStream out;
        final HandshakeWatchdog watchdog=new HandshakeWatchdog();
        Session(SSLSocket s,DataInputStream i,DataOutputStream o){socket=s;in=i;out=o;}
        void close(){try{socket.close();}catch(IOException ignored){}}
    }
}

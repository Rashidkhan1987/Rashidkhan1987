package com.gsport.sakhvpn;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import java.nio.ByteBuffer;
import org.junit.Test;
import static org.junit.Assert.*;

public class QrDecoderTest {
    private static final String SAMPLE="[Interface]\nPrivateKey = TEST_ONLY_DUMMY\nAddress = 10.0.0.2/32\n[Peer]\nPublicKey = TEST_ONLY_PUBLIC\nEndpoint = 192.0.2.1:51820\nAllowedIPs = 0.0.0.0/0";
    private BitMatrix qr() throws Exception{return new QRCodeWriter().encode(SAMPLE,BarcodeFormat.QR_CODE,320,320);}
    @Test public void decodesGalleryAndRotatedCameraQr() throws Exception{
        BitMatrix m=qr();int w=m.getWidth(),h=m.getHeight();
        int[] pixels=new int[w*h];byte[] rotated=new byte[w*h];byte[] inverse=new byte[w*h];
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            boolean black=m.get(x,y);pixels[y*w+x]=black?0xff000000:0xffffffff;
            rotated[x*h+(h-1-y)]=(byte)(black?0:255);inverse[y*w+x]=(byte)(black?255:0);
        }
        assertEquals(SAMPLE,QrDecoder.pixels(pixels,w,h));
        assertEquals(SAMPLE,QrDecoder.luma(rotated,h,w));
        assertEquals(SAMPLE,QrDecoder.luma(inverse,w,h));
    }
    @Test public void badFramesDoNotCrashOrProduceText(){
        assertNull(QrDecoder.pixels(new int[16],4,4));
        assertNull(QrDecoder.luma(new byte[16],4,4));
        assertNull(QrDecoder.luma(new byte[1],99999,99999));
        assertNull(QrDecoder.copyLuma(ByteBuffer.allocate(3),4,1,0,0,4,4));
    }
    @Test public void copiesCameraRowsCorrectly(){
        ByteBuffer plane=ByteBuffer.wrap(new byte[]{0,1,2,3,4,99,5,6,7,8,9,99,10,11,12,13,14,99});
        assertArrayEquals(new byte[]{6,7,11,12},QrDecoder.copyLuma(plane,6,1,1,1,2,2));
        assertArrayEquals(new byte[]{1,3,6,8},QrDecoder.copyLuma(ByteBuffer.wrap(new byte[]{1,99,3,99,0,0,6,99,8,99,0,0}),6,2,0,0,2,2));
    }
}

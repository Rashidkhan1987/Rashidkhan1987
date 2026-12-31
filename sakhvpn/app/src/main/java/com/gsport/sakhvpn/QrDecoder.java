package com.gsport.sakhvpn;

import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.EnumMap;

/** QR only, decoded locally. Do not log decoded profile contents. */
final class QrDecoder {
    private static final int MAX_PIXELS=4_500_000;
    private QrDecoder(){}
    static String pixels(int[] colors,int w,int h){
        if(!valid(w,h)||colors==null||colors.length!=(long)w*h)return null;
        return decode(new RGBLuminanceSource(w,h,colors));
    }
    static String luma(byte[] bytes,int w,int h){
        if(!valid(w,h)||bytes==null||bytes.length!=(long)w*h)return null;
        return decode(new PlanarYUVLuminanceSource(bytes,w,h,0,0,w,h,false));
    }
    private static boolean valid(int w,int h){return w>0&&h>0&&(long)w*h<=MAX_PIXELS;}
    // Camera Y planes can have row padding and non-unit pixel stride.
    static byte[] copyLuma(ByteBuffer buffer,int rowStride,int pixelStride,int left,int top,int w,int h){
        if(buffer==null||!valid(w,h)||left<0||top<0||rowStride<=0||pixelStride<=0)return null;
        ByteBuffer b=buffer.duplicate();
        long start=(long)b.position()+((long)top*rowStride)+((long)left*pixelStride);
        long last=start+(long)(h-1)*rowStride+(long)(w-1)*pixelStride;
        if(start<0||last>=b.limit()||(long)(left+w-1)*pixelStride>=rowStride)return null;
        byte[] result=new byte[w*h];
        for(int y=0;y<h;y++){
            int pos=(int)(start+(long)y*rowStride);
            if(pixelStride==1){b.position(pos);b.get(result,y*w,w);}
            else for(int x=0;x<w;x++)result[y*w+x]=b.get(pos+x*pixelStride);
        }
        return result;
    }
    private static String decode(LuminanceSource source){
        EnumMap<DecodeHintType,Object> hints=new EnumMap<>(DecodeHintType.class);
        hints.put(DecodeHintType.TRY_HARDER,Boolean.TRUE);
        hints.put(DecodeHintType.CHARACTER_SET,"UTF-8");
        for(int i=0;i<2;i++){
            try{
                String text=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(i==0?source:source.invert())),hints).getText();
                if(text!=null&&!text.isEmpty()&&text.getBytes(StandardCharsets.UTF_8).length<=Profile.LIMIT)return text;
            }catch(ReaderException|RuntimeException ignored){}
        }
        return null;
    }
}

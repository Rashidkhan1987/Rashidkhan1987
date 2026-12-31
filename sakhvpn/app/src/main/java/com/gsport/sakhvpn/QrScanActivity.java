package com.gsport.sakhvpn;

import android.Manifest;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.util.Size;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.ComponentActivity;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Private, lifecycle-bound QR capture screen; all frames stay on the phone. */
public final class QrScanActivity extends ComponentActivity {
    static final String EXTRA_QR="com.gsport.sakhvpn.QR_CONTENT";
    static final String EXTRA_PICK_IMAGE="com.gsport.sakhvpn.PICK_QR_IMAGE";
    private static final int CAMERA=201,YELLOW=0xffffd500,BG=0xff0c0d10;
    private final ExecutorService decode=Executors.newSingleThreadExecutor();
    private final AtomicBoolean completed=new AtomicBoolean(false);
    private volatile boolean disposed;
    private PreviewView view;
    private ProcessCameraProvider provider;
    private ImageAnalysis analysis;
    private Preview preview;
    private TextView hint;
    private boolean starting;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE|WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(BG);getWindow().setNavigationBarColor(BG);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(BG);
        int padding=dp(12);root.setPadding(padding,padding,padding,padding);
        if(Build.VERSION.SDK_INT>=30){
            root.setOnApplyWindowInsetsListener((v,insets)->{
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                root.setPadding(padding+bars.left,padding+bars.top,padding+bars.right,padding+bars.bottom);
                return insets;
            });
        }
        LinearLayout top=new LinearLayout(this);top.setGravity(Gravity.CENTER_VERTICAL);
        Button back=new Button(this);back.setText("‹ Назад");back.setOnClickListener(v->finish());top.addView(back);
        TextView title=label("Сканировать QR",19,Color.WHITE);title.setGravity(Gravity.CENTER);
        top.addView(title,new LinearLayout.LayoutParams(0,dp(48),1));root.addView(top);
        hint=label("Наведи камеру на QR профиля WireGuard",15,Color.WHITE);
        hint.setGravity(Gravity.CENTER);hint.setPadding(0,dp(8),0,dp(10));root.addView(hint);
        // The compatible preview mode avoids relying on a separate SurfaceView window.
        view=new PreviewView(this);view.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        view.setScaleType(PreviewView.ScaleType.FIT_CENTER);
        root.addView(view,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1));
        Button image=new Button(this);image.setText("Выбрать QR из галереи");image.setTextColor(BG);
        image.setBackgroundTintList(android.content.res.ColorStateList.valueOf(YELLOW));
        image.setOnClickListener(v->pickImage());root.addView(image,new LinearLayout.LayoutParams(-1,dp(54)));
        setContentView(root);
        if(ContextCompat.checkSelfPermission(this,Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)startCamera();
        else requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA);
    }
    private int dp(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
    private TextView label(String text,int sp,int color){TextView t=new TextView(this);t.setText(text);t.setTextSize(sp);t.setTextColor(color);return t;}
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(code,permissions,grants);
        if(code==CAMERA){
            if(grants.length>0&&grants[0]==PackageManager.PERMISSION_GRANTED)startCamera();
            else cameraError("Доступ к камере не разрешён. Можно выбрать QR из галереи.");
        }
    }
    private void startCamera(){
        if(starting||disposed||completed.get())return;
        starting=true;
        try{
            ListenableFuture<ProcessCameraProvider> task=ProcessCameraProvider.getInstance(this);
            task.addListener(()->{
                if(disposed||completed.get()||isFinishing())return;
                try{
                    provider=task.get();
                    CameraSelector selector=provider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)?CameraSelector.DEFAULT_BACK_CAMERA:CameraSelector.DEFAULT_FRONT_CAMERA;
                    preview=new Preview.Builder().build();
                    preview.setSurfaceProvider(view.getSurfaceProvider());
                    analysis=new ImageAnalysis.Builder()
                        .setTargetResolution(new Size(1280,720))
                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build();
                    analysis.setAnalyzer(decode,this::readFrame);
                    provider.bindToLifecycle(this,selector,preview,analysis);
                }catch(Exception|LinkageError e){cameraError("Не удалось запустить камеру. Выбери QR из галереи.");}
            },ContextCompat.getMainExecutor(this));
        }catch(Exception|LinkageError e){cameraError("Камера недоступна. Выбери QR из галереи.");}
    }
    private void readFrame(ImageProxy frame){
        try{
            if(disposed||completed.get())return;
            Rect r=frame.getCropRect();
            ImageProxy.PlaneProxy[] planes=frame.getPlanes();
            if(planes.length==0)return;
            ImageProxy.PlaneProxy y=planes[0];
            byte[] luma=QrDecoder.copyLuma(y.getBuffer(),y.getRowStride(),y.getPixelStride(),r.left,r.top,r.width(),r.height());
            String result=QrDecoder.luma(luma,r.width(),r.height());
            if(result!=null&&completed.compareAndSet(false,true))runOnUiThread(()->{
                if(disposed||isFinishing())return;
                setResult(RESULT_OK,new Intent().putExtra(EXTRA_QR,result));finish();
            });
        }catch(RuntimeException ignored){}finally{frame.close();}
    }
    private void cameraError(String message){
        if(disposed||isFinishing()||completed.get())return;
        hint.setText(message);
        new AlertDialog.Builder(this).setTitle("Камера недоступна").setMessage(message)
            .setPositiveButton("Галерея",(d,w)->pickImage()).setNegativeButton("Закрыть",null).show();
    }
    private void pickImage(){if(completed.compareAndSet(false,true)){setResult(RESULT_CANCELED,new Intent().putExtra(EXTRA_PICK_IMAGE,true));finish();}}
    @Override protected void onDestroy(){
        disposed=true;
        try{if(analysis!=null)analysis.clearAnalyzer();if(provider!=null&&analysis!=null&&preview!=null)provider.unbind(preview,analysis);}catch(RuntimeException ignored){}
        decode.shutdownNow();super.onDestroy();
    }
}

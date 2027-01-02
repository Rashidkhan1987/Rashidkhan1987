package com.gsport.sakhvpn;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.net.VpnService;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.widget.*;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Standalone SakhVPN client; imports existing, individually issued WireGuard profiles. */
public final class MainActivity extends Activity {
    private static final int BG=0xff0c0d10,CARD=0xff181a20,LINE=0xff2a2d35,WHITE=0xfff7f8fb,MUTED=0xffa4a8b4,YELLOW=0xffffd500,GREEN=0xff67e2a2,RED=0xffff9a92;
    private static final int FILE=101,VPN=102,QR_CAMERA=103,QR_IMAGE=104;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final ExecutorService work=Executors.newSingleThreadExecutor();
    // Serialize encrypted profile operations even across Activity recreation.
    private static final ExecutorService PROFILE_IO=Executors.newSingleThreadExecutor();
    private final ExecutorService pingPool=Executors.newFixedThreadPool(3);
    private final Map<String,Integer> pings=new HashMap<>();
    private final Map<String,Long> measured=new HashMap<>();
    private final List<Profile> profiles=new ArrayList<>();
    private ProfileStore store;
    private BundleClient.Session bundle;
    private boolean bundleSyncing;
    private long lastBundleSync;
    private String pendingEnrollment;
    private VpnEngine engine;
    private String selectedId,upId,pendingId;
    private boolean running,busy,checking,pinging,storeBroken,destroyed,automatic,loading=true,profileBusy;
    private Runnable afterLoad;
    private int pingCycle;
    private VpnEngine.Mode mode=VpnEngine.Mode.AUTO;
    private long startedPing;
    private VpnEngine.Snapshot last=new VpnEngine.Snapshot(false,0,0,0);
    private LinearLayout surface;
    private ScrollView scroll;
    private TextView status,substatus,connectLabel,traffic,pingHero;
    private TextView pingRefresh,modeHint,verifyButton;
    private final Map<String,LocationRow> locationRows=new HashMap<>();
    private final Map<VpnEngine.Mode,TextView> modeButtons=new HashMap<>();
    private static final long PING_INTERVAL=60000L;
    private PowerView power;

    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        getWindow().setStatusBarColor(BG);getWindow().setNavigationBarColor(BG);
        if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
        store=new ProfileStore(this);
        engine=VpnEngine.get(this);
        selectedId=getPreferences(MODE_PRIVATE).getString("selected",null);
        try{mode=VpnEngine.Mode.valueOf(getPreferences(MODE_PRIVATE).getString("mode","AUTO"));}catch(IllegalArgumentException ignored){}
        pendingId=saved==null?null:saved.getString("pending");
        pendingEnrollment=enrollment(getIntent());
        render();
        PROFILE_IO.execute(()->{
            List<Profile> loaded=null;BundleClient.Session linked=null;
            try{loaded=store.load();linked=store.loadBundle();}catch(Exception ignored){loaded=null;}
            List<Profile> result=loaded;BundleClient.Session restored=linked;
            ui.post(()->{
                if(destroyed)return;
                loading=false;storeBroken=result==null;
                if(result!=null){profiles.addAll(result);bundle=restored;if(bundle!=null)profiles.addAll(0,bundle.profiles);}
                if(find(selectedId)==null)selectedId=profiles.isEmpty()?null:profiles.get(0).id;
                render();
                if(storeBroken){alert("Не удалось открыть хранилище","Профили не будут перезаписаны. Проверь доступ к защищённому хранилищу Android.");return;}
                if(running){refreshState();measureAll(false);}
                Runnable deferred=afterLoad;afterLoad=null;if(deferred!=null)deferred.run();
                if(pendingEnrollment!=null){String ticket=pendingEnrollment;pendingEnrollment=null;confirmEnrollment(ticket);}else syncBundle(false);
            });
        });
    }
    @Override protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);b.putString("pending",pendingId);}
    @Override protected void onResume(){
        super.onResume();running=true;refreshState();syncBundle(false);
        ui.removeCallbacks(tick);ui.post(tick);
        if(!profiles.isEmpty()&&!pinging&&(startedPing==0||SystemClock.elapsedRealtime()-startedPing>PING_INTERVAL))measureAll(false);
    }
    @Override protected void onPause(){running=false;ui.removeCallbacks(tick);super.onPause();}
    @Override protected void onDestroy(){destroyed=true;ui.removeCallbacksAndMessages(null);work.shutdown();pingPool.shutdownNow();super.onDestroy();}
    private final Runnable tick=new Runnable(){
        @Override public void run(){
            if(!running||destroyed)return;
            refreshState();syncBundle(false);
            if(!profiles.isEmpty()&&!pinging&&SystemClock.elapsedRealtime()-startedPing>PING_INTERVAL)measureAll(false);
            ui.postDelayed(this,2500);
        }
    };
    private static String enrollment(Intent intent){
        if(intent==null)return null;Uri u=intent.getData();if(u==null)return null;
        String ticket=null;
        if("https".equals(u.getScheme())&&"fitness-ai-bot-kappa.vercel.app".equals(u.getHost())&&"/app/sakhvpn-connect.html".equals(u.getPath()))ticket=u.getFragment();
        else if("sakhvpn".equals(u.getScheme())&&"connect".equals(u.getHost()))ticket=intent.getStringExtra("enrollment");
        return ticket!=null&&ticket.length()<=1024&&ticket.matches("first\\.[A-Za-z0-9_-]+|[a-f0-9]{16}\\.[a-f0-9-]{36}\\.[a-f0-9-]{36}\\.[0-9]{13}\\.[a-f0-9]{64}")?ticket:null;
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);setIntent(intent);
        String ticket=enrollment(intent);if(ticket==null)return;
        if(loading){pendingEnrollment=ticket;return;}confirmEnrollment(ticket);
    }
    private boolean managed(Profile p){return bundle!=null&&bundle.contains(p.id);}
    private List<Profile> manualProfiles(){List<Profile> result=new ArrayList<>();for(Profile p:profiles)if(!managed(p))result.add(p);return result;}
    private void confirmEnrollment(String ticket){
        if(storeBroken||profileBusy||busy||bundleSyncing||upId!=null){toast("Отключи VPN и повтори подключение из Gsport.");return;}
        new AlertDialog.Builder(this).setTitle("Подключить все страны?")
            .setMessage(bundle==null?"Привяжем этот телефон к подписке Gsport. Доступные страны появятся автоматически.":"Заменить привязку подписки на этом телефоне? Ручные профили сохранятся.")
            .setPositiveButton("Подключить",(d,w)->claimBundle(ticket)).setNegativeButton("Отмена",null).show();
    }
    private void claimBundle(String ticket){
        if(profileBusy||busy||bundleSyncing||upId!=null)return;
        profileBusy=true;updateStatus();
        PROFILE_IO.execute(()->{
            BundleClient.Session next=null;String failure=null;
            try{next=BundleClient.claim(this,ticket);}
            catch(Exception e){failure=BundleClient.claimFailure(e);}
            if(next!=null){
                try{store.saveBundle(next);}
                catch(Exception e){next=null;failure="Не удалось сохранить профиль в защищённом хранилище Android. Старый профиль не перезаписан.";}
            }
            BundleClient.Session result=next;String message=failure;ui.post(()->{
                if(destroyed)return;profileBusy=false;updateStatus();
                if(result==null){alert("Не удалось привязать подписку",(message!=null?message:"Обнови Gsport VPN и повтори привязку.")+" Старые профили сохранены.");return;}
                installBundle(result,true);toast("Все страны подключены к подписке.");
            });
        });
    }
    private void syncBundle(boolean force){
        if(bundle==null||loading||storeBroken||profileBusy||busy||bundleSyncing||upId!=null||!running)return;
        long now=SystemClock.elapsedRealtime();if(!force&&lastBundleSync!=0&&now-lastBundleSync<180000)return;
        lastBundleSync=now;bundleSyncing=true;BundleClient.Session old=bundle;
        PROFILE_IO.execute(()->{
            BundleClient.Session next=null;try{next=BundleClient.sync(this,old);store.saveBundle(next);}catch(Exception e){next=null;}
            BundleClient.Session result=next;ui.post(()->{
                if(destroyed)return;bundleSyncing=false;
                if(result==null){if(force)toast("Не удалось обновить страны. Сохранённые профили оставлены.");return;}
                if(upId!=null||busy||profileBusy||bundle!=old)return;
                installBundle(result,false);
                if(force)toast("Список стран обновлён.");
            });
        });
    }
    private void confirmUnlinkBundle(){
        if(bundle==null||loading||storeBroken||profileBusy||bundleSyncing||busy)return;
        if(upId!=null){toast("Сначала отключи VPN.");return;}
        new AlertDialog.Builder(this).setTitle("Отвязать подписку на этом телефоне?")
            .setMessage("Будут удалены все страны этой подписки только с телефона. Ручные профили, срок подписки и другие устройства сохранятся. Для повторной привязки открой Gsport VPN → Добавить или восстановить телефон.")
            .setPositiveButton("Отвязать",(d,w)->unlinkBundle()).setNegativeButton("Отмена",null).show();
    }
    private void unlinkBundle(){
        if(bundle==null||loading||storeBroken||profileBusy||bundleSyncing||busy||upId!=null)return;
        BundleClient.Session old=bundle;
        profileBusy=true;automatic=false;updateStatus();
        PROFILE_IO.execute(()->{
            boolean ok=false;
            try{
                // The Activity may have been resumed before its status scan completed.
                for(Profile p:old.profiles)if(engine.isUp(p))throw new IllegalStateException();
                store.clearBundle();ok=true;
            }catch(Exception ignored){}
            boolean removed=ok;ui.post(()->{
                if(destroyed)return;
                profileBusy=false;
                if(!removed){updateStatus();toast("Не удалось отвязать подписку. Отключи VPN и повтори.");return;}
                pingCycle++;pinging=false;automatic=false;
                for(Profile p:old.profiles){profiles.remove(p);pings.remove(p.id);measured.remove(p.id);}
                bundle=null;lastBundleSync=0;
                if(find(selectedId)==null)selectedId=profiles.isEmpty()?null:profiles.get(0).id;
                getPreferences(MODE_PRIVATE).edit().putString("selected",selectedId).apply();
                render();toast("Подписка отвязана только на этом телефоне.");
                if(!profiles.isEmpty()){measureAll(false);refreshState();}
            });
        });
    }
    private void installBundle(BundleClient.Session next,boolean newlyLinked){
        boolean changed=bundle==null||bundle.active!=next.active||bundle.until!=next.until||!bundle.regions.toString().equals(next.regions.toString())||newlyLinked;
        List<Profile> manual=manualProfiles();
        profiles.clear();bundle=next;profiles.addAll(next.profiles);profiles.addAll(manual);
        lastBundleSync=SystemClock.elapsedRealtime();
        if(newlyLinked||find(selectedId)==null){selectedId=profiles.isEmpty()?null:profiles.get(0).id;getPreferences(MODE_PRIVATE).edit().putString("selected",selectedId).apply();}
        if(changed){render();if(!profiles.isEmpty())measureAll(newlyLinked);}
        else{updateLocations();updateStatus();}
    }
    private int dp(float value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private GradientDrawable bg(int color,int radius,int border){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(border!=0)d.setStroke(dp(1),border);return d;}
    private TextView text(String value,float size,int color,boolean bold){
        TextView t=new TextView(this);t.setText(value);t.setTextColor(color);t.setTextSize(size);t.setFontFeatureSettings("tnum");t.setTypeface(Typeface.create("sans-serif",bold?Typeface.BOLD:Typeface.NORMAL));t.setIncludeFontPadding(true);return t;
    }
    private LinearLayout col(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout row(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.HORIZONTAL);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    private void add(LinearLayout to,View v,int height){to.addView(v,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,height<0?height:dp(height)));}
    private void gap(LinearLayout to,int h){add(to,new View(this),h);}
    private void pad(LinearLayout l,int n){l.setPadding(dp(n),dp(n),dp(n),dp(n));}
    private LinearLayout panel(){LinearLayout l=col();l.setBackground(bg(CARD,20,LINE));pad(l,16);return l;}
    private TextView button(String title,boolean primary,Runnable onClick){
        TextView b=text(title,14,primary?BG:WHITE,true);b.setGravity(Gravity.CENTER);b.setPadding(dp(9),dp(10),dp(9),dp(10));b.setMinHeight(dp(48));b.setBackground(bg(primary?YELLOW:0xff272a32,14,primary?0:LINE));b.setClickable(true);b.setFocusable(true);b.setOnClickListener(v->onClick.run());return b;
    }
    private void weights(LinearLayout row,View a,View b){
        LinearLayout.LayoutParams x=new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1);
        x.setMarginEnd(dp(8));row.addView(a,x);row.addView(b,new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1));
    }
    private void alignCenter(TextView t){t.setGravity(Gravity.CENTER);}
    private Profile find(String id){if(id!=null)for(Profile p:profiles)if(id.equals(p.id))return p;return null;}
    private Profile selected(){return find(selectedId);}
    private void select(Profile p){
        automatic=false;
        if(loading||profileBusy)return;
        if(busy||upId!=null&&!upId.equals(p.id)){toast("Сначала отключи действующий туннель.");return;}
        if(p.id.equals(selectedId))return;
        selectedId=p.id;getPreferences(MODE_PRIVATE).edit().putString("selected",selectedId).apply();updateLocations();updateStatus();
    }
    private void render(){
        if(destroyed)return;
        locationRows.clear();modeButtons.clear();pingRefresh=null;
        int previous=scroll==null?0:scroll.getScrollY();
        scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(BG);scroll.setVerticalScrollBarEnabled(false);
        surface=col();surface.setPadding(dp(18),dp(14),dp(18),dp(24));
        scroll.addView(surface,new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(scroll);
        if(Build.VERSION.SDK_INT>=30){
            scroll.setOnApplyWindowInsetsListener((v,insets)->{
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);return insets;
            });
            scroll.requestApplyInsets();
        }
        // Wordmark and import shortcut.
        LinearLayout header=row();
        ImageView logo=new ImageView(this);logo.setImageResource(com.gsport.sakhvpn.R.drawable.ic_sakhvpn);
        header.addView(logo,new LinearLayout.LayoutParams(dp(42),dp(42)));
        LinearLayout name=col();name.setPadding(dp(9),0,0,0);
        TextView brand=text("SAKH VPN",23,WHITE,true);brand.setLetterSpacing(0.055f);
        add(name,brand,-2);add(name,text("WIREGUARD",10,MUTED,true),-2);
        header.addView(name,new LinearLayout.LayoutParams(0,-2,1));
        TextView imp=button("＋",false,this::importMenu);imp.setContentDescription("Добавить VPN-профиль");
        header.addView(imp,new LinearLayout.LayoutParams(dp(52),dp(48)));
        add(surface,header,-2);gap(surface,18);

        // Connection hero: never mark connected before the tunnel is actually up.
        LinearLayout hero=panel();hero.setGravity(Gravity.CENTER_HORIZONTAL);hero.setPadding(dp(16),dp(18),dp(16),dp(16));
        status=text("",18,WHITE,true);alignCenter(status);add(hero,status,-2);
        substatus=text("",13,MUTED,false);alignCenter(substatus);add(hero,substatus,-2);gap(hero,8);
        power=new PowerView(this);power.setContentDescription("Включить или отключить VPN");power.setFocusable(true);power.setClickable(true);
        power.setOnClickListener(v->toggle());
        hero.addView(power,new LinearLayout.LayoutParams(dp(174),dp(174)));
        connectLabel=text("",15,YELLOW,true);alignCenter(connectLabel);connectLabel.setMinHeight(dp(36));connectLabel.setGravity(Gravity.CENTER);
        connectLabel.setOnClickListener(v->toggle());add(hero,connectLabel,-2);gap(hero,5);
        Profile p=selected();
        LinearLayout readings=row();
        LinearLayout latency=col();pad(latency,12);latency.setBackground(bg(0xff20232b,14,0));
        add(latency,text("ЗАДЕРЖКА · HTTPS",10,MUTED,true),-2);
        pingHero=text("—",23,WHITE,true);add(latency,pingHero,-2);
        LinearLayout bytes=col();pad(bytes,12);bytes.setBackground(bg(0xff20232b,14,0));
        add(bytes,text("ТРАФИК VPN",10,MUTED,true),-2);traffic=text("—",14,WHITE,true);add(bytes,traffic,-2);
        weights(readings,latency,bytes);add(hero,readings,-2);
        gap(hero,8);verifyButton=button("Проверить интернет через VPN",false,this::verifyInternet);add(hero,verifyButton,-2);
        add(surface,hero,-2);gap(surface,16);
        // Connection mode is independent of country selection. Existing profiles stay unchanged.
        LinearLayout modes=panel();
        add(modes,text("Режим подключения",15,WHITE,true),-2);gap(modes,8);
        LinearLayout choices=row();
        for(VpnEngine.Mode option:new VpnEngine.Mode[]{VpnEngine.Mode.AUTO,VpnEngine.Mode.WIREGUARD,VpnEngine.Mode.TCP}){
            String label=option==VpnEngine.Mode.AUTO?"Авто":option==VpnEngine.Mode.TCP?"TCP":"WireGuard";
            TextView choose=button(label,mode==option,()->chooseMode(option));
            modeButtons.put(option,choose);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1);
            lp.setMarginEnd(dp(option==VpnEngine.Mode.TCP?0:6));choices.addView(choose,lp);
        }
        add(modes,choices,-2);gap(modes,5);
        modeHint=text("",11,MUTED,false);add(modes,modeHint,-2);
        add(surface,modes,-2);gap(surface,13);


        // Location selector with measured values only.
        LinearLayout region=panel();
        LinearLayout title=row();
        TextView loc=text("Локации",18,WHITE,true);
        title.addView(loc,new LinearLayout.LayoutParams(0,-2,1));
        if(!profiles.isEmpty()){TextView count=text(profiles.size()+" проф.",12,MUTED,false);title.addView(count);}
        add(region,title,-2);gap(region,10);
        if(profiles.isEmpty()){
            add(region,text(loading?"Загружаем сохранённые профили…":"Добавь профиль из GForce VPN",15,WHITE,true),-2);gap(region,12);
            if(!loading)add(region,button("Добавить профиль",true,this::importMenu),-2);
        }else{
            for(Profile profile:profiles){
                LinearLayout item=row();boolean sel=profile.id.equals(selectedId);item.setBackground(bg(sel?0xff2c2a1b:0xff20232b,14,sel?YELLOW:LINE));pad(item,12);
                item.setMinimumHeight(dp(66));item.setClickable(true);item.setFocusable(true);item.setOnClickListener(v->select(profile));
                TextView flag=text(profile.flag(),24,WHITE,false);item.addView(flag,new LinearLayout.LayoutParams(dp(43),-2));
                LinearLayout info=col();add(info,text(profile.countryName(),15,WHITE,true),-2);
                TextView subtitle=text(profile.city(),12,MUTED,false);add(info,subtitle,-2);
                item.addView(info,new LinearLayout.LayoutParams(0,-2,1));
                Integer ms=pings.get(profile.id);
                TextView value=text(pingText(ms),13,pingColor(ms),true);value.setGravity(Gravity.END);item.addView(value);
                TextView mark=text(" ●",14,YELLOW,true);item.addView(mark);
                locationRows.put(profile.id,new LocationRow(item,subtitle,value,mark));
                item.setOnLongClickListener(v->{profileMenu(profile);return true;});
                add(region,item,-2);gap(region,8);
            }
            LinearLayout actions=row();
            pingRefresh=button("Обновить пинг",false,()->measureAll(false));
            weights(actions,pingRefresh,button("По пингу",true,()->measureAll(true)));
            add(region,actions,-2);gap(region,8);add(region,button("＋  Добавить профиль",false,this::importMenu),-2);
            gap(region,7);add(region,text("Пинг через прямой HTTPS. Автовыбор — по наименьшему измеренному значению.",11,MUTED,false),-2);
        }
        if(bundle!=null){
            add(region,text(bundle.usable()?"Подписка · все доступные страны":"Подписка неактивна · обнови доступ в Gsport",12,bundle.usable()?MUTED:0xffffa49a,false),-2);
            add(region,button("Обновить страны",false,()->syncBundle(true)),-2);
            gap(region,8);
            add(region,button("Отвязать подписку",false,this::confirmUnlinkBundle),-2);
        }
        add(surface,region,-2);gap(surface,13);
        if(profiles.isEmpty()){
            TextView hint=text("В Gsport VPN нажми «Подключить все страны» или импортируй файл .conf / QR.",12,MUTED,false);hint.setGravity(Gravity.CENTER);add(surface,hint,-2);
        }
        updateModes();updateLocations();updateStatus();
        if(previous>0)scroll.post(()->{if(!destroyed)scroll.scrollTo(0,previous);});
    }
    private static void setText(TextView view,String value){if(view!=null&&!value.contentEquals(view.getText()))view.setText(value);}
    private static void setColor(TextView view,int color){if(view!=null&&view.getCurrentTextColor()!=color)view.setTextColor(color);}
    private static final class LocationRow {
        final LinearLayout item;final TextView subtitle,value,mark;Boolean selected;
        LocationRow(LinearLayout item,TextView subtitle,TextView value,TextView mark){this.item=item;this.subtitle=subtitle;this.value=value;this.mark=mark;}
    }
    private void updateLocations(){
        for(Profile profile:profiles){
            LocationRow r=locationRows.get(profile.id);if(r==null)continue;
            boolean selected=profile.id.equals(selectedId);
            if(r.selected==null||r.selected!=selected){r.selected=selected;r.item.setBackground(bg(selected?0xff2c2a1b:0xff20232b,14,selected?YELLOW:LINE));r.mark.setVisibility(selected?View.VISIBLE:View.INVISIBLE);}
            setText(r.subtitle,profile.city()+(managed(profile)?" · подписка":"")+(profile.id.equals(upId)?" · туннель включён":""));
            Integer ms=pings.get(profile.id);setText(r.value,ms==null&&pinging?"…":pingText(ms));setColor(r.value,pingColor(ms));
        }
        setText(pingRefresh,pinging?"Замеряем…":"Обновить пинг");
    }
    private void updateModes(){
        for(Map.Entry<VpnEngine.Mode,TextView> item:modeButtons.entrySet()){
            boolean active=item.getKey()==mode;TextView view=item.getValue();
            view.setBackground(bg(active?YELLOW:0xff272a32,14,active?0:LINE));setColor(view,active?BG:WHITE);
        }
        setText(modeHint,mode==VpnEngine.Mode.AUTO?"Проверит интернет при подключении; при сбое попробует TCP.":mode==VpnEngine.Mode.TCP?"WireGuard через TLS · только на настроенных серверах.":"Обычный WireGuard · UDP");
    }
    private String pingText(Integer n){return n==null?"—":n<0?"Нет замера":n+" мс";}
    private int pingColor(Integer n){return n==null||n<0?MUTED:n<100?GREEN:n<200?YELLOW:RED;}
    private String bytes(long n){
        if(n<1024)return n+" Б";
        if(n<1048576)return String.format(Locale.ROOT,"%.1f КБ",n/1024.0);
        if(n<1073741824)return String.format(Locale.ROOT,"%.1f МБ",n/1048576.0);
        return String.format(Locale.ROOT,"%.1f ГБ",n/1073741824.0);
    }
    private void updateStatus(){
        if(status==null||destroyed)return;
        Profile p=selected();
        boolean up=p!=null&&p.id.equals(upId)&&last.up;
        boolean healthy=up&&last.verified&&(last.mode!=VpnEngine.Mode.TCP||last.relayOnline);
        setText(status,loading?"Загрузка профилей…":busy?"Подождите…":up?(healthy?"VPN подключён · ":last.checked?"Интернет не подтверждён · ":"Проверка VPN · ")+(last.mode==VpnEngine.Mode.TCP?"TCP":"UDP"):"VPN выключен");
        setColor(status,up?(healthy?GREEN:YELLOW):WHITE);
        String detail;
        if(loading)detail="Открываем защищённое хранилище";
        else if(profileBusy)detail="Обрабатываем профиль…";
        else if(p==null)detail="Добавь профиль, чтобы подключиться";
        else if(up&&last.handshake>0){
            long seconds=Math.max(0,(System.currentTimeMillis()-last.handshake)/1000);
            detail=seconds<=180?"Последний обмен ключами · "+seconds+" с назад":"Нет свежего обмена ключами";
        }else if(up)detail="Ожидаем обмен ключами с сервером";
        else detail=p.flag()+"  "+p.countryName()+" · "+p.city();
        if(up&&last.mode==VpnEngine.Mode.TCP&&!last.relayOnline)detail="Восстанавливаем TCP-соединение";
        else if(up&&last.checked)detail+=last.verified?" · Интернет подтверждён":" · Интернет не подтверждён";
        setText(substatus,detail);
        power.setUp(up,busy,healthy);
        setText(verifyButton,up&&!healthy?"Восстановить соединение":"Проверить интернет через VPN");
        setText(connectLabel,loading||profileBusy||busy?"Выполняется…":p==null?"Добавить профиль":up?"Отключить VPN":"Подключить");
        power.setContentDescription(p==null?"Добавить профиль":up?"Отключить VPN":"Подключить VPN");
        Integer v=p==null?null:pings.get(p.id);
        setText(pingHero,pinging&&v==null?"…":pingText(v));setColor(pingHero,pingColor(v));
        setText(traffic,up?"↓ "+bytes(last.rx)+"\n↑ "+bytes(last.tx):"—");
    }
    private void verifyInternet(){
        if(busy||loading||profileBusy||destroyed)return;
        Profile p=selected();
        if(p==null||!p.id.equals(upId)){toast("Сначала включи VPN.");return;}
        boolean recover=!last.verified||(last.mode==VpnEngine.Mode.TCP&&!last.relayOnline);
        VpnEngine.Mode requested=mode;
        busy=true;updateStatus();
        work.execute(()->{
            VpnEngine.Snapshot result=null;
            try{result=recover?engine.recover(p,requested):engine.verify(p);}catch(Exception ignored){}
            VpnEngine.Snapshot snap=result;ui.post(()->{
                if(destroyed)return;busy=false;
                if(snap!=null){last=snap;upId=snap.up?p.id:null;}
                updateLocations();updateStatus();
                if(snap==null||!snap.up)toast("VPN отключён или недоступен.");
                else if(snap.verified)toast("Интернет через VPN подтверждён.");
                else alert("Интернет через VPN не подтверждён",snap.probe==TunnelProbe.Result.IP_ONLY?"HTTPS по IP работает, но проверка доменов не прошла. Возможен сбой DNS или фильтрация доменов.":snap.probe==TunnelProbe.Result.NO_VPN_NETWORK?"Android не предоставил сеть VPN для проверки.":"Контрольные HTTPS-запросы не прошли. VPN остаётся включённым; можно восстановить соединение или отключить его.");
                refreshState();
            });
        });
    }
    private void refreshState(){
        if(checking||busy||destroyed||profiles.isEmpty())return;
        checking=true;
        List<Profile> scan=new ArrayList<>(profiles);
        work.execute(()->{
            String id=null;VpnEngine.Snapshot snap=new VpnEngine.Snapshot(false,0,0,0);boolean failed=false;
            try{
                for(Profile q:scan){
                    VpnEngine.Snapshot s=engine.stats(q);
                    if(s.up){id=q.id;snap=s;break;}
                }
            }catch(Exception e){failed=true;}
            String result=id;VpnEngine.Snapshot stat=snap;boolean bad=failed;
            ui.post(()->{
                checking=false;if(destroyed||busy)return;
                if(bad){substatus.setText("Не удалось проверить состояние VPN");return;}
                boolean changed=!java.util.Objects.equals(result,upId);
                upId=result;last=stat;
                if(result!=null&&!result.equals(selectedId)){selectedId=result;getPreferences(MODE_PRIVATE).edit().putString("selected",result).apply();changed=true;}
                if(changed)updateLocations();updateStatus();
            });
        });
    }
    private void chooseMode(VpnEngine.Mode option){
        if(loading||profileBusy)return;
        if(busy||upId!=null){toast("Сначала отключи VPN.");return;}
        if(mode==option)return;
        if(option==VpnEngine.Mode.TCP&&selected()!=null&&!TcpRelay.supports(selected())){
            toast("TCP требует профиль GForce с публичным IPv4 и портом 51821.");return;
        }
        mode=option;getPreferences(MODE_PRIVATE).edit().putString("mode",mode.name()).apply();updateModes();
    }
    private void toggle(){
        if(busy||destroyed||loading||profileBusy)return;
        automatic=false;
        Profile p=selected();
        if(p==null){importMenu();return;}
        if(p.id.equals(upId)){change(p,false);return;}
        if(bundleSyncing&&managed(p)){toast("Обновляем подписку. Подожди.");return;}
        if(managed(p)&&!bundle.usable()){syncBundle(true);toast("Обнови подписку в Gsport.");return;}
        if(mode==VpnEngine.Mode.TCP&&!TcpRelay.supports(p)){alert("TCP недоступен","Для этой локации выбери WireGuard или Авто.");return;}
        try{
            Intent permission=VpnService.prepare(this);
            if(permission!=null){pendingId=p.id;startActivityForResult(permission,VPN);}
            else change(p,true);
        }catch(Exception e){alert("VPN недоступен","Проверь, разрешено ли этому приложению создавать VPN-подключения.");}
    }
    private void change(Profile p,boolean on){
        if(busy||destroyed||profileBusy||loading)return;
        if(on&&managed(p)&&(!bundle.usable()||bundleSyncing)){toast("Проверь подписку в Gsport.");return;}
        automatic=false;
        busy=true;updateStatus();
        VpnEngine.Mode requested=mode;
        work.execute(()->{
            VpnEngine.Snapshot result=null;String failure=null;
            try{engine.set(p,on,requested);result=engine.stats(p);}catch(Exception e){
                failure=requested==VpnEngine.Mode.TCP&&on?TcpRelay.failureMessage(e):
                    "Проверь профиль и системное разрешение VPN. Если включён другой VPN, отключи его и повтори.";
            }
            VpnEngine.Snapshot snap=result;String error=failure;
            ui.post(()->{
                busy=false;if(destroyed)return;
                if(error!=null){alert("Не удалось изменить подключение",error);}
                else{upId=on?p.id:null;last=snap;}
                updateLocations();updateStatus();refreshState();
            });
        });
    }
    private void measureAll(boolean auto){
        if(destroyed||profiles.isEmpty()||loading)return;
        if(auto&&(upId!=null||busy||profileBusy)){toast("Отключи VPN и дождись завершения операции перед автовыбором.");return;}
        if(auto){
            long now=SystemClock.elapsedRealtime();
            boolean fresh=true;for(Profile p:profiles){Long at=measured.get(p.id);if(at==null||now-at>PING_INTERVAL){fresh=false;break;}}
            if(fresh&&selectBest(now-PING_INTERVAL)){automatic=false;return;}
        }
        if(pinging){if(auto){automatic=true;toast("Автовыбор после завершения замеров.");}return;}
        pinging=true;automatic=auto;startedPing=SystemClock.elapsedRealtime();int cycle=++pingCycle;
        List<Profile> scan=new ArrayList<>(profiles);
        Map<String,List<Profile>> byHost=new LinkedHashMap<>();
        for(Profile p:scan)byHost.computeIfAbsent(p.host,k->new ArrayList<>()).add(p);
        updateLocations();updateStatus();
        final java.util.concurrent.atomic.AtomicInteger remaining=new java.util.concurrent.atomic.AtomicInteger(byHost.size());
        for(Map.Entry<String,List<Profile>> host:byHost.entrySet())pingPool.execute(()->{
            int ms=Latency.measure(getApplicationContext(),host.getKey());
            ui.post(()->{
                if(destroyed||cycle!=pingCycle)return;
                for(Profile p:profiles)if(p.host.equals(host.getKey())){pings.put(p.id,ms);measured.put(p.id,SystemClock.elapsedRealtime());}
                if(remaining.decrementAndGet()==0){
                    pinging=false;
                    if(automatic&&upId==null&&!busy&&!profileBusy&&!selectBest(startedPing))toast("Нет доступных замеров.");
                    automatic=false;
                    updateLocations();updateStatus();
                    if(running)for(Profile p:profiles)if(!measured.containsKey(p.id)){measureAll(false);break;}
                }else{
                    updateLocations();updateStatus();
                }
            });
        });
    }
    private boolean selectBest(long oldest){
        if(busy||profileBusy||upId!=null)return false;
        Profile best=null;int min=Integer.MAX_VALUE;
        for(Profile candidate:profiles){Integer m=pings.get(candidate.id);Long at=measured.get(candidate.id);if(m!=null&&m>=0&&at!=null&&at>=oldest&&m<min){best=candidate;min=m;}}
        if(best==null)return false;
        select(best);toast("Выбрана "+best.countryName()+" · "+min+" мс");return true;
    }
    private void importMenu(){
        if(busy||loading||profileBusy)return;
        if(storeBroken){toast("Защищённое хранилище недоступно.");return;}
        new AlertDialog.Builder(this).setTitle("Добавить VPN-профиль")
            .setItems(new String[]{"Сканировать QR-код","QR из изображения","Импорт из файла .conf"},(d,i)->{
                if(i==0)openScanner();
                else if(i==1)pickQrImage();
                else {
                    Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT);pick.addCategory(Intent.CATEGORY_OPENABLE);pick.setType("*/*");
                    try{startActivityForResult(pick,FILE);}catch(Exception e){toast("Нет приложения для выбора файла.");}
                }
            }).setNegativeButton("Отмена",null).show();
    }
    private void openScanner(){
        try{startActivityForResult(new Intent(this,QrScanActivity.class),QR_CAMERA);}
        catch(Exception|LinkageError e){
            new AlertDialog.Builder(this).setTitle("Камера недоступна").setMessage("Можно выбрать сохранённый QR из галереи.")
                .setPositiveButton("Галерея",(d,w)->pickQrImage()).setNegativeButton("Закрыть",null).show();
        }
    }
    private void pickQrImage(){
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT);pick.addCategory(Intent.CATEGORY_OPENABLE);pick.setType("image/*");
        try{startActivityForResult(pick,QR_IMAGE);}catch(Exception e){alert("Нет доступа к изображениям","Сохрани QR-код и попробуй импортировать профиль из файла .conf.");}
    }
    private void readQrImage(Uri uri){
        if(destroyed||uri==null||profileBusy)return;
        profileBusy=true;updateStatus();
        PROFILE_IO.execute(()->{
            String result=null;
            Bitmap bitmap=null;
            try{
                BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
                try(InputStream in=getContentResolver().openInputStream(uri)){if(in!=null)BitmapFactory.decodeStream(in,null,opts);}
                if(opts.outWidth<=0||opts.outHeight<=0)throw new IllegalArgumentException();
                int sample=1;
                while((long)opts.outWidth/sample>2048||(long)opts.outHeight/sample>2048)sample*=2;
                opts.inJustDecodeBounds=false;opts.inSampleSize=sample;opts.inPreferredConfig=Bitmap.Config.ARGB_8888;
                try(InputStream in=getContentResolver().openInputStream(uri)){if(in!=null)bitmap=BitmapFactory.decodeStream(in,null,opts);}
                if(bitmap!=null){
                    int w=bitmap.getWidth(),h=bitmap.getHeight();
                    if(w>0&&h>0&&(long)w*h<=4_500_000){
                        int[] pixels=new int[w*h];bitmap.getPixels(pixels,0,w,0,0,w,h);
                        result=QrDecoder.pixels(pixels,w,h);
                    }
                }
            }catch(Exception|OutOfMemoryError ignored){}finally{if(bitmap!=null)bitmap.recycle();}
            final String decoded=result;
            ui.post(()->{
                if(destroyed||isFinishing())return;
                profileBusy=false;updateStatus();
                if(decoded==null)alert("QR не найден","Выбери чёткое изображение с одним QR-кодом WireGuard или импортируй .conf.");
                else importText(decoded);
            });
        });
    }
    private void importText(String raw){
        if(raw==null||storeBroken||profileBusy||profiles.size()>=12){toast("Не удалось добавить профиль.");return;}
        // No private key or parser diagnostics are placed in UI or logs.
        profileBusy=true;updateStatus();
        PROFILE_IO.execute(()->{
           Profile parsed=null;try{parsed=new Profile(null,null,raw);}catch(Exception ignored){}
           Profile draft=parsed;
           ui.post(()->{
            if(destroyed)return;
            profileBusy=false;updateStatus();
            if(draft==null){alert("Неверный профиль","Нужен корректный файл или QR WireGuard с одним сервером.");return;}
            for(Profile old:profiles)if(old.config.equals(draft.config)){toast("Этот профиль уже добавлен.");return;}
            if(!"OTHER".equals(draft.country)){saveImported(draft);return;}
            String[] labels={"Япония","Нидерланды","Сингапур","Германия","Другая локация"};
            String[] codes={"JP","NL","SG","DE","OTHER"};
            new AlertDialog.Builder(this).setTitle("Выбери страну профиля").setItems(labels,(d,i)->{
                saveImported(draft.withCountry(codes[i]));
            }).setNegativeButton("Отмена",null).show();
           });
        });
    }
    private void saveImported(Profile p){
        if(profileBusy||storeBroken||destroyed||profiles.size()>=12)return;
        for(Profile old:profiles)if(old.config.equals(p.config)){toast("Этот профиль уже добавлен.");return;}
        profileBusy=true;updateStatus();List<Profile> next=manualProfiles();next.add(p);
        PROFILE_IO.execute(()->{
            boolean ok=false;try{store.save(next);ok=true;}catch(Exception ignored){}
            boolean saved=ok;ui.post(()->{
                if(destroyed)return;profileBusy=false;updateStatus();
                if(!saved){alert("Профиль не сохранён","Не удалось записать профиль в защищённое хранилище Android.");return;}
                profiles.add(p);
                if(upId==null&&!busy){selectedId=p.id;getPreferences(MODE_PRIVATE).edit().putString("selected",p.id).apply();}
                render();toast("Профиль сохранён на устройстве.");measureAll(false);refreshState();
            });
        });
    }
    private void profileMenu(Profile p){
        if(loading||profileBusy)return;
        if(managed(p)){
            new AlertDialog.Builder(this).setTitle(p.countryName()+" · подписка")
                .setItems(new String[]{"Выбрать","Отвязать подписку"},(d,i)->{
                    if(i==0)select(p);else confirmUnlinkBundle();
                }).setNegativeButton("Закрыть",null).show();
            return;
        }
        new AlertDialog.Builder(this).setTitle(p.countryName()).setItems(new String[]{"Выбрать","Удалить профиль"},(d,i)->{
            if(i==0){select(p);return;}
            if(p.id.equals(upId)||busy){toast("Сначала отключи VPN.");return;}
            new AlertDialog.Builder(this).setTitle("Удалить профиль?").setMessage("Это удалит конфигурацию только с этого телефона. Подписка на сервере не изменится.")
                .setPositiveButton("Удалить",(q,w)->{
                    if(profileBusy||busy||p.id.equals(upId)||find(p.id)==null)return;
                    profileBusy=true;updateStatus();List<Profile> next=manualProfiles();next.remove(p);
                    PROFILE_IO.execute(()->{
                        boolean ok=false;try{store.save(next);ok=true;}catch(Exception ignored){}
                        boolean saved=ok;ui.post(()->{
                            if(destroyed)return;profileBusy=false;updateStatus();
                            if(!saved){toast("Не удалось удалить профиль.");return;}
                            profiles.remove(p);pings.remove(p.id);measured.remove(p.id);
                            if(p.id.equals(selectedId))selectedId=profiles.isEmpty()?null:profiles.get(0).id;
                            getPreferences(MODE_PRIVATE).edit().putString("selected",selectedId).apply();render();
                        });
                    });
                }).setNegativeButton("Отмена",null).show();
        }).setNegativeButton("Закрыть",null).show();
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        if(loading){afterLoad=()->handleResult(requestCode,resultCode,data);return;}
        handleResult(requestCode,resultCode,data);
    }
    private void handleResult(int requestCode,int resultCode,Intent data){
        if(requestCode==VPN){Profile p=find(pendingId);pendingId=null;if(resultCode==RESULT_OK&&p!=null)change(p,true);else toast("VPN-разрешение не выдано.");return;}
        if(requestCode==FILE){
            if(resultCode!=RESULT_OK||data==null||data.getData()==null)return;
            if(profileBusy)return;
            profileBusy=true;updateStatus();Uri source=data.getData();
            PROFILE_IO.execute(()->{
                String raw=null;
                try(InputStream in=getContentResolver().openInputStream(source);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new IllegalArgumentException();
                    byte[] buffer=new byte[4096];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>Profile.LIMIT)throw new IllegalArgumentException();out.write(buffer,0,n);}
                    raw=out.toString(StandardCharsets.UTF_8.name());
                }catch(Exception ignored){}
                String content=raw;ui.post(()->{
                    if(destroyed)return;profileBusy=false;updateStatus();
                    if(content==null)alert("Не удалось прочитать файл","Проверь формат .conf и выбери файл ещё раз.");else importText(content);
                });
            });return;
        }
        if(requestCode==QR_CAMERA){
            if(data!=null&&data.getBooleanExtra(QrScanActivity.EXTRA_PICK_IMAGE,false)){pickQrImage();return;}
            if(resultCode==RESULT_OK&&data!=null)importText(data.getStringExtra(QrScanActivity.EXTRA_QR));
            return;
        }
        if(requestCode==QR_IMAGE&&resultCode==RESULT_OK&&data!=null&&data.getData()!=null)readQrImage(data.getData());
    }
    private void toast(String msg){Toast.makeText(this,msg,Toast.LENGTH_SHORT).show();}
    private void alert(String title,String message){if(!isFinishing()&&!destroyed)new AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton("ОК",null).show();}
    private final class PowerView extends View {
        final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);boolean up,working,healthy;
        PowerView(android.content.Context c){super(c);}
        void setUp(boolean up,boolean busy,boolean healthy){if(this.up!=up||this.working!=busy||this.healthy!=healthy){this.up=up;this.working=busy;this.healthy=healthy;invalidate();}}
        @Override protected void onDraw(Canvas c){
            super.onDraw(c);float x=getWidth()/2f,y=getHeight()/2f,r=Math.min(x,y)-dp(6);
            paint.setStyle(Paint.Style.FILL);paint.setColor(0xff252830);c.drawCircle(x,y,r,paint);
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dp(2));paint.setColor(0xff414550);c.drawCircle(x,y,r,paint);
            paint.setColor(healthy?GREEN:YELLOW);paint.setStrokeWidth(dp(3));paint.setStrokeCap(Paint.Cap.ROUND);
            RectF arc=new RectF(x-r+dp(4),y-r+dp(4),x+r-dp(4),y+r-dp(4));
            c.drawArc(arc,-90,working?92:up?360:276,false,paint);
            paint.setStyle(Paint.Style.FILL);paint.setShader(new RadialGradient(x-dp(18),y-dp(22),r*1.35f,healthy?0xff234c39:0xff303135,0xff121419,Shader.TileMode.CLAMP));
            c.drawCircle(x,y,r-dp(13),paint);paint.setShader(null);
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeCap(Paint.Cap.ROUND);paint.setStrokeWidth(dp(7));paint.setColor(healthy?GREEN:YELLOW);
            float small=dp(27);c.drawArc(x-small,y-small,x+small,y+small,-47,274,false,paint);
            c.drawLine(x,y-dp(39),x,y-dp(7),paint);
        }
    }
}

package com.unity3d.player;

import android.app.Activity;
import android.app.AlertDialog;
import android.widget.Toast;

/** Owns the local scene, its gain and a single pending coin checkout. */
public final class LocalGame {
    private static volatile LocalGame current;
    private final UnityPlayer player;
    private final Activity home;
    private volatile int generation;
    private boolean buying;
    private AlertDialog dialog;
    private volatile int volume=100,hz=60;
    private volatile boolean queued;
    private int lastHz;
    private long question;
    private static native int frameNumber();
    private volatile int sampleEpoch;
    private volatile boolean collecting;
    private volatile int fps=-1;
    private volatile long sampled;
    private int previous=-1;
    private long measuredAt;
    private static native int quality(int hz,int percent);
    private static native long exchange(long quote,int price);

    public LocalGame(UnityPlayer p,Activity a){player=p;home=a;}
    private static volatile boolean loaded;
    private static boolean linked(){
        if(loaded)return true;
        try{System.loadLibrary("duo_sand");loaded=true;return true;}
        catch(LinkageError unavailable){return false;}
    }

    public void active(boolean on){
        if(on){current=this;lastHz=0;return;}
        if(current!=this)return;
        measure(false);
        current=null;
        generation++;
        player.removeCallbacks(update);
        queued=false;
        if(dialog!=null){dialog.dismiss();dialog=null;}
        if(buying){
            final long quote=question;
            player.queueGLThreadEvent(()->checkout(quote,-1));
            question=0;buying=false;
        }
    }
    // Read a cumulative Unity counter twice per second, only in a live
    // shared session with diagnostics enabled. No per-frame JNI calls.
    public void measure(boolean enabled){
        if(enabled==collecting)return;
        collecting=enabled;
        sampleEpoch++;
        fps=-1;
        player.removeCallbacks(sample);
        if(enabled){
            previous=-1;
            player.post(sample);
        }
    }
    public int measured(){
        long age=android.os.SystemClock.uptimeMillis()-sampled;
        return collecting&&age<2000?fps:-1;
    }
    private final Runnable sample=new Runnable(){
        public void run(){
            if(!collecting||current!=LocalGame.this)return;
            final int epoch=sampleEpoch;
            player.queueGLThreadEvent(()->{
                if(epoch!=sampleEpoch||current!=LocalGame.this)return;
                int frames;
                try{frames=linked()?frameNumber():-1;}
                catch(LinkageError unsupported){return;}
                long time=android.os.SystemClock.uptimeMillis();
                player.post(()->{
                    if(epoch!=sampleEpoch||!collecting)return;
                    long span=time-measuredAt;
                    if(previous>=0&&frames>=previous&&span>=400&&span<2500){
                        int rate=Math.round(1000f*(frames-previous)/span);
                        fps=rate<=360?rate:-1;
                        sampled=time;
                    }else fps=-1;
                    previous=frames;measuredAt=time;
                    player.postDelayed(this,550);
                });
            });
        }
    };
    public void qualityChanged(int target,int gain){
        if(target>0)hz=target;
        volume=gain;
        player.removeCallbacks(update);
        if(current==this)update.run();
    }
    private final Runnable update=new Runnable(){
        public void run(){
            if(current!=LocalGame.this)return;
            if(!queued){
                queued=true;
                final int ticket=generation;
                player.queueGLThreadEvent(()->{
                    try{
                        if(current!=LocalGame.this||ticket!=generation||!linked())return;
                        int target=hz;
                        quality(lastHz==target?0:target,volume);
                        lastHz=target;
                    }catch(LinkageError unsupported){/* leave game playing */}
                    finally{queued=false;}
                });
            }
            // New sounds may start on another AudioSource. Full gain needs
            // no recurring work once it has been restored.
            if(volume<100)player.postDelayed(this,500);
        }
    };
    private static long checkout(long quote,int cost){
        try{if(linked())return exchange(quote,cost);}
        catch(LinkageError unavailable){/* queue a cancellation below */}
        return -1;
    }
    static void offer(){
        LocalGame game=current;
        if(game==null){unavailable();return;}
        game.home.runOnUiThread(game::ask);
    }
    private static void unavailable(){
        UnityPlayer.UnitySendMessage("UIRoot","OnVideoReward","false");
    }
    private boolean live(){return current==this&&!home.isFinishing()&&!home.isDestroyed();}
    private void ask(){
        if(!live()){unavailable();return;}
        if(buying)return;
        buying=true;
        int ticket=++generation;
        player.queueGLThreadEvent(()->{
            if(ticket!=generation)return;
            long offer=checkout(0,0);
            home.runOnUiThread(()->{
                if(ticket!=generation||!buying)return;
                if(offer<=0){
                    buying=false;
                    if(offer==-1)unavailable();
                    if(live())Toast.makeText(home,"暂时无法兑换，未扣金币",Toast.LENGTH_SHORT).show();
                    return;
                }
                question=offer;
                if(!live()){settle(ticket,0);return;}
                show(ticket,offer);
            });
        });
    }
    private void show(int ticket,long offer){
        String title;
        int price;
        switch((int)(offer>>>32)){
            case 101:title="本关增加一个槽位";price=60;break;
            case 201:title="扩槽并继续本关";price=100;break;
            case 202:title="复活并继续本关";price=190;break;
            case 301:title="消除道具";price=80;break;
            case 302:title="打乱道具";price=100;break;
            case 303:title="磁铁道具";price=190;break;
            case 401:title="恢复 5 点体力";price=120;break;
            case 501:title="刷新商店";price=20;break;
            case 801:title="本关奖励加倍";price=10;break;
            case 3001:title="刷新方块";price=25;break;
            case 3002:title="方块复活";price=190;break;
            default:settle(ticket,0);return;
        }
        int gold=(int)offer;
        boolean enough=gold>=price;
        String summary="需要 "+price+" 金币，现有 "+gold+" 金币。\n"+
                (enough?"兑换后剩余 "+(gold-price)+" 金币。":"还差 "+(price-gold)+" 金币，可通过闯关获得。");
        AlertDialog.Builder box=new AlertDialog.Builder(home,android.R.style.Theme_Material_Light_Dialog_Alert)
                .setTitle(title).setMessage(summary)
                .setNegativeButton(enough?"取消":"知道了",(d,w)->settle(ticket,0))
                .setOnCancelListener(d->settle(ticket,0));
        if(enough)box.setPositiveButton("确认兑换",(d,w)->settle(ticket,price));
        try{dialog=box.show();}
        catch(android.view.WindowManager.BadTokenException closed){settle(ticket,0);}
    }
    private void settle(int ticket,int cost){
        if(!buying||ticket!=generation||question<=0)return;
        final long offer=question;
        question=0;dialog=null;
        player.queueGLThreadEvent(()->{
            if(generation!=ticket)return;
            long result=checkout(offer,cost>0?cost:-1);
            if(result==-1)unavailable();
            home.runOnUiThread(()->{
                if(ticket!=generation)return;
                buying=false;
                if(live()&&cost>0&&result!=offer)
                    Toast.makeText(home,"本次兑换未完成，请重新确认",Toast.LENGTH_SHORT).show();
            });
        });
    }
}

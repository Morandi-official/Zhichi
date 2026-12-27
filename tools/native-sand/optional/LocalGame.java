package com.unity3d.player;

import android.os.Handler;
import android.os.Looper;
import java.util.function.Consumer;

/** Owns the local scene, its gain and a single pending coin checkout. */
public final class LocalGame {
    private static volatile LocalGame current;
    private final UnityPlayer player;
    public interface Host {
        void note(String text);
        void haptic();
        void menu(int tab,int cleared,int nativeMask);
        default void hud(int level,int percent,int score,int combo,int flags,int fine,
                         int panel,int reward,int until,int clear){}
        void request(int id,int price,String title,String text);
    }
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Host home;
    private volatile int generation;
    private boolean buying;
    private int offerPrice;
    private volatile int volume=100,hz=60;
    // Only the Android main thread owns the pending job and its result.
    private boolean queued;
    private int lastHz,lastVolume=-1;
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

    private static native long wallet(int mode,int a,int b,int c,int d);
    private static native long inventory();
    private volatile int walletEpoch;
    private static native int sceneStage();
    private volatile int readiness=9;
    public int localReadiness(){return readiness;}

    // A board can return to a newly constructed home without another
    // wallet request. Never traverse Unity objects on the Android thread.
    private static native int refreshHome();
    private static native int scrollAlbum(int chapter);
    private static native int pressRank(int close);
    private static native int selectLevel(int level,int expectedCleared,int voucherIndex);
    private static final int MAX_VOUCHERS=10000;
    private boolean selecting;
    // Read and spend on the same Unity thread as the actual chapter and
    // wallet. Never change progress during a background or stale operation.
    public void voucher(int level,int cleared,int serial,Consumer<int[]> callback){
        boolean read=level==0&&cleared==0&&serial==0;
        if(!sceneReady||!live()||selecting||buying||
           !read&&(lastTab!=2||cleared!=lastCleared||level<=cleared+1||level>2500||
                    serial<1||serial>MAX_VOUCHERS)){callback.accept(null);return;}
        selecting=true;
        int epoch=walletEpoch;
        player.queueGLThreadEvent(()->{
            int count=-1;
            if(epoch==walletEpoch&&live()&&linked()){
                try{count=selectLevel(level,cleared,serial);}catch(LinkageError ignored){}
            }
            final int used=count;
            main.post(()->{
                if(epoch!=walletEpoch||!live()){callback.accept(null);return;}
                selecting=false;
                callback.accept(used>=0&&used<=MAX_VOUCHERS&&(read||used==serial)?new int[]{used}:null);
                if(!read)homeMayChange();
            });
        });
    }
    private int lastTab=-1,lastCleared,lastMask;
    private int rankPending,rankTicket;
    private boolean quickMenu;
    // Unity owns both buttons. Never re-send a stale tap or a double-click
    // during an asynchronous open. The native check revalidates the scene.
    public void rank(boolean close){
        if(!sceneReady||!live()||rankPending!=0||buying||
            (close ? lastTab!=0||lastMask!=1 : lastTab!=1))return;
        rankPending=close?2:1;
        int epoch=walletEpoch,ticket=++rankTicket;
        player.queueGLThreadEvent(()->{
            if(epoch!=walletEpoch||!live())return;
            int result;
            try{result=pressRank(close?1:0);}
            catch(LinkageError missing){result=0;}
            final int applied=result;
            main.post(()->{
                if(epoch!=walletEpoch||!live()||ticket!=rankTicket)return;
                if(applied==0)rankPending=0;
                homeMayChange();
                // The next confirmed scene unlocks the opposite action
                // immediately. If loading failed, allow another user tap.
                if(rankPending!=0)main.postDelayed(()->{
                    if(epoch==walletEpoch&&ticket==rankTicket)rankPending=0;
                },1450);
            });
        });
    }
    // The service opts in only after the first visible scene and surface
    // handoff. A home, rank dialog, background player or loading screen must
    // never keep a 60/120 Hz Java or Binder loop running.
    private static native long boardSnapshot(int acknowledged);
    private static native long boardDetail();
    private static native long boardPopup();
    private boolean hudEnabled,hudQueued;
    private int hudAck,hudLevel,resumeLevel;
    private long lastBoard,lastDetail,lastPopup;
    private final Runnable pollBoard=this::queueBoard;
    public void hudReady(int level){hudReady(level,0);}
    public void hudReady(int level,int panel){
        if(!sceneReady||!live()||level<0||level>2500)return;
        if(panel!=0&&(level==0||panel!=6&&panel!=7&&panel!=12))return;
        if(level!=0&&(level!=hudLevel||panel!=((int)lastPopup&127)))return;
        int ack=level|(panel<<12);
        // A temporary Android pause leaves the same scene and the
        // same header mounted. Avoid rebuilding all four Unity badges
        // only to hide them again. boardSnapshot still checks the level
        // against the live scene and the host reconfirms the new sample.
        if(!hudEnabled&&ack==0)ack=resumeLevel;
        resumeLevel=0;
        if(hudEnabled&&hudAck==ack)return;
        hudEnabled=true;
        hudAck=ack;
        scheduleBoard(0);
    }
    private boolean boardBlocked(){
        return !hudEnabled||hudQueued||!live()||lastTab>0||(lastMask>0&&lastMask<24);
    }
    private void scheduleBoard(long delay){
        if(boardBlocked()||lastMask>=24&&delay!=0)return;
        main.removeCallbacks(pollBoard);
        main.postDelayed(pollBoard,delay);
    }
    // UnityMain only. A CanvasGroup change is synchronous in the scene,
    // not on the Surface. Keep the replacement card's backdrop opaque
    // until Unity has actually rendered two frames after that change.
    // No waits, retries of input, or extra render jobs on either thread.
    private int coverEpoch,coverAck,coverFrame;
    private boolean submitted;
    private long visiblePopup(long state,int ack,int epoch){
        int panel=(int)state&127;
        long opaque=state&~128L;
        if((panel!=6&&panel!=7&&panel!=12)||(state&128L)==0||(ack>>>12)!=panel){
            coverAck=0;
            return opaque;
        }
        if(coverEpoch!=epoch||coverAck!=ack){
            coverEpoch=epoch;coverAck=ack;
            coverFrame=-1;submitted=false;
        }
        if(!submitted){
            int frame;
            try{frame=frameNumber();}
            catch(LinkageError unavailable){return opaque;}
            if(frame<0)return opaque;
            if(coverFrame<0||frame<coverFrame)coverFrame=frame;
            submitted=frame-coverFrame>=2;
        }
        return submitted?state:opaque;
    }
    // A visible Unity Surface can lag the Java HUD acknowledgement.
    // Stage only the first header, until the layout without the stock
    // badges has actually been submitted. No clock reads once presented,
    // no input hold and no delay in acquiring a game or its first frame.
    private int introEpoch,introLevel,introFrame;
    private boolean introDone;
    private long stagedHeader(long board,int ack,int epoch){
        int level=(int)(board>>>32)&4095;
        if(epoch!=introEpoch||level!=introLevel){
            introDone=epoch!=introEpoch&&level!=0&&ack==level;
            introEpoch=epoch;introLevel=level;introFrame=-1;
        }
        if(level==0||introDone)return board;
        // A modal or a paused-session restore must have its frame now.
        if(((board>>>52)&6)!=0){introDone=true;return board;}
        if((ack&4095)==level){
            int frame;
            try{frame=frameNumber();}catch(LinkageError missing){frame=-1;}
            if(introFrame<0||frame<introFrame)introFrame=frame;
            if(frame<0||frame-introFrame>=2){introDone=true;return board;}
        }
        return board|(8L<<52);
    }
    private void queueBoard(){
        if(boardBlocked())return;
        hudQueued=true;
        final int epoch=walletEpoch, ack=hudAck;
        player.queueGLThreadEvent(()->{
            if(epoch!=walletEpoch||!live())return;
            long value=0,detail=0,popup=0;
            try{
                value=boardSnapshot(ack);
                if(value!=0){
                    detail=boardDetail();
                    if(((value>>>52)&4)!=0)popup=boardPopup();
                }
            }catch(LinkageError unsupported){value=detail=popup=0;}
            final long sample=stagedHeader(value,ack,epoch), extra=detail, state=visiblePopup(popup,ack,epoch);
            main.post(()->{
                if(epoch!=walletEpoch||!live())return;
                hudQueued=false;
                if(boardBlocked())return;
                if(lastMask>=24){
                    // On restore, Settings may be detected before any board
                    // sample. Bootstrap the paused frame once, then freeze.
                    // Only the bounded menu retries and the level ACK can
                    // schedule a new probe while this dialog is on screen.
                    if(hudLevel==0&&((sample>>>52)&6)!=0&&(state&127)==0)
                        publishBoard(sample,extra,state);
                    return;
                }
                // The menu query is gesture-driven and can finish before
                // Unity opens Settings. Catch a late opening on the first
                // validated board snapshot, without polling the paused UI.
                int sheet=(int)(state>>32);
                boolean settings=((sample>>>52)&4)!=0 && (state&127)==0
                        && sheet>=24 && sheet<=31;
                if(settings){
                    lastTab=lastCleared=0;
                    lastMask=sheet;
                    home.menu(0,0,sheet);
                }
                publishBoard(sample,extra,state);
                // Throttle idle/covered scenes. Never enqueue a second
                // sample if the previous Unity job has not returned.
                scheduleBoard(sample==0?420:((sample>>>52)&6)!=0?96:66);
            });
        });
    }
    private void publishBoard(long board,long detail,long popup){
        if(board==lastBoard&&detail==lastDetail&&popup==lastPopup)return;
        lastBoard=board;
        lastDetail=detail;
        lastPopup=popup;
        int packed=(int)(board>>>32),flags=packed>>>20;
        hudLevel=packed&4095;
        int panel=(int)popup&127,clear=((int)popup>>>7)&1;
        if(hudLevel!=(hudAck&4095)||panel!=(hudAck>>>12))hudAck=0;
        home.hud(hudLevel,(packed>>>12)&255,(int)board,(int)(detail>>>32),flags,(int)detail,
                 panel,panel==0?-1:(int)(popup>>32),panel==0?-1:((int)popup>>>8)-1,clear);
    }
    private volatile int selection;
    public void album(int chapter){
        if(!sceneReady||!live()||lastTab!=2||chapter<0||chapter>=5||chapter*500>lastCleared)return;
        scroll(chapter,++selection,0);
    }
    // The page can open before the first Grid.Initialize. A manual gesture,
    // new selection or pause invalidates any remaining alignment attempts.
    private void scroll(int chapter,int ticket,int attempt){
        if(ticket!=selection||!live()||lastTab!=2)return;
        player.queueGLThreadEvent(()->{
            if(ticket!=selection||!live())return;
            try{if(scrollAlbum(chapter)==1)return;}
            catch(LinkageError missing){return;}
            if(attempt<4)main.postDelayed(()->scroll(chapter,ticket,attempt+1),160L<<attempt);
        });
    }
    private boolean sceneReady,homeBusy,homeAgain,homeTail;
    private int homeRetries;
    private final Runnable checkHome=this::queueHome;
    public void homeMayChange(){
        if(!sceneReady||!live())return;
        ++selection;
        if(hudEnabled&&hudLevel!=0)scheduleBoard(22);
        if(homeBusy){homeAgain=true;return;}
        main.removeCallbacks(checkHome);
        homeRetries=0;
        homeTail=false;
        quickMenu=lastTab>0||lastMask>0;
        main.postDelayed(checkHome,quickMenu?16:96);
    }
    private void queueHome(){
        if(!live()||homeBusy)return;
        homeBusy=true;
        final int epoch=walletEpoch;
        player.queueGLThreadEvent(()->{
            if(epoch!=walletEpoch||!live())return;
            int result;
            try{result=refreshHome();}
            catch(LinkageError unavailable){result=-1;}
            final int state=result;
            main.post(()->finishHome(epoch,state));
        });
    }
    private void finishHome(int epoch,int state){
        if(epoch!=walletEpoch||!live())return;
        homeBusy=false;
        if(homeAgain){
            homeAgain=false;
            homeMayChange();
            return;
        }
        int tab=state>0&&(state&3)==1 ? (state>>>2)&3 : 0;
        int passed=tab==0 ? 0 : (state>>>4)&4095;
        int mask=state>0 ? (state>>>16)&31 : 0;
        if(tab!=1 && !(tab==0 && (state&3)==2 && (mask<=11||mask>=16)))mask=0;
        if(passed>2500){tab=0;passed=mask=0;}
        if((rankPending==1&&tab==0&&mask==1)||(rankPending==2&&tab==1))rankPending=0;
        boolean wasInLevelSettings=lastTab==0&&lastMask>=24;
        if(lastTab!=tab||lastCleared!=passed||lastMask!=mask){
            lastTab=tab;
            lastCleared=passed;
            if(tab!=2)++selection;
            lastMask=mask;
            home.menu(tab,passed,mask);
        }
        if(hudEnabled){
            if(tab!=0||mask!=0){
                main.removeCallbacks(pollBoard);
                // Unity has already paused the session behind Settings.
                // Keep the confirmed score and frame for this exact level.
                if(tab!=0||mask<24)publishBoard(0,0,0);
                else if(!wasInLevelSettings||hudLevel==0)scheduleBoard(0);
            }else if(wasInLevelSettings||hudLevel==0)scheduleBoard(0);
        }
        if(state>=0)state&=3;
        if(quickMenu&&(state==1||state==2)){
            quickMenu=false;
            main.postDelayed(checkHome,48);
        }else if((state==1||state==2)&&homeRetries<5){
            // A cached home remains live while a newly selected tab loads its
            // Addressables. Its presence alone cannot confirm that the new
            // tab has been constructed. Cover late creation without polling
            // each frame. On a board this branch is never taken.
            main.postDelayed(checkHome,150L<<homeRetries++);
        }else if(state==0&&!homeTail){
            // Slow scene loads can still show the outgoing board at 350ms.
            homeTail=true;
            main.postDelayed(checkHome,1400);
        }
    }

    // UnityMain thread only. A retained scene may resume behind a dialog
    // that hides both roots. Require actual new frames in this activation
    // before relying on its last known controller. Never seed on that hint.
    private int lastRoot, lastEpoch=-1, firstFrame=-1;
    private int readyRoot(int mode,int epoch,int root){
        if(epoch!=lastEpoch){lastEpoch=epoch;firstFrame=-1;}
        if(root>0){lastRoot=root;return root;}
        if(mode!=0||lastRoot==0)return 0;
        int now=frameNumber();
        if(now<0)return 0;
        if(firstFrame<0||now<firstFrame)firstFrame=now;
        return now>firstFrame?lastRoot:0;
    }

    /** The last item is a readiness code: 0 transition, 1 home, 2 board.
     *  Negative sentinels are accepted only as a complete read request.
     *  The Unity game owns progress. Never use the caller's level to unlock.
     */
    public void sync(int coins,int erase,int shuffle,int magnet,int cleared,Consumer<int[]> cb){
        boolean read=coins==-1&&erase==-1&&shuffle==-1&&magnet==-1&&cleared==-1;
        if(!read&&(cleared<0||cleared>2500)){cb.accept(null);return;}
        requestWallet(read?0:1,coins,erase,shuffle,magnet,cb);
    }
    public void initializeWallet(boolean legacy,Consumer<int[]> cb){
        // The V1 and V2 markers in the Unity save are the authority. A prior
        // installation only permits migration, never an unconditional grant.
        requestWallet(legacy?3:1,5200,3,3,3,cb);
    }
    public void commit(int oldCoins,int oldMagnet,int coins,int magnet,Consumer<int[]> cb){
        requestWallet(2,oldCoins,oldMagnet,coins,magnet,cb);
    }
    private static native long grant(int coins,int erase,int shuffle,int magnet,int k0,int k1,int k2,int k3);
    public void mail(int[] args,Consumer<int[]> cb){
        if(!sceneReady||!live()||buying||selecting){cb.accept(null);return;}
        final int epoch=walletEpoch;
        player.queueGLThreadEvent(()->{
            int[] result=null;
            try{
                if(epoch==walletEpoch&&current==this&&linked()){
                    long money=args==null?wallet(0,0,0,0,0):
                        grant(args[0],args[1],args[2],args[3],args[4],args[5],args[6],args[7]);
                    long stock=money<0?-1:inventory();
                    int used=stock<0?-1:selectLevel(0,0,0);
                    if(used>=0)result=new int[]{(int)(money>>>32),(int)(stock&131071),
                        (int)(stock>>>17&131071),(int)money,(int)(stock>>>34&4095),(int)(stock>>>46),used};
                }
            }catch(LinkageError unavailable){}
            final int[] row=result;
            main.post(()->{
                if(epoch!=walletEpoch||!live()){cb.accept(null);return;}
                cb.accept(row);
                if(args!=null&&row!=null)main.post(checkHome);
            });
        });
    }
    private void requestWallet(int mode,int a,int b,int c,int d,Consumer<int[]> cb){
        if(!live()||mode!=0&&buying){cb.accept(null);return;}
        final int epoch=walletEpoch;
        player.queueGLThreadEvent(()->{
            int[] result=null;
            try{
                if(epoch==walletEpoch&&current==this&&linked()){
                    long money=wallet(mode,a,b,c,d);
                    long stock=money<0?-1:inventory();
                    if(mode==0&&stock<0)readiness=sceneStage();
                    if(stock>=0){
                        result=new int[]{(int)(money>>>32),(int)(stock&131071),
                            (int)(stock>>>17&131071),(int)money,
                            (int)(stock>>>34&4095),readyRoot(mode,epoch,(int)(stock>>>46))};
                    }
                }
            }catch(LinkageError unavailable){if(mode==0)readiness=10;}
            final int[] reply=result;
            main.post(()->{
                if(epoch!=walletEpoch||!live()){cb.accept(null);return;}
                boolean firstHome=!sceneReady&&reply!=null&&reply[5]==1;
                if(reply!=null&&reply[5]>0)sceneReady=true;
                cb.accept(reply);
                if(firstHome&&epoch==walletEpoch&&live())main.post(checkHome);
            });
        });
    }

    public LocalGame(UnityPlayer p,Host a){player=p;home=a;}
    // The host app owns the only rendering surface.
    public void queueReady(Runnable reached){
        player.queueGLThreadEvent(()->main.post(reached));
    }
    public void surfaceChanged(){player.sendSurfaceChangedEvent();}
    public static void vibrate(){
        LocalGame game=current;
        if(game!=null)game.main.post(()->{if(game.live())game.home.haptic();});
    }
    private static volatile boolean loaded;
    private static boolean linked(){
        if(loaded)return true;
        try{System.loadLibrary("duo_sand");loaded=true;return true;}
        catch(LinkageError unavailable){return false;}
    }

    public void active(boolean on){
        if(on){current=this;lastHz=0;lastVolume=-1;return;}
        if(current!=this)return;
        measure(false);
        current=null;
        walletEpoch++;
        ++selection;
        lastTab=-1;lastMask=0;rankPending=0;selecting=false;
        main.removeCallbacks(pollBoard);
        // Never carry a tutorial loading frame, a settings sheet or
        // the authority to hide a Unity dialog across a pause.
        resumeLevel=hudEnabled&&hudLevel==hudAck&&lastTab<=0&&lastMask==0&&
                    (lastBoard>>>52&14)==0 ? hudLevel : 0;
        hudEnabled=hudQueued=false;
        hudLevel=hudAck=0;
        lastBoard=lastDetail=lastPopup=0;
        main.removeCallbacks(checkHome);
        homeBusy=homeAgain=false;
        generation++;
        main.removeCallbacks(update);
        queued=false;
        offerPrice=0;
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
        main.removeCallbacks(sample);
        if(enabled){
            previous=-1;
            main.post(sample);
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
                main.post(()->{
                    if(epoch!=sampleEpoch||!collecting)return;
                    long span=time-measuredAt;
                    if(previous>=0&&frames>=previous&&span>=400&&span<2500){
                        int rate=Math.round(1000f*(frames-previous)/span);
                        fps=rate<=360?rate:-1;
                        sampled=time;
                    }else fps=-1;
                    previous=frames;measuredAt=time;
                    main.postDelayed(this,550);
                });
            });
        }
    };
    public void qualityChanged(int target,int gain){
        if(gain<0||gain>100)return;
        if(target>0)hz=target;
        volume=gain;
        main.removeCallbacks(update);
        if(current==this)update.run();
    }
    // One job at a time. Read the latest slider value on UnityMain and
    // reconcile it again on Android after the write. Otherwise, if a GL
    // job is running as the slider reaches 100%, the last event is lost:
    // full volume has no periodic rescan to correct the stale lower value.
    private final Runnable update=new Runnable(){
        public void run(){
            if(current!=LocalGame.this||queued)return;
            queued=true;
            final int ticket=generation,previous=lastVolume,rate=lastHz;
            player.queueGLThreadEvent(()->{
                if(ticket!=generation||current!=LocalGame.this)return;
                int target=hz,requested=volume;
                // Do not fade through higher values on initial load,
                // resume or mute. Smooth only large live changes.
                int next=previous<0||requested==0?requested:
                        Math.max(previous-25,Math.min(previous+25,requested));
                int count=-1;
                try{
                    if(linked())count=quality(rate==target?0:target,next);
                }catch(LinkageError unsupported){/* leave game playing */}
                final int result=count;
                main.post(()->{
                    if(ticket!=generation||current!=LocalGame.this)return;
                    queued=false;
                    if(result>=0){lastHz=target;lastVolume=next;}
                    // Reconcile even if this write failed. A pause invalidates
                    // this ticket and the new session owns its own queue.
                    if(requested!=volume||target!=hz)run();
                    else if(result>=0&&next!=volume)main.postDelayed(this,16);
                    // The pool may create new sources. Unity owns the music
                    // and effects toggles. Never unmute, stop or restart them.
                    else if(volume<100)main.postDelayed(this,volume==0?125:400);
                });
            });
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
        game.main.post(game::ask);
    }
    private static void unavailable(){
        UnityPlayer.UnitySendMessage("UIRoot","OnVideoReward","false");
    }
    private boolean live(){return current==this;}
    private void ask(){
        if(!live()){unavailable();return;}
        if(buying)return;
        buying=true;
        int ticket=++generation;
        player.queueGLThreadEvent(()->{
            if(ticket!=generation)return;
            long offer=checkout(0,0);
            main.post(()->{
                if(ticket!=generation||!buying)return;
                if(offer<=0){
                    buying=false;
                    if(offer==-1)unavailable();
                    if(live()&&offer!=-6)home.note("暂时无法兑换，未扣金币");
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
            case 101:title="本关增加一个槽位";price=120;break;
            case 201:title="扩槽并继续本关";price=200;break;
            case 202:title="复活并继续本关";price=380;break;
            case 301:title="消除道具";price=160;break;
            case 302:title="打乱道具";price=200;break;
            case 303:title="磁铁道具";price=380;break;
            case 401:title="恢复 5 点体力";price=240;break;
            case 501:title="刷新商店";price=40;break;
            case 3001:title="刷新方块";price=50;break;
            case 3002:title="方块复活";price=380;break;
            default:settle(ticket,0);return;
        }
        int gold=(int)offer;
        boolean enough=gold>=price;
        offerPrice=enough?price:0;
        // Only the activity draws copy. Keep the IPC offer a numeric pair
        // so an unavailable purchase still displays its actual cost.
        home.request(ticket,offerPrice,title,gold+","+price);
    }
    public void answer(int ticket,int cost){settle(ticket,cost==offerPrice?cost:0);}
    private void settle(int ticket,int cost){
        if(!buying||ticket!=generation||question<=0)return;
        final long offer=question;
        question=0;offerPrice=0;
        player.queueGLThreadEvent(()->{
            if(generation!=ticket)return;
            long result=checkout(offer,cost>0?cost:-1);
            if(result==-1)unavailable();
            main.post(()->{
                if(ticket!=generation)return;
                buying=false;
                if(live()&&cost>0&&result!=offer)
                    home.note("本次兑换未完成，请重新确认");
            });
        });
    }
}

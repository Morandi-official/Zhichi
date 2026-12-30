"""Run the BT activity callbacks on an event-driven JVM fixture, without Android."""
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "android/src/cn/twoplay/arcade"
session = (SRC / 'BtSession.java').read_text()
main = (SRC / 'MainActivity.java').read_text()


def section(text, start, stop):
    pos = text.index(start)
    return text[pos:text.index(stop, pos)]


# Keep the real begin, detach, close, delayed background task, lifecycle
# callbacks and MainActivity suspension logic. Simulate window attachment,
# scheduling, audio, native video and Android's lifecycle dispatch.
TEST = """
import java.util.*;

class LifecycleCheck {
    static class Handler {
        long now;
        final Map<Runnable,Long> pending=new LinkedHashMap<>();
        void postDelayed(Runnable r,long ms){pending.put(r,now+ms);}
        void removeCallbacks(Runnable r){pending.remove(r);}
        void removeCallbacksAndMessages(Object token){pending.clear();}
        void advance(long ms){
            long end=now+ms;
            while(!pending.isEmpty()){
                var e=Collections.min(pending.entrySet(),Map.Entry.comparingByValue());
                if(e.getValue()>end)break;
                now=e.getValue();
                Runnable job=e.getKey();pending.remove(job);job.run();
            }
            now=end;
        }
    }
    static class SystemClock {
        static Handler looper;
        static long elapsedRealtime(){return looper.now;}
    }
    static class HgPlayer {
        static String ACTIVITY="com.hongguotv.nativeapp.MainActivity";
        static boolean player(Activity a){return a.player;}
        static boolean publicPage(Activity a){return a.catalog;}
        static class Request {
            boolean open(Activity a){a.player=true;return true;}
        }
    }
    static class Bundle {}
    static class JSONObject {static String quote(String s){return s;}}
    static class Color {static int TRANSPARENT;}
    static class Intent {
        long launch;
        Intent setClassName(Activity a,String name){return this;}
        Intent putExtra(String key,long value){launch=value;return this;}
        long getLongExtra(String key,long fallback){return launch==0?fallback:launch;}
    }
    static class WindowManager {static class LayoutParams {static int FLAG_KEEP_SCREEN_ON;}}
    static class View {
        ViewGroup parent;
        Object getParent(){return parent;}
    }
    static class ViewGroup extends View {
        static class LayoutParams {LayoutParams(int w,int h){}}
        int attached,removed;
        void addView(View v,LayoutParams p){assert v.parent==null;v.parent=this;attached++;}
        void removeView(View v){assert v.parent==this;v.parent=null;removed++;}
    }
    static class FrameLayout extends ViewGroup {}
    static class Glass extends FrameLayout {Glass(Activity a){} void update(String s){}}
    static class WebView extends View {
        boolean suspended;
        void onPause(){suspended=true;}
        void onResume(){suspended=false;}
        void setBackgroundColor(int c){}
    }
    static class Window {
        ViewGroup decor=new ViewGroup();
        View getDecorView(){return decor;}
        void addFlags(int flags){}
    }
    static class Activity {
        boolean finishing,player,note,focus=true,catalog;
        Intent intent=new Intent();
        Intent getIntent(){return intent;}
        boolean hasWindowFocus(){return focus;}
        boolean isDestroyed(){return false;}
        int fitRequests;
        Window window=new Window();
        Window getWindow(){return window;}
        boolean isFinishing(){return finishing;}
        void finish(){finishing=true;}
        protected void onPause(){}
        protected void onStop(){}
    }
    static class BtPlayer {static boolean player(Activity a){return a.player;}}
    static class App {
        boolean registered;
        void registerActivityLifecycleCallbacks(Session c){assert !registered;registered=true;}
        void unregisterActivityLifecycleCallbacks(Session c){assert registered;registered=false;}
    }
    static class MainActivity extends Activity {
        final App app=new App();
        final WebView game=new WebView();
        final Session cinema=new Session(this);
        long musicTouch,readerTouch;
        static class IdleMusic {
            void miniClose(){}
            boolean switching(){return false;}
            void close(){}
        }
        final IdleMusic music=new IdleMusic();
        final IdleMusic readerCall=new IdleMusic();
        MainActivity(){restoreWeb(game);}
        App getApplication(){return app;}
        boolean visibleApp(WebView v){return foreground;}
        int launches;
        void startActivity(Intent i){launches++;}
        void restoreWeb(WebView v){window.decor.addView(v,new ViewGroup.LayoutParams(-1,-1));}
        Object storageOwner;
        boolean foreground=true,paused,hidden;
        int callsEnded;
        void gameRefresh(){}
        void resumeCallAudio(){}
        void endCall(){callsEnded++;}
        void visibility(boolean on){hidden=on;}
        boolean atHome(){return foreground;}
        final Calls calls=new Calls();
        static class Calls {boolean prompting(){return false;}void pause(){}}
        final Calls dayMedia=new Calls();
        static class DayGesture { int resets; void clear(){resets++;} }
        final DayGesture dayGesture=new DayGesture();
        final Voice readerVoice=new Voice();
        static class Voice {int stopped;void stop(){stopped++;}}
        final Sand sand=new Sand();
        static class Sand {
            void activity(boolean visible){}
            boolean windowActive(){return false;}
        }
""" + section(main, '    void cinemaBackground()', '    void restoreWeb(') + section(
    main, '    private void pauseGame()', '    @Override protected void onDestroy()') + """
    }
    static class Browse {
        Activity source;
        void bind(Activity a){source=a;}
        void stop(){source=null;}
        void detail(boolean b){}
        void dispose(){}
    }
    interface Events {
        void onActivityCreated(Activity a,Bundle b);
        void onActivityStarted(Activity a);
        void onActivityResumed(Activity a);
        void onActivityPaused(Activity a);
        void onActivityStopped(Activity a);
        void onActivitySaveInstanceState(Activity a,Bundle b);
        void onActivityDestroyed(Activity a);
    }
    static class Session implements Events {
        MainActivity home;
        Session(MainActivity h){
            home=h;
            hgStart=()->{hgPrepared=true;if(host||privateVisit)launchHg();};
            hgMonitor=this::checkHg;
        }
        Handler handler=new Handler();
        Browse browse=new Browse();
        static class Lift { void clear(){} }
        final Lift lift=new Lift();
        String BT="com.chinasoul.bt.",hitboxes="[]";
        HashSet<Activity> screens=new HashSet<>(),started=new HashSet<>();
        Runnable applyVolume=()->{},changed=()->{};
        Activity fastWindow;
        int streamFps;
        List<String> events=new ArrayList<>();
        boolean agreed(){return true;}
        boolean xtAvailable=true;
        boolean warmGuest(){return xtAvailable;}
        boolean visible(){return front!=null && !front.finishing;}
        static class XtPlayer {
            static boolean player(Activity a){return a.player;}
            static boolean detail(Activity a){return a!=null && (a.note || a.player);}
            static boolean noteComplete(Activity a){return a.player;}
            static void fitGuestNote(Activity a){a.fitRequests++;}
        }
        boolean isBt(Activity a){return a!=home;}
        void pausePanel(){}
        void stopVideo(){}
        void clearListener(){}
        void refreshKeys(){}
        void updateAudioMode(){}
        void clearLevels(){}
        void rate(Activity a){}
        void event(String key,String value){events.add(key);}
""" + section(session, '    private WebView web;', '    private Runnable unlisten;') + section(
    session, '    private boolean sharing()', '    // Both seats') + section(
    session, '    boolean active()', '    boolean visible()') + section(
    session, '    private void failed()', '    private boolean isBt(') + section(
    session, '    private void launchHg()', '    void begin(WebView') + section(
    session, '    void begin(WebView', '    // Runs on the UI thread') + section(
    session, '    private void beginSharing(', '    private final Runnable samplePlayer=') + section(
    session, '    private final Runnable noteMode =', '    // Window.Callback') + """
    }
    static class Run {
        final MainActivity h=new MainActivity();
        final Session s=h.cinema;
        final Activity page=new Activity(),player=new Activity();
        Run(String role){
            s.begin(h.game,"0123456789abcdef0123456789abcdef",role);
            assert s.active() && s.started.contains(h);
            h.onPause();
            assert h.readerVoice.stopped==1;
            s.onActivityPaused(h);
            s.onActivityCreated(page,null);s.onActivityStarted(page);s.onActivityResumed(page);
            h.onStop();s.onActivityStopped(h);
            s.handler.advance(2000);
            assert s.active() && !h.paused;
            if(role.equals("host"))assert s.browse.source==page;
            s.onActivityPaused(page);
            assert s.browse.source==null;
            player.player=true;
            s.onActivityCreated(player,null);s.onActivityStarted(player);s.onActivityResumed(player);
            s.onActivityStopped(page);
            assert s.started.size()==1 && s.started.contains(player);
        }
        void assertSameWindow(){
            assert s.front==player && !player.finishing && !page.finishing;
            assert player.window.decor.attached==1 && player.window.decor.removed==0;
            assert h.game.parent==s.glass && s.glass.parent==player.window.decor;
            assert !h.game.suspended && !h.hidden && !h.paused;
            assert !s.events.contains("background") && !s.events.contains("fail");
        }
        void warning(){
            // The volume warning may pause the foreground Activity without
            // stopping it. It can stay open longer than either watchdog.
            s.onActivityPaused(player);
            assert s.front==null && s.browse.source==null;
            s.handler.advance(15000);
            assert s.active() && h.app.registered && h.callsEnded==0;
            s.onActivityResumed(player);
            assertSameWindow();
        }
        void stop(){
            s.onActivityPaused(player);s.onActivityStopped(player);
            assert s.started.isEmpty();
            s.handler.advance(900);
            assert s.active() && !h.game.suspended;
        }
        void startAgain(){
            s.onActivityStarted(player);
            s.handler.advance(2000);
            assert s.active();
            s.onActivityResumed(player);
            assertSameWindow();
        }
    }
    static void hongguo(boolean host){
        MainActivity home=new MainActivity();
        Session s=home.cinema;
        SystemClock.looper=s.handler;
        s.begin(home.game,"0123456789abcdef0123456789abcdef",host?"hg:host":"hg:guest");
        if(!host) {
            s.opening="hg:4:1001:9";
            s.pendingOpen=new HgPlayer.Request();
            s.launchHg();
            s.launchHg();
        }
        assert home.launches==1;
        Activity screen=new Activity();
        screen.focus=false;
        home.onPause();s.onActivityPaused(home);
        s.onActivityCreated(screen,null);s.onActivityStarted(screen);s.onActivityResumed(screen);
        home.onStop();s.onActivityStopped(home);
        s.handler.advance(800);
        assert !screen.player && !s.inPlayer && !screen.finishing;
        screen.focus=true;
        if(host)screen.player=true;
        s.handler.advance(200);
        assert s.inPlayer && screen.player && s.pendingOpen==null && s.browse.source==null;
        if(!host)s.xtOpened=true;  // matching ready sample
        int events=s.events.size();
        // A brief identity gap or a transient player error must never
        // publish browse or finish the partner's player.
        screen.player=false;
        s.handler.advance(600);
        assert s.inPlayer && !screen.finishing && s.events.size()==events;
        screen.player=true;
        s.handler.advance(500);
        s.onActivityPaused(screen);screen.focus=false;
        s.handler.advance(700);
        s.onActivityResumed(screen);
        s.handler.advance(1400);
        assert s.inPlayer && !screen.finishing;
        screen.focus=true;
        s.handler.advance(10000);
        assert s.inPlayer && !screen.finishing && home.callsEnded==0 && !home.paused;
        screen.player=false;screen.catalog=true;
        s.handler.advance(500);
        assert !s.inPlayer;
        assert host ? s.browse.source==screen : screen.finishing;
        assert home.callsEnded==0 && s.active();
    }
    static void guestTimeout(){
        MainActivity home=new MainActivity();
        Session s=home.cinema;
        s.begin(home.game,"0123456789abcdef0123456789abcdef","hg:guest");
        s.opening="hg:4:1001:10";
        s.pendingOpen=new HgPlayer.Request();
        s.launchHg();s.handler.advance(10001);
        assert s.active() && !s.hgLaunching && s.opening==null && s.pendingOpen==null;
        assert s.events.contains("unavailable") && !s.events.contains("fail");
        assert home.callsEnded==0;
        Activity late=new Activity();
        s.onActivityCreated(late,null);s.onActivityStarted(late);
        s.onActivityResumed(late);
        assert late.finishing && s.active() && home.callsEnded==0;
    }
    static void replacement(String role){
        // The initial startup timeout must retire on successful launch. Later,
        // all activities can disappear briefly while changing players.
        Run r=new Run(role);
        Session s=r.s;
        s.handler.advance(7750);
        s.onActivityPaused(r.player);s.onActivityStopped(r.player);
        s.onActivityDestroyed(r.player);s.onActivityDestroyed(r.page);
        s.handler.advance(500); // past the original 10s startup deadline
        assert s.active() && r.h.callsEnded==0 && !s.events.contains("fail") : "stale launch timeout";
        Activity next=new Activity();next.player=true;
        s.onActivityCreated(next,null);s.onActivityStarted(next);s.onActivityResumed(next);
        s.handler.advance(2200);
        assert s.active() && s.front==next && !r.h.hidden && r.h.callsEnded==0;
    }
    static void noteGap(){
        Run r=new Run("xt:host");
        Session s=r.s;
        SystemClock.looper=s.handler;
        Activity a=r.player;a.note=true;
        int transitions=Collections.frequency(s.events,"mode");
        a.player=false;s.handler.advance(380);
        assert s.inPlayer && s.browse.source==null : "XT lost transient player";
        a.player=true;s.handler.advance(350);
        assert Collections.frequency(s.events,"mode")==transitions;
        a.player=false;s.handler.advance(1800);
        assert !s.inPlayer && s.browse.source==a && r.h.callsEnded==0;
    }
    static void lateGuest(String role){
        MainActivity h=new MainActivity();
        Session s=h.cinema;
        s.begin(h.game,"0123456789abcdef0123456789abcdef",role);
        Activity late=new Activity();late.player=true;
        s.onActivityCreated(late,null);s.onActivityStarted(late);s.onActivityResumed(late);
        assert late.finishing && s.front==null && s.active() && h.callsEnded==0 : "late player covered browse";
    }
    static void superseded(String role){
        MainActivity h=new MainActivity();
        Session s=h.cinema;
        s.begin(h.game,"0123456789abcdef0123456789abcdef",role);
        Activity old=new Activity(),next=new Activity();old.player=next.player=true;
        s.opening="one";s.launchGuest(old.intent);
        s.handler.advance(100);
        s.opening="two";s.launchGuest(next.intent);
        s.onActivityResumed(h); // Android briefly resumes the host during handoff.
        assert !s.events.contains("returned");
        s.onActivityCreated(old,null);s.onActivityStarted(old);s.onActivityResumed(old);
        assert old.finishing && s.front==null && "two".equals(s.opening);
        s.onActivityCreated(next,null);s.onActivityStarted(next);s.onActivityResumed(next);
        s.handler.advance(10100);
        assert s.active() && !next.finishing && s.front==next && !s.events.contains("unavailable");
        s.onActivityPaused(next);s.onActivityStopped(next);s.onActivityResumed(h);
        assert s.events.contains("returned") && s.opening==null && s.active();
        s.opening="three";s.launchGuest(new Intent());s.handler.advance(10010);
        assert s.opening==null && s.events.contains("unavailable") && s.active() && h.callsEnded==0;
    }
    public static void main(String[] args){
        for(String role:List.of("xt:host","xt:local","xt:guest")){
            MainActivity h=new MainActivity();h.cinema.xtAvailable=false;
            h.cinema.begin(h.game,"0123456789abcdef0123456789abcdef",role);
            assert h.launches==0 && !h.cinema.active() && h.cinema.events.contains("fail");
            assert h.callsEnded==0 && !h.paused && !h.app.registered;
        }
        superseded("guest");superseded("xt:guest");
        for(String role:List.of("host","xt:host","local","xt:local"))replacement(role);
        noteGap();lateGuest("guest");lateGuest("xt:guest");
        hongguo(true);hongguo(false);guestTimeout();
        for (String role:List.of("xt:host","xt:local","host","local")){
            Run view=new Run(role);view.s.handler.advance(320);
            assert view.page.fitRequests==0 && view.player.fitRequests==0;
            view.s.close();
            assert view.h.callsEnded==0 && !view.h.hidden;
            assert view.h.game.parent==view.h.window.decor && !view.h.game.suspended;
            // Remote end while a permission warning overlays the active
            // player still has a started screen and must preserve the call.
            Run notice=new Run(role);
            notice.s.onActivityPaused(notice.player);
            notice.s.close();
            assert !notice.h.paused && notice.h.callsEnded==0;
            // Once all windows actually stop, a racing remote end must
            // not cancel the privacy cutoff during the foreground debounce.
            Run background=new Run(role);
            background.stop();
            background.s.close();background.s.handler.advance(1800);
            assert background.h.callsEnded==1 && background.h.hidden && background.h.game.suspended;
        }
        for (boolean ready:new boolean[]{false,true}){
            MainActivity h=new MainActivity();
            Session viewer=h.cinema;
            viewer.begin(h.game,"0123456789abcdef0123456789abcdef","xt:guest");
            viewer.opening="xhs:test";
            Activity note=new Activity();
            note.player=ready;note.note=true;
            viewer.onActivityCreated(note,null);viewer.onActivityStarted(note);viewer.onActivityResumed(note);
            viewer.handler.advance(300);
            assert note.fitRequests==(ready?1:0);
            note.player=true;viewer.handler.advance(900);
            assert note.fitRequests==1 && !note.finishing && viewer.browse.source==null;
            viewer.close();
        }
        Run xt=new Run("xt:local");
        assert xt.s.xt && xt.s.privateVisit && xt.s.browse.source==null;
        xt.s.onActivityPaused(xt.player);
        xt.s.host=true;
        xt.s.beginSharing(10);xt.s.handler.advance(320);
        assert xt.s.privateVisit && xt.s.browse.source==null;
        xt.s.onActivityStarted(xt.page);xt.s.onActivityResumed(xt.page);
        xt.s.handler.advance(160);
        assert !xt.s.privateVisit && xt.s.browse.source==xt.page;
        xt.s.close();
        Run cancelled=new Run("xt:local");
        cancelled.s.onActivityPaused(cancelled.player);
        cancelled.s.host=true;cancelled.s.beginSharing(10);
        cancelled.s.close();cancelled.s.handler.advance(1800);
        assert !cancelled.s.active() && cancelled.s.browse.source==null;
        Run local=new Run("local");
        local.warning();
        local.stop();local.s.handler.advance(8000);
        assert local.h.game.suspended && local.h.hidden && local.h.callsEnded==1;
        assert local.s.active() && !local.player.finishing && !local.page.finishing;
        local.startAgain();
        local.s.close();
        assert !local.s.active() && local.player.finishing && local.page.finishing;

        Run host=new Run("host");
        host.warning();
        host.stop();host.startAgain(); // fast foreground bounce cancels deadline
        assert host.h.callsEnded==0;
        host.stop();host.s.handler.advance(8000);
        assert !host.s.active() && !host.h.app.registered;
        assert host.player.finishing && host.page.finishing && host.h.callsEnded==1;
        assert host.h.game.suspended && host.h.hidden && host.h.game.parent==host.h.window.decor;
        assert Collections.frequency(host.s.events,"background")==1;

        MainActivity guest=new MainActivity();
        Session s=guest.cinema;
        s.begin(guest.game,"0123456789abcdef0123456789abcdef","guest");
        guest.onPause();s.onActivityPaused(guest);s.handler.advance(8000);
        assert s.active() && guest.callsEnded==0;
        guest.onStop();s.onActivityStopped(guest);s.handler.advance(2000);
        assert !s.active() && guest.callsEnded==1;
        System.out.println("BT/XT/Hongguo lifecycle: single launch, player gaps, superseded windows, delayed startup timeout, late open, warning, handoff, private stop/return, shared stop, late end and guest privacy OK");
    }
}
"""


def run():
    root = ROOT / 'lab' / 'fix163'
    root.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        src = Path(tmp) / 'LifecycleCheck.java'
        src.write_text(TEST.replace('android.view.WindowManager.', 'WindowManager.'), encoding='utf-8')
        subprocess.run(['java', '-jar', ROOT / 'tools/ecj.jar', '-17', '-proc:none', '-warn:-unusedPrivate',
                        '-encoding', 'UTF-8', '-d', tmp, src], check=True, timeout=30)
        subprocess.run(['java', '-ea', '-cp', tmp, 'LifecycleCheck'], check=True, timeout=20)


if __name__ == '__main__':
    run()

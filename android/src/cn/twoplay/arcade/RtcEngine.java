package cn.twoplay.arcade;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.webrtc.*;
import org.webrtc.PeerConnection.*;
import org.webrtc.audio.JavaAudioDeviceModule;

/**
 * One accepted call, one worker, one peer connection. No signaling socket:
 * offer/answer/trickle ICE are passed through the existing scoped room.
 * The owner keeps its EGL root and both sinks alive until released().
 */
final class RtcEngine {
    interface Listener {
        void event(String type,JSONObject data);
        void released();
    }
    private static boolean initialized;
    static synchronized void initialize(Activity activity) {
        if (initialized) return;
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions
                .builder(activity.getApplicationContext()).setEnableInternalTracer(false)
                .createInitializationOptions());
        initialized=true;
    }

    private final Activity activity;
    private final EglBase.Context egl;
    private final VideoSink local,remote;
    private final Listener listener;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final HandlerThread thread=new HandlerThread("ZhichiRtc",Process.THREAD_PRIORITY_DISPLAY);
    private final Handler owner;
    final MusicLane music;
    private final AtomicBoolean closing=new AtomicBoolean();
    private final AtomicLong received=new AtomicLong();
    private final List<IceCandidate> waiting=new ArrayList<>();
    private final RtcMeter meter=new RtcMeter();
    private boolean remoteLayerRequested;
    private final VideoSink render=this::display;
    private JavaAudioDeviceModule audio;
    private PeerConnectionFactory factory;
    private PeerConnection peer;
    private VideoSource source;
    private AudioSource input;
    private AudioTrack mic,speaker;
    private VideoTrack outgoing,incoming;
    private RtpSender sender;
    private RtcCamera camera;
    private boolean caller,remoteSet,negotiating,connected,voice;
    private boolean muted,hot,busy,stats,video=true,front=true;
    private boolean motion,motionBlocked;
    private int motionPressure;
    private double volume=1;
    private int requested,qualityEpoch,disconnects;
    private final RtcPace pace=new RtcPace();
    private String lastPlan="";
    private int appliedFps;
    private boolean probing;

    RtcEngine(Activity activity,EglBase.Context egl,VideoSink local,VideoSink remote,Listener listener) {
        this.activity=activity;
        this.egl=egl;
        this.local=local;
        this.remote=remote;
        this.listener=listener;
        thread.start();
        owner=new Handler(thread.getLooper());
        music=new MusicLane(owner);
    }

    private interface Task {void run() throws Exception;}
    private void post(Task task){
        if (closing.get()) return;
        owner.post(()->{
            if (closing.get()) return;
            try {task.run();}
            catch(Exception | LinkageError e) {fail("engine");}
        });
    }
    private static JSONObject object(Object... fields) {
        JSONObject o=new JSONObject();
        try {for (int i=0;i<fields.length;i+=2) o.put((String)fields[i],fields[i+1]);}
        catch(JSONException e) {throw new IllegalStateException(e);}
        return o;
    }
    private void emit(String type,JSONObject data) {
        main.post(()->{if (!closing.get()) listener.event(type,data);});
    }
    private void fail(String reason) {
        if (!closing.compareAndSet(false,true)) return;
        main.post(()->listener.event("failure",object("reason",reason)));
        owner.post(this::shutdown);
    }
    void close(){
        if (closing.compareAndSet(false,true)) owner.post(this::shutdown);
    }
    private static void safely(Runnable work){
        try {work.run();} catch(RuntimeException | LinkageError ignored){}
    }
    private void shutdown(){
        // quitSafely drains queued stale CameraDevice callbacks, allowing
        // the generation fence to close an in-flight open even on hangup.
        // Stop feeding textures, then let senders and decoder threads drain
        // before deleting the application-owned tracks or the EGL root.
        if (camera!=null) safely(camera::stop);
        if (outgoing!=null) safely(()->outgoing.removeSink(local));
        if (incoming!=null) safely(()->incoming.removeSink(render));
        if (peer!=null) {
            safely(music::close);
            safely(peer::close);
            safely(peer::dispose);
        }
        if (outgoing!=null) safely(outgoing::dispose);
        if (source!=null) safely(source::dispose);
        if (mic!=null) safely(mic::dispose);
        if (input!=null) safely(input::dispose);
        if (factory!=null) safely(factory::dispose);
        if (audio!=null) safely(audio::release);
        waiting.clear();
        thread.quitSafely();
        main.post(listener::released);
    }

    private static List<IceServer> servers(JSONArray values){
        List<IceServer> list=new ArrayList<>();
        if (values==null) return list;
        for (int i=0;i<Math.min(8,values.length());i++){
            JSONObject item=values.optJSONObject(i);
            if (item==null) continue;
            JSONArray urls=item.optJSONArray("urls");
            if (urls==null) urls=new JSONArray().put(item.optString("urls",""));
            for (int j=0;j<Math.min(8,urls.length());j++){
                String url=urls.optString(j,"");
                if (url.length()>512 || !url.matches("^(stun|turn|turns):[^\\s]+$")) continue;
                list.add(IceServer.builder(url).setUsername(item.optString("username",""))
                        .setPassword(item.optString("credential","")).createIceServer());
            }
        }
        return list;
    }
    private boolean allowed(String name){
        return activity.checkSelfPermission(name)==PackageManager.PERMISSION_GRANTED;
    }
    void start(boolean caller,JSONArray iceServers,JSONObject options){
        post(()->{
            if (peer!=null) return;
            this.caller=caller;
            read(options);
            if (!allowed(Manifest.permission.RECORD_AUDIO) || video&&!allowed(Manifest.permission.CAMERA)){
                fail("permission");return;
            }
            initialize(activity);
            audio=JavaAudioDeviceModule.builder(activity.getApplicationContext())
                    .setAudioSource(MediaRecorder.AudioSource.VOICE_COMMUNICATION)
                    .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                    .setUseHardwareAcousticEchoCanceler(JavaAudioDeviceModule.isBuiltInAcousticEchoCancelerSupported())
                    .setUseHardwareNoiseSuppressor(JavaAudioDeviceModule.isBuiltInNoiseSuppressorSupported())
                    .setUseLowLatency(true).setEnableVolumeLogger(false)
                    .setAudioRecordErrorCallback(new JavaAudioDeviceModule.AudioRecordErrorCallback(){
                        public void onWebRtcAudioRecordInitError(String message){fail("microphone");}
                        public void onWebRtcAudioRecordStartError(JavaAudioDeviceModule.AudioRecordStartErrorCode code,String message){fail("microphone");}
                        public void onWebRtcAudioRecordError(String message){fail("microphone");}
                    })
                    .setAudioTrackErrorCallback(new JavaAudioDeviceModule.AudioTrackErrorCallback(){
                        public void onWebRtcAudioTrackInitError(String message){fail("speaker");}
                        public void onWebRtcAudioTrackStartError(JavaAudioDeviceModule.AudioTrackStartErrorCode code,String message){fail("speaker");}
                        public void onWebRtcAudioTrackError(String message){fail("speaker");}
                    }).createAudioDeviceModule();
            // MediaCodec input Surface and decoder texture output share EGL.
            // Default factories retain WebRTC's own software fallback on
            // devices without a compatible hardware codec.
            factory=PeerConnectionFactory.builder()
                    .setFieldTrials(
                    // A burst of retransmitted frames adds up to 200 ms to the
                    // receive estimate. Keep this protection during loss, then
                    // retire it after 8 clean seconds instead of M150's 60.
                    "WebRTC-JitterEstimatorConfig/nack_count_timeout:8000ms/")
                    .setAudioDeviceModule(audio)
                    .setVideoEncoderFactory(new DefaultVideoEncoderFactory(egl,true,true))
                    .setVideoDecoderFactory(new DefaultVideoDecoderFactory(egl))
                    .createPeerConnectionFactory();
            RTCConfiguration config=new RTCConfiguration(servers(iceServers));
            config.sdpSemantics=SdpSemantics.UNIFIED_PLAN;
            config.bundlePolicy=BundlePolicy.MAXBUNDLE;
            config.rtcpMuxPolicy=RtcpMuxPolicy.REQUIRE;
            config.continualGatheringPolicy=ContinualGatheringPolicy.GATHER_CONTINUALLY;
            config.audioJitterBufferFastAccelerate=true;
            peer=factory.createPeerConnection(config,new Events());
            if (peer==null){fail("connection");return;}
            music.open(peer);
            input=factory.createAudioSource(new MediaConstraints());
            mic=factory.createAudioTrack("zhichi-mic",input);
            source=factory.createVideoSource(false);
            outgoing=factory.createVideoTrack("zhichi-camera",source);
            outgoing.setEnabled(video);
            outgoing.addSink(local);
            mic.setEnabled(!muted);
            peer.setAudioRecording(!muted);
            List<String> ids=Collections.singletonList("zhichi");
            peer.addTrack(mic,ids);
            sender=peer.addTrack(outgoing,ids);
            preferAvc();
            camera=new RtcCamera(activity,owner,egl,source.getCapturerObserver(),new RtcCamera.Events(){
                public void failed(){fail("camera");}
                public void started(boolean facing,int height,int fps,int high){
                    if (closing.get()) return;
                    post(()->{
                        // A late notification from a superseded lens cannot
                        // reset the new sender's control window.
                        if (!video || camera.height()!=height || camera.fps()!=fps || front!=facing) return;
                        pace.reset(SystemClock.elapsedRealtime());
                        // During startup SDP can finish before the first frame.
                        // Do not issue the same encoder configuration twice.
                        applyRate();
                        if(motion&&!camera.recording())motionBlocked=true;
                        emit("camera",object("video",true,"front",facing,"height",height,"fps",fps,
                            "motionOffered",camera.motionOffered(),"motionRequested",motion,
                            "motionActive",camera.recording()));
                        appliedFps=fps;
                    });
                }
            });
            capture();
            if (closing.get()) return;
            seedEstimate();
            emit("ready",object());
            if (caller) peer.createOffer(new Description(true),new MediaConstraints());
            owner.postDelayed(()->{if (!connected) fail("timeout");},17000);
        });
    }

    private void preferAvc(){
        try {
            // Keep feedback, RTX and all alternate codecs negotiated.
            List<RtpCapabilities.CodecCapability> list=new ArrayList<>(
                    factory.getRtpSenderCapabilities(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO).codecs);
            Collections.sort(list,(a,b)->Integer.compare(rank(a),rank(b)));
            for (RtpTransceiver t:peer.getTransceivers()) {
                if (t.getMediaType()==MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO) t.setCodecPreferences(list);
            }
        } catch(RuntimeException ignored) { /* negotiate the platform's default order */ }
    }
    private static int rank(RtpCapabilities.CodecCapability item){
        if (!"H264".equalsIgnoreCase(item.name)) return 2;
        return item.parameters!=null && "1".equals(item.parameters.get("packetization-mode"))?0:1;
    }

    void signal(String op,JSONObject data){
        post(()->{
            if (peer==null || data==null) return;
            if ("ice".equals(op)){
                String text=data.optString("candidate","");
                String mid=data.optString("sdpMid","");
                int line=data.optInt("sdpMLineIndex",-1);
                if (text.isEmpty() || text.length()>4096 || mid.length()>128 || line<0 || line>7) return;
                IceCandidate ice=new IceCandidate(mid,line,text);
                if (!remoteSet){if (waiting.size()<96) waiting.add(ice);}
                else peer.addIceCandidate(ice);
            } else if (!remoteSet&&!negotiating && (caller?"answer":"offer").equals(op)){
                String text=data.optString("sdp","");
                if (text.isEmpty() || text.length()>48*1024){fail("description");return;}
                negotiating=true;
                SessionDescription.Type type=caller?SessionDescription.Type.ANSWER:SessionDescription.Type.OFFER;
                peer.setRemoteDescription(new Description(false),new SessionDescription(type,text));
            }
        });
    }

    private final class Description implements SdpObserver {
        final boolean localDescription;
        Description(boolean localDescription){this.localDescription=localDescription;}
        @Override public void onCreateSuccess(SessionDescription description){
            post(()->peer.setLocalDescription(new Description(true),description));
        }
        @Override public void onSetSuccess(){
            post(()->{
                if (localDescription){
                    SessionDescription local=peer.getLocalDescription();
                    String op=caller?"offer":"answer";
                    emit(op,object("type",op,"sdp",local.description));
                }else{
                    remoteSet=true;
                    // Receiver wrappers obtained from getReceivers are valid
                    // until disposal or the next getReceivers. Never retain
                    // transient callback arguments supplied by JNI.
                    for (RtpReceiver receiver:peer.getReceivers()){
                        MediaStreamTrack t=receiver.track();
                        if (t instanceof AudioTrack && speaker==null){
                            speaker=(AudioTrack)t;
                            speaker.setVolume(volume);
                        }
                        if (t instanceof VideoTrack && incoming==null){
                            incoming=(VideoTrack)t;
                            incoming.addSink(render);
                        }
                    }
                    for (IceCandidate c:waiting) peer.addIceCandidate(c);
                    waiting.clear();
                    if (!caller) peer.createAnswer(new Description(true),new MediaConstraints());
                }
                if (remoteSet && (caller||localDescription)) applyRate();
            });
        }
        @Override public void onCreateFailure(String message){fail("description");}
        @Override public void onSetFailure(String message){fail("description");}
    }

    private final class Events implements PeerConnection.Observer {
        @Override public void onSignalingChange(SignalingState state){}
        @Override public void onIceConnectionChange(IceConnectionState state){}
        @Override public void onIceConnectionReceivingChange(boolean receiving){}
        @Override public void onIceGatheringChange(IceGatheringState state){}
        @Override public void onIceCandidate(IceCandidate candidate){
            emit("ice",object("candidate",candidate.sdp,"sdpMid",candidate.sdpMid,
                    "sdpMLineIndex",candidate.sdpMLineIndex));
        }
        @Override public void onIceCandidatesRemoved(IceCandidate[] candidates){}
        @Override public void onAddStream(MediaStream stream){}
        @Override public void onRemoveStream(MediaStream stream){}
        @Override public void onDataChannel(DataChannel channel){}
        @Override public void onRenegotiationNeeded(){}
        @Override public void onConnectionChange(PeerConnectionState state){
            post(()->{
                if (state==PeerConnectionState.FAILED || state==PeerConnectionState.CLOSED){
                    fail("connection");return;
                }
                if (state==PeerConnectionState.DISCONNECTED){
                    int ticket=++disconnects;
                    owner.postDelayed(()->{if (ticket==disconnects) fail("disconnected");},4800);
                }
                if (state==PeerConnectionState.CONNECTED){
                    disconnects++;
                    if (connected) return;
                    connected=true;
                    emit("connected",object());
                    applyRate();
                    owner.postDelayed(RtcEngine.this::poll,1000);
                }
            });
        }
    }

    private void display(VideoFrame frame){
        if (closing.get()) return;
        remote.onFrame(frame);
        if (received.incrementAndGet()==1) emit("picture",object());
    }

    // One starting estimate. Link speed is only an upper bound.
    // Never force a minimum, bypass GCC or reseed on
    // reconnect, camera change, rotation or when a second encoder starts.
    private void seedEstimate(){
        if (!video || busy || hot || camera.height()<720) return;
        try {
            android.net.ConnectivityManager manager=activity.getSystemService(android.net.ConnectivityManager.class);
            int seed=estimateFor(manager,camera.height(),camera.fps());
            if (seed>0) peer.setBitrate(null,seed,null);
        } catch (RuntimeException | LinkageError unavailable) {
            // Missing capabilities and optional native APIs keep WebRTC defaults.
        }
    }

    static int estimateFor(android.net.ConnectivityManager manager,int height,int fps) {
        if (manager==null) return 0;
        android.net.Network active=manager.getActiveNetwork();
        if (active==null) return 0;
        android.net.NetworkCapabilities link=manager.getNetworkCapabilities(active);
        if (link==null || !link.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED)) return 0;
        if(link.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN))return 0;
        boolean fixed=link.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED) &&
                (link.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) ||
                 link.hasTransport(android.net.NetworkCapabilities.TRANSPORT_ETHERNET));
        // Do not infer cellular performance from the radio generation. Require
        // an available, validated, non-roaming path and a conservative budget.
        boolean cellular=link.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR);
        if(cellular&&(android.os.Build.VERSION.SDK_INT<28 ||
                !link.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING) ||
                !link.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED)))return 0;
        return RtcPace.startBps(height,fps,link.getLinkUpstreamBandwidthKbps(),fixed&&!cellular,cellular);
    }

    private void read(JSONObject o) {
        if (o==null) return;
        video=o.optBoolean("video",video);
        front=o.optBoolean("front",front);
        muted=o.optBoolean("mute",muted);
        volume=PlaybackLevel.receiver(o.optDouble("volume",volume),volume);
        busy=o.optBoolean("busy",busy);
        hot=o.optBoolean("hot",hot);
        stats=o.optBoolean("stats",stats);
        int h=o.optInt("height",requested);
        if (h==0||h==360||h==540||h==720||h==1080) requested=h;
        motion=video&&front&&requested==720&&o.optBoolean("motion",motion);
    }

    private int captureHeight(){
        int h=requested==0?1080:requested;
        return hot?Math.min(h,720):h;
    }

    private int captureFps(){return captureHeight()>=720&&!hot?60:30;}

    void update(JSONObject o){
        post(()->{
            boolean enabled=video,wasFront=front,wasMuted=muted,wasHot=hot,wasMotion=motion;
            int old=requested,oldHeight=captureHeight(),oldFps=captureFps();
            double previousVolume=volume;
            read(o);
            if (peer==null) return;
            if (wasMuted!=muted) {
                mic.setEnabled(!muted);
                peer.setAudioRecording(!muted);
            }
            if (speaker!=null && volume!=previousVolume) speaker.setVolume(volume);
            // Auto and 1080p can request the same sensor stream, as can
            // several tiers when hot. Keep the sensor, EGL and pace history.
            // Explicit changes after a camera failure may still retry.
            if(!motion||motion!=wasMotion)motionBlocked=false;
            if(hot&&motion)motionBlocked=true;
            // An automatic fallback already started ordinary capture. The
            // acknowledgement that clears the option must not start it again.
            boolean changePath=motion!=wasMotion&&(motion||camera.recording());
            boolean retarget=changePath || (requested!=old || wasHot!=hot) &&
                    (oldHeight!=captureHeight() || oldFps!=captureFps() || !camera.onPrimaryRequest());
            if (enabled!=video || video && (wasFront!=front || retarget)){
                capture();
            } else applyRate();
        });
    }

    private void capture(){
        qualityEpoch++;
        appliedFps=0;
        lastPlan="";
        outgoing.setEnabled(video);
        if (!video){
            camera.stop();
            emit("camera",object("video",false,"front",front,"fps",0,"height",0));
            return;
        }
        if (!allowed(Manifest.permission.CAMERA)){fail("permission");return;}
        pace.reset(SystemClock.elapsedRealtime());
        motionPressure=0;
        camera.start(front,captureHeight(),captureFps(),motion&&!motionBlocked&&!hot&&!busy);
        applyRate();
    }

    private void applyRate(){
        if (!video || !remoteSet || camera==null || camera.height()==0 || sender==null) return;
        int height=pace.height(Math.min(camera.height(),requested==0?1080:requested));
        if (hot) height=Math.min(height,540);
        int fps=pace.fps(camera.fps());
        int budget=height>=1080?(fps>30?6200000:3600000):
                height>=720?(fps>30?3200000:1900000):height>=540?1150000:580000;
        // One ceiling for simultaneous upload and queue pressure. The
        // transport controller remains free to use a lower estimate.
        budget=meter.budget(SystemClock.elapsedRealtime(),budget,busy);
        String plan=camera.height()+"/"+height+"/"+fps+"/"+budget;
        if (plan.equals(lastPlan)) return;
        RtpParameters parameters=sender.getParameters();
        if (parameters==null || parameters.encodings.isEmpty()) return;
        parameters.degradationPreference=RtpParameters.DegradationPreference.MAINTAIN_FRAMERATE;
        RtpParameters.Encoding enc=parameters.encodings.get(0);
        enc.maxFramerate=fps;
        enc.maxBitrateBps=budget;
        enc.scaleResolutionDownBy=Math.max(1.0,camera.height()/(double)height);
        if (sender.setParameters(parameters)) {
            lastPlan=plan;
            // Budget the other encoder for the applied RTP cadence. Camera
            // acquisition can intentionally continue at a higher rate.
            if (appliedFps>0 && fps!=appliedFps) emit("senderRate",object("fps",fps));
            appliedFps=fps;
        }
    }

    private void poll(){
        if (closing.get()) return;
        owner.postDelayed(this::poll,1000);
        if (probing) return;
        probing=true;
        int epoch=qualityEpoch;
        try {
            peer.getStats(report->post(()->{
                probing=false;
                if (qualityEpoch!=epoch) return;
                long now=SystemClock.elapsedRealtime();
                JSONObject m=meter.sample(report,now,camera.frames(),received.get(),stats);
                // The peer may be using a fast lens while our own is 30 fps
                // or off. Keep a healthy receiving surface for this call even
                // if the peer later reduces cadence. No per-frame UI traffic.
                if(!remoteLayerRequested && meter.fastRemote()){
                    remoteLayerRequested=true;
                    emit("fastRemote",object());
                }
                if (!voice&&meter.voiceArrived){voice=true;emit("voice",object());}
                if (meter.voicePressure) emit("pressure",object());
                // Disabling uploads must not disable local load control.
                // No statistics, timers or identifiers leave this process.
                if (!stats && video && (meter.reason==1 || meter.reason==2)) emit("limited",object());
                if (m!=null){
                    m.put("cPath",1).put("cHot",hot?1:0).put("cLoad",busy?1:0);
                    if (video && camera.height()>0) {
                        int ceiling=camera.fastHeight();
                        m.put("cCap60",ceiling).put("cLens60",ceiling>=1080?3:ceiling>=720?2:1);
                        m.put("cWantFps",appliedFps>0?appliedFps:camera.fps()).put("cCamFps",camera.fps());
                        m.put("cCamH",camera.height()).put("cCamW",camera.width());
                    }
                    emit("stats",m);
                }
                music.pressure(hot||meter.voicePressure||meter.easing(now));
                adapt(now);
            }));
        } catch(RuntimeException e) { probing=false; }
    }

    private void adapt(long now) {
        if (!video || hot || camera.height()==0 || !remoteSet) return;
        // Keep the camera and its first-frame watchdog intact. Core WebRTC
        // still handles bandwidth adaptation and frame pacing.
        pace.sample(now,camera.height(),camera.fps(),meter.sourceFps,meter.txFps,
                meter.reason,meter.implementation==RtcMeter.SOFTWARE,busy||meter.voicePressure||meter.easing(now));
        if(camera.recording()){
            boolean pressured=meter.voicePressure||meter.implementation==RtcMeter.SOFTWARE||
                pace.fps(camera.fps())<=30||busy&&meter.txFps>=0&&meter.txFps<40||
                meter.sourceFps>0&&meter.sourceFps<40;
            motionPressure=pressured?motionPressure+1:0;
            if(!RtcRecordSurface.cool(activity)||motionPressure>=3){
                // Retire the additional codec pair. No automatic loop of
                // expensive camera probes. The user may select motion again.
                motionBlocked=true;
                capture();
                return;
            }
        }
        // No binder work for an unchanged plan. Retry a rejected parameter
        // update at the next measurement rather than leaving a stale ceiling.
        applyRate();
    }
}

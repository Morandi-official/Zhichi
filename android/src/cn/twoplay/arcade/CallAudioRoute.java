package cn.twoplay.arcade;

import android.app.Activity;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import java.util.List;

/** UI-thread owner of a single call's communication path. Does not query
 * Bluetooth identities, pair devices, change volume, or claim audio focus. */
@SuppressWarnings("deprecation")
final class CallAudioRoute {
    private final Activity activity;
    private final AudioManager manager;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable check = this::route;
    private final Runnable timeout = this::checkConnection;
    private final int priorStream;
    private boolean closed, modeSet, watching, externalSeen;
    private boolean speaker, sco;
    private int requested, confirmed, retried;
    private Runnable stopListener;
    private final AudioDeviceCallback devices = new AudioDeviceCallback() {
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] added) { changed(); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) {
            for (AudioDeviceInfo d : removed) {
                if (d.getId() == confirmed) confirmed = 0;
                if (d.getId() == retried) retried = 0;
                if (d.getId() == requested) releaseRequest();
            }
            changed();
        }
    };

    private CallAudioRoute(Activity owner, AudioManager audio) {
        activity = owner;
        manager = audio;
        priorStream = owner.getVolumeControlStream();
    }

    static CallAudioRoute start(Activity owner) {
        AudioManager audio = owner.getSystemService(AudioManager.class);
        if (audio == null) return null;
        CallAudioRoute call = new CallAudioRoute(owner, audio);
        try {
            int mode = audio.getMode();
            if (mode != AudioManager.MODE_NORMAL && mode != AudioManager.MODE_IN_COMMUNICATION)
                return null;
            // HFP mode changes can transiently remove the A2DP output.
            // Remember it before switching modes to avoid a speaker burst.
            if (mode == AudioManager.MODE_NORMAL) {
                call.outputs();
                audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
                call.modeSet = true;
            }
            owner.setVolumeControlStream(AudioManager.STREAM_VOICE_CALL);
        } catch (RuntimeException denied) {
            call.close();
            return null;
        }
        try {
            audio.registerAudioDeviceCallback(call.devices, call.main);
            call.watching = true;
        } catch (RuntimeException ignored) {}
        if (Build.VERSION.SDK_INT >= 31) {
            try { call.stopListener = Communication.watch(call); }
            catch (RuntimeException ignored) {}
        }
        call.route();
        call.changed();
        return call;
    }

    // Audio output detection and publication of a call endpoint are asynchronous.
    // Re-check on topology changes, without a permanent poll or restarting SCO.
    private void changed() {
        if (closed) return;
        main.removeCallbacks(check);
        main.post(check);
        main.postDelayed(check, 400);
        main.postDelayed(check, 1600);
        main.postDelayed(check, 5000);
    }

    private static boolean wired(int type) {
        return type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
               type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
               type == AudioDeviceInfo.TYPE_USB_HEADSET ||
               type == AudioDeviceInfo.TYPE_USB_DEVICE;
    }

    private static boolean wireless(int type) {
        return type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
               type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
               type == AudioDeviceInfo.TYPE_HEARING_AID ||
               type == AudioDeviceInfo.TYPE_BLE_SPEAKER;
    }

    private static final int CABLE = 1, HFP = 2;
    private int outputs() {
        int found = 0;
        try {
            for (AudioDeviceInfo d : manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                int type = d.getType();
                if (wired(type)) found |= CABLE;
                if (type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) found |= HFP;
                // A2DP is a media sink. It may appear before the HFP microphone,
                // but must never itself be passed to setCommunicationDevice.
                if (wired(type) || wireless(type) || type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP)
                    externalSeen = true;
            }
        } catch (RuntimeException unavailable) {
            // Still try communication-specific discovery, without forcing speaker.
            externalSeen = true;
        }
        return found;
    }

    private void route() {
        if (closed) return;
        try {
            int mode = manager.getMode();
            if (mode != AudioManager.MODE_IN_COMMUNICATION && mode != AudioManager.MODE_NORMAL) return;
            int found = outputs();
            if (Build.VERSION.SDK_INT >= 31) Communication.select(this);
            else legacy((found & CABLE) != 0, (found & HFP) != 0);
        } catch (RuntimeException unavailable) {
            // A route can disappear between enumeration and selection.
            if ((externalSeen && speaker) || sco) releaseRequest();
        }
    }

    // setCommunicationDevice(true) acknowledges the request, not the link.
    // Allow a full 30 seconds for HFP/LE, then retry a stalled endpoint once.
    private void checkConnection() {
        int pending = requested;
        if (closed || pending == 0 || speaker || confirmed != 0 || retried == pending) return;
        route(); // inspect the actual endpoint even if its callback never arrived
        if (confirmed != 0 || requested != pending) return;
        retried = pending;
        releaseRequest();
        route();
    }

    /** Keep API 31 listener classes out of the pre-S verifier. */
    private static final class Communication {
        static Runnable watch(CallAudioRoute call) {
            AudioManager.OnCommunicationDeviceChangedListener listener = device -> call.changed();
            call.manager.addOnCommunicationDeviceChangedListener(call.main::post, listener);
            return () -> call.manager.removeOnCommunicationDeviceChangedListener(listener);
        }

        static void select(CallAudioRoute call) {
            AudioManager audio = call.manager;
            List<AudioDeviceInfo> available = audio.getAvailableCommunicationDevices();
            AudioDeviceInfo current = audio.getCommunicationDevice();
            int now = current == null ? 0 : current.getId();
            AudioDeviceInfo target = null, builtIn = null;
            boolean confirmedPresent = false, requestedPresent = false;
            for (AudioDeviceInfo d : available) {
                int type = d.getType(), id = d.getId();
                if (id == call.requested) requestedPresent = true;
                if (id == call.confirmed) confirmedPresent = true;
                if (type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) builtIn = d;
                if (!wired(type) && !wireless(type)) continue;
                call.externalSeen = true;
                // Keep the current headset. Otherwise prefer a plugged-in cable.
                if (target == null || id == now ||
                    (target.getId() != now && wired(type) && !wired(target.getType()))) target = d;
            }
            if (!confirmedPresent) call.confirmed = 0;
            if (call.requested != 0 && (!requestedPresent || call.externalSeen && call.speaker))
                call.releaseRequest();
            if (call.confirmed != 0 && now != 0 && now != call.confirmed) {
                // A second routing client or the user's output picker changed
                // endpoints while the confirmed headset was still available.
                return;
            }
            if (target == null) {
                // After a headset disconnect, leave the fallback decision to
                // Android. Never force a private call onto the loudspeaker.
                if (call.externalSeen || builtIn == null || current != null &&
                    current.getType() != AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) return;
                target = builtIn;
            }
            if (target.getId() == call.requested) {
                if (!call.speaker && now == call.requested) {
                    call.confirmed = now;
                    call.main.removeCallbacks(call.timeout);
                    call.main.removeCallbacks(call.check);
                }
                return; // Accepted SCO requests can take several seconds.
            }
            if (audio.setCommunicationDevice(target)) {
                call.speaker = target == builtIn;
                call.requested = target.getId();
                call.confirmed = !call.speaker && now == call.requested ? now : 0;
                call.main.removeCallbacks(call.timeout);
                if (wireless(target.getType()) && call.confirmed == 0 && call.retried != call.requested)
                    call.main.postDelayed(call.timeout, 30000);
            }
        }
    }

    private void legacy(boolean cable, boolean handsFree) {
        if (externalSeen && speaker) releaseRequest();
        if (sco && (!handsFree || cable)) releaseRequest();
        if (!cable && handsFree && !sco && !manager.isBluetoothScoOn() &&
                manager.isBluetoothScoAvailableOffCall()) {
            manager.startBluetoothSco();
            sco = true;
            manager.setBluetoothScoOn(true);
        } else if (!externalSeen && !speaker && !manager.isSpeakerphoneOn()) {
            manager.setSpeakerphoneOn(true);
            speaker = true;
        }
    }

    private void releaseRequest() {
        main.removeCallbacks(timeout);
        if (Build.VERSION.SDK_INT >= 31 && requested != 0) {
            try { manager.clearCommunicationDevice(); } catch (RuntimeException ignored) {}
            requested = 0;
        } else if (speaker) {
            try { manager.setSpeakerphoneOn(false); } catch (RuntimeException ignored) {}
        }
        if (sco) {
            try { manager.setBluetoothScoOn(false); } catch (RuntimeException ignored) {}
            try { manager.stopBluetoothSco(); } catch (RuntimeException ignored) {}
        }
        speaker = sco = false;
    }

    void close() {
        if (closed) return;
        closed = true;
        main.removeCallbacks(check);
        if (watching) {
            try { manager.unregisterAudioDeviceCallback(devices); } catch (RuntimeException ignored) {}
        }
        if (stopListener != null) {
            try { stopListener.run(); } catch (RuntimeException ignored) {}
        }
        releaseRequest();
        if (modeSet) {
            try { manager.setMode(AudioManager.MODE_NORMAL); } catch (RuntimeException ignored) {}
        }
        try { activity.setVolumeControlStream(priorStream); } catch (RuntimeException ignored) {}
    }
}

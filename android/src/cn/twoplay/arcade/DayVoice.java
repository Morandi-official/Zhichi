package cn.twoplay.arcade;

/**
 * Physical press guard for the journal microphone. A WebView can deliver a
 * queued "record" after the finger is already up. A permission dialog can also
 * consume the gesture. Neither can authorize a new recording.
 */
final class DayVoice {
    static final int LIMIT_MS=60_000, MIN_MS=350;
    static final int TOUCH=1, KEY=2;
    private int source;

    void down(int input){source=input;}
    boolean held(){return source!=0;}
    boolean up(int input){
        if(input!=source)return false;
        source=0;return true;
    }
    void clear(){source=0;}

    static int recordedSeconds(long millis){
        if(millis<MIN_MS||millis>LIMIT_MS)throw new IllegalArgumentException();
        return (int)((millis+999)/1000);
    }
}

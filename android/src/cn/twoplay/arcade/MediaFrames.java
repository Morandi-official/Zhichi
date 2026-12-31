package cn.twoplay.arcade;

import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.Iterator;

/** In-process, single-use transfers. No disk, network listener, URL reuse or JS-visible session ID. */
final class MediaFrames {
    static final String PREFIX="https://appassets.androidplatform.net/ui/_duo_frame/";
    static final int MAX_BYTES=512*1024;
    private static final char[] HEX="0123456789abcdef".toCharArray();
    private final SecureRandom random=new SecureRandom();
    private final ArrayDeque<Entry> pending=new ArrayDeque<>();
    private final int slots;
    MediaFrames(){this(3);}
    MediaFrames(int slots){
        if(slots<1||slots>6)throw new IllegalArgumentException("Invalid frame capacity");
        this.slots=slots;
    }
    private String active;
    private static final class Entry {
        final String token;
        final long at;
        final byte[] bytes;
        Entry(String token,long at,byte[] bytes){this.token=token;this.at=at;this.bytes=bytes;}
    }
    synchronized void clear(){pending.clear();active=null;}
    private void expire(long now){
        while(!pending.isEmpty()&&now-pending.peekFirst().at>=150)pending.removeFirst();
    }
    // Producer transfers ownership of an immutable encoded frame.
    synchronized String offer(String sid,byte[] data,long now){
        if(sid==null||sid.isEmpty()||data==null||data.length==0||data.length>MAX_BYTES)return null;
        if(!sid.equals(active)){clear();active=sid;}
        expire(now);
        while(pending.size()>=slots)pending.removeFirst();
        byte[] nonce=new byte[16];
        random.nextBytes(nonce);
        char[] chars=new char[32];
        for(int i=0;i<16;i++){
            chars[2*i]=HEX[(nonce[i]&255)>>>4];chars[2*i+1]=HEX[nonce[i]&15];
        }
        String token=new String(chars);
        pending.addLast(new Entry(token,now,data));
        return token;
    }
    synchronized byte[] take(String token,long now){
        expire(now);
        Iterator<Entry> it=pending.iterator();
        while(it.hasNext()){
            Entry e=it.next();
            if(e.token.equals(token)){it.remove();return e.bytes;}
        }
        return null;
    }
}

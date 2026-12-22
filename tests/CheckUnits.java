package cn.twoplay.arcade;
import java.io.*;
import java.nio.*;
public class CheckUnits {
    public static void main(String[] args) throws Exception {
        DataInputStream in = new DataInputStream(System.in);
        BtEncoder.Units parser = new BtEncoder.Units();
        int n = 0, keys = 0;
        for (int total = in.readInt();total > 0;total--) {
            int kind = in.readInt();
            byte[] data = new byte[in.readInt()]; in.readFully(data);
            if(kind==-1) { parser.config(ByteBuffer.wrap(data)); continue; }
            byte[] frame = parser.packet(data);
            if (kind==-2) { if(frame!=null) throw new AssertionError();continue; }
            if(frame==null || parser.key!=(kind==1))throw new AssertionError(n);
            if(parser.key){
                keys++;
                if ((frame[4] & 31) != 7) throw new AssertionError();
            }
            if (keys > 1 || args.length == 0) System.out.write(frame);
            n++;
        }
        System.out.flush();
        if (keys!=3 || n!=72) throw new AssertionError("keys="+keys+" n="+n);
        System.err.println("AVC test passed with "+n+" frames and "+keys+" independent IDR frames");
    }
}

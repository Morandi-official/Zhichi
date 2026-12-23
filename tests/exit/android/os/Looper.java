package android.os;
public class Looper {public static Looper main=new Looper(),worker=new Looper(),cur=worker;public static Looper getMainLooper(){return main;}public static Looper myLooper(){return cur;}}

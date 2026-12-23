package cn.twoplay.arcade;

import android.content.Context;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructStat;
import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** One signed APK. Read its central directory, never decompress game data. */
final class StorageStats {
    private static final String[] KEYS = {"apk","blade","ice","slime","drift","music","shared","other","air","box","papa","sand","rabbit"};
    private static final Pattern IMAGE = Pattern.compile("[0-9a-f]{64}\\.0");
    private static volatile long[] installed;
    private Snapshot shown;

    private static int category(String name) {
        if (name.startsWith("assets/sand/") || name.startsWith("assets/aa/") ||
            name.startsWith("assets/bin/Data/") || name.equals("classes6.dex") ||
            name.matches("lib/arm64-v8a/lib(unity|main|il2cpp|duo_sand|_burst_generated)\\.so")) return 11;
        if (name.startsWith("assets/flash/blade") || name.startsWith("assets/flash/levels/")) return 1;
        if (name.startsWith("assets/flash/ice")) return 2;
        for (int i=1;i<KEYS.length;i++) {
            if (i>=5 && i<=7) continue;
            String k=KEYS[i];
            if (name.startsWith("assets/art/"+k+"/") || name.startsWith("assets/previews/"+k+"-") ||
                    name.equals("assets/flash/"+k+".swf")) return i;
        }
        if (name.startsWith("assets/flash/")) return 6;
        if (name.startsWith("assets/score/") || name.startsWith("assets/art/studio/")) return 5;
        if (name.startsWith("assets/previews/") || name.startsWith("assets/art/")) {
            for (int i=1; i<=4; ++i)
                if (name.startsWith("assets/previews/"+KEYS[i]+"-") ||
                        name.startsWith("assets/art/"+KEYS[i]+"/")) return i;
        }
        return 7;
    }

    private static long[] installed(Context app) {
        long[] saved=installed;
        if (saved!=null) return saved;
        long[] sizes=new long[KEYS.length];
        try {
            File apk=new File(app.getPackageCodePath());
            sizes[0]=apk.length();
            sizes[7]=sizes[0]; // All code, shared UI, BT, signature, ZIP alignment and headers.
            try (ZipFile zip=new ZipFile(apk)) {
                Enumeration<? extends ZipEntry> entries=zip.entries();
                while (entries.hasMoreElements()) {
                    ZipEntry entry=entries.nextElement();
                    int group=category(entry.getName());
                    if (group==7) continue;
                    long bytes=entry.getCompressedSize();
                    if (bytes<0 || bytes>sizes[7]) throw new IOException();
                    sizes[group]+=bytes;
                    sizes[7]-=bytes;
                }
            }
            installed=sizes;
            return sizes;
        } catch (IOException | RuntimeException unavailable) {
            return new long[KEYS.length];
        }
    }

    String read(Context app) {
        long[] bytes=installed(app);
        shown=null;
        try {
            shown=scan(directory(app));
        } catch (IOException | ErrnoException | RuntimeException unavailable) {
            // Missing, busy or unexpected cache layouts are never offered for removal.
        }
        StringBuilder out=new StringBuilder("{");
        for(int i=0;i<KEYS.length;i++)out.append('"').append(KEYS[i]).append("\":").append(bytes[i]).append(',');
        return out.append("\"cache\":").append(shown==null?0:shown.bytes).append('}').toString();
    }

    private static File directory(Context app) throws IOException, ErrnoException {
        File parent=app.getCacheDir();
        if (parent==null || !OsConstants.S_ISDIR(Os.lstat(parent.getPath()).st_mode)) throw new IOException();
        return new File(parent.getCanonicalFile(),"image_manager_disk_cache");
    }

    private static final class Snapshot {
        final Map<String,Long> files=new HashMap<>();
        final long inode;
        long bytes;
        Snapshot(long inode){this.inode=inode;}
    }

    // Glide's single-value disk store has one journal and SHA-256-named .0
    // files. Skip the entire batch on temp files, links, unexpected entries
    // or an active journal rebuild. No walk into any child directory.
    private static Snapshot scan(File dir) throws ErrnoException {
        StructStat root=Os.lstat(dir.getPath());
        if (!OsConstants.S_ISDIR(root.st_mode)) return null;
        String[] names=dir.list();
        if (names==null || names.length<2 || names.length>8192) return null;
        Snapshot result=new Snapshot(root.st_ino);
        for (String name:names) {
            boolean journal=name.equals("journal");
            if (!journal && !IMAGE.matcher(name).matches()) return null;
            StructStat info=Os.lstat(new File(dir,name).getPath());
            if (!OsConstants.S_ISREG(info.st_mode) || info.st_nlink!=1) return null;
            result.files.put(name,info.st_ino);
            result.bytes+=info.st_size;
        }
        return result.files.containsKey("journal") && result.bytes>0 ? result : null;
    }

    private static Object field(Object target,String name) throws ReflectiveOperationException {
        return target.getClass().getField(name).get(target);
    }

    // Never initialize BT or construct its cache just to clear it. Coordinate
    // with the pinned Glide singleton, lazy provider and disk writer locks.
    // A new or unrecognized ABI leaves everything untouched.
    long clear(Context app) {
        Snapshot requested=shown;
        shown=null;
        if (requested==null) return 0;
        try {
            File dir=directory(app);
            Class<?> glide=Class.forName("com.bumptech.glide.a");
            synchronized (glide) {
                Object active=glide.getField("s").get(null);
                if (active==null) return remove(dir,requested,null);
                Object provider=field(field(active,"k"),"f");
                synchronized (provider) {
                    Object cache=field(provider,"k");
                    if (cache==null) return remove(dir,requested,null);
                    if (!"a.Oh".equals(cache.getClass().getName())) return 0;
                    synchronized (cache) {
                        if (!dir.equals(((File)field(cache,"l")).getCanonicalFile())) return 0;
                        Object writers=field(cache,"n");
                        synchronized (writers) {
                            if (!((Map<?,?>)field(writers,"l")).isEmpty()) return 0;
                            Object journal=field(cache,"o");
                            if (journal==null) return remove(dir,requested,null);
                            synchronized (journal) {
                                if (!"a.Nh".equals(journal.getClass().getName()) ||
                                        !dir.equals(((File)field(journal,"k")).getCanonicalFile())) return 0;
                                return remove(dir,requested,cache);
                            }
                        }
                    }
                }
            }
        } catch (ReflectiveOperationException | ErrnoException | IOException | RuntimeException | LinkageError e) {
            return 0;
        }
    }

    private static long remove(File dir, Snapshot requested, Object cache)
            throws IOException, ErrnoException, ReflectiveOperationException {
        Snapshot current=scan(dir);
        if (current==null || current.inode!=requested.inode || current.bytes!=requested.bytes ||
                !current.files.equals(requested.files)) return 0;
        if (cache!=null) {
            // Retire the journal using the same lifecycle as Glide.clear(),
            // but never call its recursive filesystem deletion routine.
            java.lang.reflect.Method reset=cache.getClass().getMethod("c");
            ((Closeable)field(cache,"o")).close();
            reset.invoke(cache);
        }
        long removed=0;
        for (Map.Entry<String,Long> file:current.files.entrySet()) {
            if ("journal".equals(file.getKey())) continue;
            removed+=unlink(dir,current,file.getKey());
        }
        // A stale journal would prevent individual covers from being rebuilt.
        return removed+unlink(dir,current,"journal");
    }

    private static long unlink(File dir, Snapshot snapshot, String name) {
        try {
            StructStat root=Os.lstat(dir.getPath());
            if (!OsConstants.S_ISDIR(root.st_mode) || root.st_ino!=snapshot.inode) return 0;
            File child=new File(dir,name);
            StructStat info=Os.lstat(child.getPath());
            if (info.st_ino==snapshot.files.get(name) && OsConstants.S_ISREG(info.st_mode) &&
                    info.st_nlink==1 && child.delete()) return info.st_size;
        } catch (ErrnoException | RuntimeException changed) { /* report successful removals only */ }
        return 0;
    }
}

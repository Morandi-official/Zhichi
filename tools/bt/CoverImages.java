package cn.twoplay.arcade;

import android.content.Context;
import java.io.InputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Glide adapter for BT 0.9.45. Keep the platform cleartext policy intact.
 * Only this application's image models are examined. No media or API traffic
 * is intercepted and no socket, credential or separate image cache is needed. */
final class CoverImages {
    private CoverImages() {}

    // Match the entire authority, without userinfo, ports other than 80 or
    // subdomains supplied by a feed. Keep the CDN crop, format and query.
    private static final Pattern COVER = Pattern.compile(
            "^(?i:(?:http:)?//(i[0-2]\\.hdslb\\.com)(?::80)?)(/bfs/[^\\s\\\\\\p{Cntrl}]+)$");

    static String secure(Object model) {
        if (!(model instanceof String)) return null;
        String raw = (String) model;
        if (raw.length() > 8192 || raw.startsWith("https:")) return null;
        Matcher m = COVER.matcher(raw);
        return m.matches() ? "https://" + m.group(1) + m.group(2) : null;
    }

    private static Object adapter(Class<?> type, InvocationHandler handler) {
        return Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[]{type},
            (self, method, args) -> {
                switch (method.getName()) {
                    case "equals": return self == args[0];
                    case "hashCode": return System.identityHashCode(self);
                    case "toString": return "BT HTTPS image loader";
                    default: return handler.invoke(self, method, args);
                }
            });
    }

    static boolean install(Context app) {
        try {
            Class<?> glide = Class.forName("com.bumptech.glide.a");
            Object instance = glide.getMethod("b", Context.class).invoke(null, app);
            Object context = glide.getField("n").get(instance);
            Object registry = context.getClass().getMethod("b").invoke(context);
            Object loaders = registry.getClass().getField("a").get(registry);
            Object multi = loaders.getClass().getField("l").get(loaders);

            Class<?> factory = Class.forName("a.EB"), loader = Class.forName("a.DB");
            Class<?> url = Class.forName("a.Yp");
            Constructor<?> model = url.getConstructor(String.class);
            Method build = loader.getMethod("b", Object.class, int.class, int.class, Class.forName("a.UF"));
            Field owner = Class.forName("a.gC").getField("c");
            Method append = registry.getClass().getMethod("c", Class.class, Class.class, factory);

            // Same lock order as Glide's model registry. Resolve its own
            // GlideUrl -> InputStream loader before publishing a new factory.
            synchronized (loaders) {
                synchronized (multi) {
                    List<?> entries = (List<?>) multi.getClass().getField("l").get(multi);
                    Object network = multi.getClass().getMethod("p", Class.class, Class.class)
                            .invoke(multi, url, InputStream.class);
                    if (!loader.isInstance(network)) return false;
                    Object images = adapter(loader, (unused, method, args) -> {
                        String target = secure(args[0]);
                        if ("a".equals(method.getName())) return target != null;
                        if (target == null || !"b".equals(method.getName())) return null;
                        try {
                            return build.invoke(network, model.newInstance(target), args[1], args[2], args[3]);
                        } catch (InvocationTargetException failed) {
                            throw failed.getCause();
                        }
                    });
                    Object create = adapter(factory, (unused, method, args) -> images);
                    int last = entries.size();
                    // Register via Glide to invalidate its model cache, then
                    // try this loader before the built-in HTTP and file paths.
                    append.invoke(registry, String.class, InputStream.class, create);
                    if (entries.size() == last + 1 && owner.get(entries.get(last)) == create)
                        Collections.rotate(entries, 1);
                }
            }
            return true;
        } catch (ReflectiveOperationException | RuntimeException | LinkageError incompatible) {
            // Preserve BT's own loader if a future version changes this ABI.
            return false;
        }
    }
}

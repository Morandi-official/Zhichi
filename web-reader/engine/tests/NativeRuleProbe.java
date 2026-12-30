/* Test-only probe. Uses the real Android import filters on the host JVM.
 * No database, account, network or Android application instance is created. */
package cn.twoplay.arcade;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public final class NativeRuleProbe {
    static Method method(String name, Class<?>... args) throws Exception {
        Method fn=ReaderLibrary.class.getDeclaredMethod(name,args);
        fn.setAccessible(true);
        return fn;
    }
    public static void main(String[] args) throws Exception {
        Method project = method("project",JSONObject.class);
        Method nativeRule = method("nativeRule",JSONObject.class);
        Method safeSearch = method("safeSearch",String.class,String.class);
        Method link = method("link",String.class,String.class);
        try (BufferedReader in=new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
            String s;
            while((s=in.readLine())!=null) {
                JSONObject req=new JSONObject(s);
                JSONObject src=req.getJSONObject("rule");
                String origin=src.optString("bookSourceUrl");
                JSONObject out=new JSONObject();
                out.put("search",safeSearch.invoke(null,origin,src.optString("searchUrl")));
                JSONObject filtered=(JSONObject)project.invoke(null,src);
                if(filtered!=null) out.put("project",filtered);
                out.put("native",filtered!=null && (Boolean)nativeRule.invoke(null,filtered));
                out.put("link",link.invoke(null,origin,req.optString("url")));
                System.out.println(out);
            }
        }
    }
}

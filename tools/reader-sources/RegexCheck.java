import java.util.regex.*;
import java.util.*;
import java.io.*;
import static java.nio.charset.StandardCharsets.UTF_8;
class RegexCheck {
 public static void main(String[] argv) throws Exception {
  var input = new BufferedReader(new InputStreamReader(System.in, UTF_8)); String s;
  while((s=input.readLine())!=null){
   try{ Pattern.compile(s); }
   catch(PatternSyntaxException e){ System.out.println(s); }
  }
 }
}

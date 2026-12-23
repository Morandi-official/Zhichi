// Entry points for the local player only. The Java side schedules every call on
// UnityMain via UnityPlayer.queueGLThreadEvent. Resolve retained methods by
// assembly and signature, never by memory offsets. Only the pending purchase retains a bounded GC handle.
typedef unsigned long usize;
typedef long jlong;
#define JNI __attribute__((visibility("default")))
extern void *il2cpp_thread_current(void);
extern void *il2cpp_domain_get(void);
extern void **il2cpp_domain_get_assemblies(void *,usize *);
extern void *il2cpp_assembly_get_image(void *);
extern const char *il2cpp_image_get_name(void *);
extern void *il2cpp_class_from_name(void *,const char *,const char *);
extern void *il2cpp_class_get_method_from_name(void *,const char *,int);
extern void *il2cpp_runtime_invoke(void *,void *,void **,void **);
extern void *il2cpp_object_unbox(void *);
extern void *il2cpp_object_get_class(void *);
extern void *il2cpp_class_get_field_from_name(void *,const char *);
extern unsigned il2cpp_field_get_flags(void *);
extern void *il2cpp_field_get_value_object(void *,void *);
extern void il2cpp_field_set_value_object(void *,void *,void *);
extern void *il2cpp_method_get_param(void *,unsigned);
extern int il2cpp_type_get_type(void *);
extern unsigned il2cpp_gchandle_new(void *,unsigned char);
extern void *il2cpp_gchandle_get_target(unsigned);
extern void il2cpp_gchandle_free(unsigned);
extern void *il2cpp_string_new(const char *);
extern int sand_offer(void);
extern int sand_mix(int);
static int same(const char *a,const char *b){
 if(!a||!b)return 0;
 while(*a&&*a==*b){a++;b++;}
 return *a==*b;
}
static void *lookup(const char *assembly,const char *space,const char *name){
 if(!il2cpp_thread_current())return 0;
 void *d=il2cpp_domain_get();
 if(!d)return 0;
 usize n=0;
 void **list=il2cpp_domain_get_assemblies(d,&n);
 if(!list||n>4096)return 0;
 for(usize i=0;i<n;i++){
  void *image=il2cpp_assembly_get_image(list[i]);
  if(image&&same(il2cpp_image_get_name(image),assembly))
    return il2cpp_class_from_name(image,space,name);
 }
 return 0;
}
static int invoke(void *klass,void *object,const char *name,void *arg,void **out){
 if(!klass)return 0;
 void *method=il2cpp_class_get_method_from_name(klass,name,arg?1:0);
 if(!method)return 0;
 void *args[1]={arg},*error=0;
 void *v=il2cpp_runtime_invoke(method,object,arg?args:0,&error);
 if(error)return 0;
 if(out)*out=v;
 return 1;
}
static int amount(void *klass,void *user){
 void *object=0;
 if(!invoke(klass,user,"get_Gold",0,&object)||!object)return -1;
 int *n=il2cpp_object_unbox(object);
 return n&&*n>=0?*n:-1;
}
// The local scene's gameplay continuation is Action<bool,string>. Consume it
// exactly once in the Unity thread, without a provider, ad result or receipt.
// The only managed root is released on rejection, pause, cancel or commit.
static unsigned pending;
static void release_pending(void){
 if(pending)il2cpp_gchandle_free(pending);
 pending=0;
}
static void *continuation(void **owner,void **field,void **method){
 void *klass=lookup("Assembly-CSharp.dll","Core.Mgr","AdHandler");
 if(!klass)return 0;
 void *instance=il2cpp_class_get_field_from_name(klass,"Instance");
 *field=il2cpp_class_get_field_from_name(klass,"callback");
 if(!instance||!*field||(il2cpp_field_get_flags(instance)&23)!=22||
    (il2cpp_field_get_flags(*field)&23)!=6)return 0;
 *owner=il2cpp_field_get_value_object(instance,0);
 if(!*owner||il2cpp_object_get_class(*owner)!=klass)return 0;
 void *action=il2cpp_field_get_value_object(*field,*owner);
 if(!action)return 0;
 *method=il2cpp_class_get_method_from_name(il2cpp_object_get_class(action),"Invoke",2);
 if(!*method||il2cpp_type_get_type(il2cpp_method_get_param(*method,0))!=2||
     il2cpp_type_get_type(il2cpp_method_get_param(*method,1))!=14)return 0;
 return action;
}

JNI jlong Java_com_unity3d_player_LocalGame_exchange(void *env,void *clazz,jlong quote,int price){
 void *owner=0,*field=0,*method=0;
 void *action=continuation(&owner,&field,&method);
 if(!action){release_pending();return -1;}
 if(quote && (!pending||il2cpp_gchandle_get_target(pending)!=action)){
    release_pending();return -2;
 }
 void *flow=lookup("Assembly-CSharp.dll","SandArtMatch.Port.UI","PortUIFlow");
 void *klass=lookup("Assembly-CSharp.dll","Game.Datas","UserData"),*user=0;
 int offer=sand_offer(),gold=-1;
 if(offer>0&&flow&&klass&&invoke(flow,0,"get_User",0,&user)&&user&&il2cpp_object_get_class(user)==klass)
    gold=amount(klass,user);
 jlong now=gold<0?-1:((jlong)offer<<32)|(unsigned)gold;
 if(!quote&&!price&&now>0){
    release_pending();
    pending=il2cpp_gchandle_new(action,0);
    if(pending)return now;
 }
 unsigned char bought=0;
 if(now>0&&now==quote&&price>0&&price<=500&&gold>=price){
    int after=gold-price;
    bought=invoke(klass,user,"set_Gold",&after,0)&&amount(klass,user)==after;
    if(!bought&&amount(klass,user)==after)invoke(klass,user,"set_Gold",&gold,0);
 }
 // A null field prevents double submission even if a button is tapped twice.
 il2cpp_field_set_value_object(owner,field,0);
 if(il2cpp_field_get_value_object(field,owner)){
    if(bought&&amount(klass,user)==gold-price)invoke(klass,user,"set_Gold",&gold,0);
    release_pending();
    return -1;
 }
 void *args[]={&bought,il2cpp_string_new(bought?"coins":"cancel")},*error=0;
 release_pending();
 il2cpp_runtime_invoke(method,action,args,&error);
 if(error&&bought){
    if(amount(klass,user)==gold-price)invoke(klass,user,"set_Gold",&gold,0);
    return -2;
 }
 return bought?now:-2;
}
JNI int Java_com_unity3d_player_LocalGame_quality(void *env,void *clazz,int hz,int volume){
 void *app=lookup("UnityEngine.CoreModule.dll","UnityEngine","Application");
 if(!app)return -1;
 static int initialized;
 if(!initialized){
   void *locale=lookup("Assembly-CSharp.dll","","LocalizationUtils");
   initialized=invoke(locale,0,"Init",0,0);
 }
 if(hz==30||hz==60||hz==90||hz==120)invoke(app,0,"set_targetFrameRate",&hz,0);
 if(volume<0||volume>100)return -1;
 return sand_mix(volume);
}
JNI int Java_com_unity3d_player_LocalGame_frameNumber(void *env,void *clazz){
 void *clock=lookup("UnityEngine.CoreModule.dll","UnityEngine","Time"),*v=0;
 if(!invoke(clock,0,"get_renderedFrameCount",0,&v)||!v)return -1;
 int *i=il2cpp_object_unbox(v);return i?*i:-1;
}

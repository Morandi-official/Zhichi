// Entry points for the local player only. The Java side schedules every call on
// UnityMain via UnityPlayer.queueGLThreadEvent. Resolve retained methods by
// assembly and signature, never by memory offsets. Only the pending purchase retains a bounded GC handle.
typedef unsigned long usize;
typedef long jlong;
#define JNI __attribute__((visibility("default")))
extern void *il2cpp_get_corlib(void);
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
extern int sand_ready(void);
extern int sand_mix(int);
static int same(const char *a,const char *b){
 if(!a||!b)return 0;
 while(*a&&*a==*b){a++;b++;}
 return *a==*b;
}
static void *lookup(const char *assembly,const char *space,const char *name){
 // The splash can draw before managed startup. On this player corlib is
 // a plain pointer read. Thread lookup touches TLS and domain_get can
 // initialize the domain, so neither belongs before that check.
 if(!il2cpp_get_corlib()||!il2cpp_thread_current())return 0;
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
// Account values are obtained only through Sand's local UserData API. A
// single UnityMain event reads both replies; no managed pointer crosses JNI.
// These keys correspond to the three item ids in the bundled 1.0.2 shop.
static const char *const inventory_keys[]={"remove","refresh","magnet"};
static const char initial_key[]="zhichiWalletV1";
typedef struct { int gold,item[3],passed; } Wallet;
// Only UnityMain touches this flag. Keep it across pauses of the same
// player: a popup may mask both roots on resume. No managed object is kept.
static int profile_open;
static void *local_user(void **klass){
 void *flow=lookup("Assembly-CSharp.dll","SandArtMatch.Port.UI","PortUIFlow");
 *klass=lookup("Assembly-CSharp.dll","Game.Datas","UserData");
 void *user=0;
 if(!*klass||!invoke(flow,0,"get_User",0,&user)||!user||il2cpp_object_get_class(user)!=*klass)return 0;
 return user;
}
static int count(void *klass,void *user,const char *method,const char *key){
 void *v=0,*arg=key?il2cpp_string_new(key):0;
 if((key&&!arg)||!invoke(klass,user,method,arg,&v)||!v)return -1;
 int *result=il2cpp_object_unbox(v);
 return result?*result:-1;
}
static int valid(int n,int max){return n>=0&&n<=max;}
static int snapshot(void *klass,void *user,Wallet *w){
 if(!user)return 0;
 w->gold=amount(klass,user);
 w->passed=count(klass,user,"get_PassLevelNum",0);
 if(!valid(w->gold,9999999)||w->passed<0)return 0;
 // After the original 2500 pieces are unlocked the game can repeat levels.
 if(w->passed>2500)w->passed=2500;
 for(int i=0;i<3;i++){
    w->item[i]=count(klass,user,"GetProps",inventory_keys[i]);
    if(!valid(w->item[i],99999))return 0;
 }
 return 1;
}
static int set_item(void *klass,void *user,int i,int target){
 int current=count(klass,user,"GetProps",inventory_keys[i]);
 if(!valid(current,99999))return 0;
 if(current==target)return 1;
 int delta=target-current;
 void *method=il2cpp_class_get_method_from_name(klass,"AddProps",2);
 void *args[]={il2cpp_string_new(inventory_keys[i]),&delta},*error=0;
 if(!method||!args[0])return 0;
 il2cpp_runtime_invoke(method,user,args,&error);
 return !error&&count(klass,user,"GetProps",inventory_keys[i])==target;
}
static int set_gold(void *klass,void *user,int target){
 return amount(klass,user)==target||
        (invoke(klass,user,"set_Gold",&target,0)&&amount(klass,user)==target);
}
static jlong pair(const Wallet *w){return ((jlong)w->gold<<32)|w->item[2];}

// 0: inspect, 1: seed a pristine local profile once, 2: compare and
// commit only coins and magnets after an exclusive classic game / gift.
// No level setter, fabricated completion or external account is involved.
JNI jlong Java_com_unity3d_player_LocalGame_wallet(void *env,void *clazz,
                                                 int mode,int a,int b,int c,int d){
 // PortUIFlow.get_User may create a save. Let Load.Awake and Main.Start
 // finish independently before the first read or any initial grant.
 if(mode<0||mode>2||(!profile_open&&mode==2))return -1;
 if((!profile_open||mode==1)&&!sand_ready())return -1;
 void *klass=0,*user=local_user(&klass);
 Wallet before,after;
 if(!snapshot(klass,user,&before))return -1;
 profile_open=1;
 if(mode==0)return pair(&before);
 if(pending||!valid(a,9999999)||!valid(b,99999)||!valid(d,99999))return -1;
 int target;
 if(mode==1){
    if(!valid(c,99999))return -1;
    if(before.gold||before.passed||before.item[0]!=1||before.item[1]!=1||before.item[2]!=1)
       return pair(&before);
    int marked=count(klass,user,"GetSandRecord",initial_key);
    if(marked<0)return -1;
    if(marked)return pair(&before);
    target=a;
 }else if(mode==2){
    if(!valid(c,9999999)||before.gold!=a||before.item[2]!=b)return -1;
    target=c;
 }else return -1;
 // On a net spend, debit first. Re-read and compensate if a setter fails.
 if(target<before.gold&&!set_gold(klass,user,target))goto failed;
 if(mode==1&&(!set_item(klass,user,0,b)||!set_item(klass,user,1,c)))goto failed;
 if(!set_item(klass,user,2,d)||!set_gold(klass,user,target))goto failed;
 if(!snapshot(klass,user,&after)||after.gold!=target||after.item[2]!=d||
    after.item[0]!=(mode==1?b:before.item[0])||after.item[1]!=(mode==1?c:before.item[1])||
    after.passed!=before.passed)goto failed;
 if(mode==1){
    void *key=il2cpp_string_new(initial_key);
    if(!key||!invoke(klass,user,"AddSandRecord",key,0)||
       count(klass,user,"GetSandRecord",initial_key)!=1)goto failed;
 }
 return pair(&after);
failed:
 if(mode==1){
    set_item(klass,user,0,before.item[0]);
    set_item(klass,user,1,before.item[1]);
 }
 set_item(klass,user,2,before.item[2]);
 set_gold(klass,user,before.gold);
 return -1;
}
JNI jlong Java_com_unity3d_player_LocalGame_inventory(void *env,void *clazz){
 if(!profile_open)return -1;
 void *klass=0,*user=local_user(&klass);
 Wallet w;
 if(!snapshot(klass,user,&w))return -1;
 return ((jlong)sand_ready()<<46)|((jlong)w.passed<<34)|((jlong)w.item[1]<<17)|w.item[0];
}

// The receipt must match the offer bound to the original dialog, down to
// the amount. A stale or misconfigured Java UI cannot settle a cheaper one.
static int offer_price(int offer){
 switch(offer){
  case 101:return 120;
  case 201:case 302:return 200;
  case 202:case 303:case 3002:return 380;
  case 301:return 160;
  case 401:return 240;
  case 501:return 40;
  case 801:return 20;
  case 3001:return 50;
  default:return 0;
 }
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
 if(!profile_open||!il2cpp_get_corlib()||!il2cpp_thread_current())return -1;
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
 if(now>0&&now==quote&&price>0&&price==offer_price(offer)&&gold>=price){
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
 // Load.Awake already initializes localization. Never re-enter it from
 // the Android frame callback or scan audio sources on the splash.
 if(!profile_open||volume<0||volume>100)return -1;
 void *app=lookup("UnityEngine.CoreModule.dll","UnityEngine","Application");
 if(!app)return -1;
 if(hz==30||hz==60||hz==90||hz==120)invoke(app,0,"set_targetFrameRate",&hz,0);
 return sand_mix(volume);
}
JNI int Java_com_unity3d_player_LocalGame_frameNumber(void *env,void *clazz){
 if(!profile_open)return -1;
 void *clock=lookup("UnityEngine.CoreModule.dll","UnityEngine","Time"),*v=0;
 if(!invoke(clock,0,"get_renderedFrameCount",0,&v)||!v)return -1;
 int *i=il2cpp_object_unbox(v);return i?*i:-1;
}

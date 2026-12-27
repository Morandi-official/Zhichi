// cc -std=c11 tests/sand-checkout.c -o /tmp/sand-checkout && /tmp/sand-checkout
// Local UI contract only. No Android runtime, network, SDK or save data.
#include <assert.h>
#include <stdio.h>
#include <string.h>
#ifdef NDEBUG
#error Compile this test with assertions enabled.
#endif
#include "../tools/native-sand/edition.c"

enum { USER, FLOW, HANDLER, ACTION, INSTANCE, CALLBACK, CURRENT, READ, WRITE,
       APPLY, BOOLEAN, STRING, PLAYER, SCREEN, FIRST, SECOND, PASSED, GET, ADD, MARK, SETMARK,
       APP, TARGET, RAW, SAND, RAWCLASS, SANDCLASS, GETRAW, GETSAND, GOLD, LEVEL, CURRENTID,
       PROPS, PROPCLASS, SETITEM, IDS, OWN, LISTCLASS, LENGTH, APPEND, POP, CONTAINS, COUNT };
static unsigned char keys[COUNT];
#define ID(name) (&keys[name])
static struct {
    void *request, *root;
    int offer, gold, writes, items, cancelled;
    int fail_root, fail_write, fail_apply;
    int prop[3], changes, ready, marks, passes, fail_change, fail_mark, unavailable;
    int reads, mixes, rate, cold;
    int mail, v1, used, current, album, fail_add, after_stamp, count[2], lists[2][2500];
} ui;

// Use distinct addresses for types, fields, methods and instances.
void *il2cpp_get_corlib(void) { return ui.cold ? NULL : &ui; }
void *il2cpp_thread_current(void) { assert(!ui.cold); return &ui; }
void *il2cpp_domain_get(void) { return &ui; }
void **il2cpp_domain_get_assemblies(void *d, usize *n) {
    static void *images[] = {"Assembly-CSharp.dll","UnityEngine.CoreModule.dll"};
    *n = 2;
    return images;
}
void *il2cpp_assembly_get_image(void *a) { return a; }
const char *il2cpp_image_get_name(void *img) { return img; }
void *il2cpp_class_from_name(void *img, const char *ns, const char *name) {
    assert(!same(name,"LocalizationUtils"));
    if (same(ns,"UnityEngine") && same(name,"Application")) return ID(APP);
    if (same(ns,"Core.Mgr") && same(name,"AdHandler")) return ID(HANDLER);
    if (same(ns,"Game.Datas") && same(name,"UserRunData")) return ID(RAWCLASS);
    if (same(ns,"Game.Datas") && same(name,"SandUserRunData")) return ID(SANDCLASS);
    if (same(ns,"Game.Datas") && same(name,"UserData")) return ID(USER);
    if (same(ns,"SandArtMatch.Port.UI") && same(name,"PortUIFlow")) return ID(FLOW);
    return NULL;
}
void *il2cpp_object_get_class(void *obj) {
    if (obj == ID(RAW)) return ID(RAWCLASS);
    if (obj == ID(SAND)) return ID(SANDCLASS);
    if (obj == ID(PROPS)) return ID(PROPCLASS);
    if (obj == ID(IDS) || obj == ID(OWN)) return ID(LISTCLASS);
    if (obj == ID(PLAYER)) return ID(USER);
    if (obj == ID(SCREEN)) return ID(HANDLER);
    assert(obj == ID(FIRST) || obj == ID(SECOND));
    return ID(ACTION);
}
void *il2cpp_class_get_field_from_name(void *cls, const char *name) {
    if (cls == ID(RAWCLASS) && same(name,"level")) return ID(LEVEL);
    if (cls == ID(SANDCLASS)) {
        if (same(name,"gold")) return ID(GOLD);
        if (same(name,"curLevelId")) return ID(CURRENTID);
        if (same(name,"props")) return ID(PROPS);
        if (same(name,"ownCollects")) return ID(OWN);
        if (same(name,"playedLevelIds")) return ID(IDS);
    }
    assert(cls == ID(HANDLER));
    if (same(name,"Instance")) return ID(INSTANCE);
    assert(same(name,"callback"));
    return ID(CALLBACK);
}
unsigned il2cpp_field_get_flags(void *field) { return field == ID(INSTANCE) ? 22 : 6; }
void *il2cpp_field_get_value_object(void *field, void *obj) {
    if (obj == ID(SAND)) {
        assert(field==ID(IDS)||field==ID(OWN)||field==ID(PROPS));return field;
    }
    if (field == ID(INSTANCE) && !obj) return ID(SCREEN);
    assert(field == ID(CALLBACK) && obj == ID(SCREEN));
    return ui.request;
}
void il2cpp_field_set_value_object(void *obj, void *field, void *value) {
    assert(obj == ID(SCREEN) && field == ID(CALLBACK) && !value);
    ui.request = NULL;
}
void *il2cpp_class_get_method_from_name(void *cls, const char *name, int argc) {
    if (cls == ID(USER) && !argc && same(name,"GetRawData")) return ID(GETRAW);
    if (cls == ID(USER) && !argc && same(name,"get_Sand")) return ID(GETSAND);
    if (cls == ID(PROPCLASS) && argc==2 && same(name,"set_Item")) return ID(SETITEM);
    if (cls == ID(LISTCLASS)) {
        if (!argc && same(name,"get_Count")) return ID(LENGTH);
        if (argc==1 && same(name,"Add")) return ID(APPEND);
        if (argc==1 && same(name,"RemoveAt")) return ID(POP);
        if (argc==1 && same(name,"Contains")) return ID(CONTAINS);
    }
    if (cls == ID(APP) && same(name,"set_targetFrameRate") && argc == 1) return ID(TARGET);
    if (cls == ID(FLOW) && same(name,"get_User") && !argc) return ID(CURRENT);
    if (cls == ID(USER) && same(name,"get_Gold") && !argc) return ID(READ);
    if (cls == ID(USER) && same(name,"set_Gold") && argc == 1) return ID(WRITE);
    if (cls == ID(USER) && same(name,"get_PassLevelNum") && !argc) return ID(PASSED);
    if (cls == ID(USER) && same(name,"GetProps") && argc == 1) return ID(GET);
    if (cls == ID(USER) && same(name,"AddProps") && argc == 2) return ID(ADD);
    if (cls == ID(USER) && same(name,"GetSandRecord") && argc == 1) return ID(MARK);
    if (cls == ID(USER) && same(name,"AddSandRecord") && argc == 1) return ID(SETMARK);
    if (cls == ID(ACTION) && same(name,"Invoke") && argc == 2) return ID(APPLY);
    return NULL;
}
void *il2cpp_method_get_param(void *method, unsigned i) {
    assert(method == ID(APPLY) && i < 2);
    return i ? ID(STRING) : ID(BOOLEAN);
}
void *il2cpp_field_get_type(void *field){return field;}
int il2cpp_type_get_type(void *type) {
    if (type==ID(GOLD)||type==ID(LEVEL)||type==ID(CURRENTID)) return 8;
    if (type==ID(IDS)||type==ID(OWN)||type==ID(PROPS)) return 21;
    return type == ID(BOOLEAN) ? 2 : 14;
}
void il2cpp_field_get_value(void *obj,void *field,void *out) {
    assert(obj==(field==ID(LEVEL)?ID(RAW):ID(SAND)));
    *(int *)out=field==ID(LEVEL)?ui.passes+1:field==ID(GOLD)?ui.gold:ui.current;
}
void il2cpp_field_set_value(void *obj,void *field,void *value) {
    int v=*(int *)value;
    assert(obj==(field==ID(LEVEL)?ID(RAW):ID(SAND)));
    if (field==ID(LEVEL)) ui.passes=v-1;
    else if (field==ID(GOLD)) ui.gold=v;
    else {assert(field==ID(CURRENTID));ui.current=v;}
}
int sand_album_open(int expected){return ui.album && ui.passes==expected;}
void *il2cpp_string_new(const char *s) { return (void *)s; }
void *il2cpp_object_unbox(void *box) { return box; }
unsigned il2cpp_gchandle_new(void *obj, unsigned char pinned) {
    assert(!ui.root && obj == ui.request);
    if (ui.fail_root) return 0;
    ui.root = obj;
    return 1;
}
void *il2cpp_gchandle_get_target(unsigned h) { assert(h == 1); return ui.root; }
void il2cpp_gchandle_free(unsigned h) { assert(h == 1 && ui.root); ui.root = NULL; }
int sand_ready(void) { return ui.ready; }
int sand_offer(void) { return ui.offer; }
int sand_mix(int gain) { ++ui.mixes; return gain; }

void *il2cpp_runtime_invoke(void *method, void *obj, void **args, void **error) {
    assert(error && !*error);
    if (method == ID(TARGET)) { assert(!obj); ui.rate=*(int *)args[0]; return NULL; }
    if (method == ID(CURRENT)) { ++ui.reads; return ui.unavailable ? NULL : ID(PLAYER); }
    if (method == ID(PASSED)) { assert(obj == ID(PLAYER));return &ui.passes; }
    if (method == ID(GETRAW)) return ID(RAW);
    if (method == ID(GETSAND)) return ID(SAND);
    if (obj == ID(OWN) || obj == ID(IDS)) {
        int type=obj==ID(OWN);
        int *list=ui.lists[type], *n=&ui.count[type];
        if (method==ID(LENGTH))return n;
        int v=*(int*)args[0];
        if (method==ID(APPEND)){
            assert(*n<2500);list[(*n)++]=v;
            if (ui.fail_add==v)*error=&ui;
        }else if (method==ID(POP)){
            assert(v==*n-1);--*n;
        }else{
            assert(method==ID(CONTAINS));
            static unsigned char found;found=0;
            for(int i=0;i<*n;i++)if(list[i]==v){found=1;break;}
            return &found;
        }
        return NULL;
    }
    if (method == ID(GET) || method == ID(ADD) || method == ID(SETITEM)) {
        assert(obj == (method==ID(SETITEM)?ID(PROPS):ID(PLAYER)));
        int slot = same(args[0],"remove") ? 0 : same(args[0],"refresh") ? 1 :
                   same(args[0],"magnet") ? 2 : -1;
        assert(slot >= 0);
        if (method != ID(GET)) {
            ui.prop[slot]=(method==ID(ADD)?ui.prop[slot]:0)+*(int *)args[1];
            assert(ui.prop[slot]>=0);
            if (++ui.changes == ui.fail_change) *error=&ui;
        }
        return &ui.prop[slot];
    }
    if (method == ID(MARK) || method == ID(SETMARK)) {
        assert(obj==ID(PLAYER));
        int *marker=same(args[0],"zhichiWalletV1")?&ui.v1:
            same(args[0],"zhichiWalletV2")?&ui.marks:
            same(args[0],"zhichiMail_00abcdef98765432ff12345600000001")?&ui.mail:
            same(args[0],"zhichiLevelPassV1")?&ui.used:NULL;
        assert(marker);
        if (method == ID(SETMARK)) {
            if (ui.fail_mark) *error=&ui;
            else {++*marker;if(ui.after_stamp)*error=&ui;}
        }
        return marker;
    }
    if (method == ID(READ)) { assert(obj == ID(PLAYER)); return &ui.gold; }
    if (method == ID(WRITE)) {
        assert(obj == ID(PLAYER));
        ui.gold = *(int *)args[0];
        if (++ui.writes == 1 && ui.fail_write) *error = &ui;
        return NULL;
    }
    assert(method == ID(APPLY) && !ui.request);
    if (!*(unsigned char *)args[0]) ++ui.cancelled;
    else if (ui.fail_apply) *error = &ui;
    else ++ui.items;
    return NULL;
}

static jlong exchange(jlong quote, int price) {
    return Java_com_unity3d_player_LocalGame_exchange(NULL, NULL, quote, price);
}
static void start(int coins) {
    assert(!ui.root && !pending);
    memset(&ui, 0, sizeof ui);
    profile_open=1;  // A checkout always follows the first successful read.
    ui.offer = 301;
    ui.gold = coins;
    ui.request = ID(FIRST);
}
static jlong ask(int coins) {
    start(coins);
    jlong q = exchange(0, 0);
    assert(q == (((jlong)301 << 32) | coins));
    assert(ui.root == ui.request && ui.gold == coins && !ui.writes && !ui.items);
    return q;
}
static void reject(jlong q, int price, int balance) {
    assert(exchange(q, price) < 0);
    assert(ui.gold == balance && !ui.items && !ui.request && !ui.root);
}

static jlong seed(void) {
    return Java_com_unity3d_player_LocalGame_wallet(NULL,NULL,1,5200,3,3,3);
}
static jlong commit(int old, int magnet, int next, int quantity) {
    return Java_com_unity3d_player_LocalGame_wallet(NULL,NULL,2,old,magnet,next,quantity);
}
static jlong inventory(void) {
    return Java_com_unity3d_player_LocalGame_inventory(NULL,NULL);
}
static void reset(void) {
    start(0);
    ui.request=NULL;
    for (int i=0;i<3;i++)ui.prop[i]=1;
}
static jlong inspect(void) {
    return Java_com_unity3d_player_LocalGame_wallet(NULL,NULL,0,-1,-1,-1,-1);
}
static int quality(void) {
    return Java_com_unity3d_player_LocalGame_quality(NULL,NULL,90,65);
}
static void check_startup(void) {
    reset(); profile_open=0;
    // A colored surface without a root must not force a save into existence.
    assert(inspect()<0 && seed()<0 && inventory()<0 && commit(0,1,80,1)<0);
    assert(exchange(0,0)<0 && quality()<0 && !ui.mixes && !ui.rate);
    assert(!ui.reads && !ui.writes && !ui.changes && !profile_open);
    ui.ready=1; ui.unavailable=1;
    assert(inspect()<0 && ui.reads==1 && !profile_open && quality()<0);
    ui.unavailable=0;
    assert(inspect()==1 && profile_open && !ui.writes);
    assert(quality()==65 && ui.rate==90 && ui.mixes==1);
    // Warm resume with a popup may inspect an existing profile but never seed.
    ui.ready=0;
    assert(inspect()==1 && inventory()==(((jlong)1<<17)|1));
    assert(seed()<0 && !ui.writes && !ui.changes);
    // Late calls after shutdown must not touch thread-local state.
    ui.cold=1;
    assert(inspect()<0 && inventory()<0 && quality()<0 && exchange(0,0)<0);
}
static void check_wallet(void) {
    reset();
    assert(seed()<0 && !ui.marks && !ui.writes);  // UI not yet ready
    ui.unavailable=1;ui.ready=1;
    assert(seed()<0 && inventory()<0 && !ui.writes);
    ui.unavailable=0;
    assert(seed()==(((jlong)5200<<32)|3) && ui.marks==1 && !ui.passes);
    assert(ui.gold==5200 && ui.prop[0]==3 && ui.prop[1]==3 && ui.prop[2]==3);
    assert(seed()==(((jlong)5200<<32)|3) && ui.marks==1); // one initial grant
    ui.gold=520; // existing profile from the previous version
    assert(seed()==(((jlong)520<<32)|3) && ui.marks==1);
    assert(ui.gold==520 && !ui.passes);
    assert(inventory()==(((jlong)1<<46)|((jlong)3<<17)|3));
    ui.ready=2;
    assert(commit(521,3,140,4)<0 && commit(520,2,140,4)<0); // stale quote
    assert(commit(520,3,140,4)==(((jlong)140<<32)|4));
    assert(commit(520,3,140,4)<0 && ui.gold==140 && ui.prop[2]==4); // duplicate
    assert(commit(140,4,640,4)==(((jlong)640<<32)|4)); // welfare code
    assert(commit(640,4,640,0)==((jlong)640<<32));     // use all magnets
    assert(commit(640,0,9999999,99999)>0);
    assert(commit(9999999,99999,10000000,0)<0 && commit(9999999,99999,0,100000)<0);
    ui.passes=2511;
    assert(inventory()==(((jlong)2<<46)|((jlong)2500<<34)|((jlong)3<<17)|3));
    assert(ui.passes==2511 && ui.prop[0]==3 && ui.prop[1]==3);
    reset();ui.ready=1;ui.marks=1;
    assert(seed()==1 && !ui.writes && ui.prop[0]==1);  // spent down to defaults
    reset();ui.ready=1;ui.passes=1;
    assert(seed()==1 && !ui.writes && ui.passes==1);
    reset();ui.ready=1;ui.prop[1]=0;
    assert(seed()==1 && !ui.writes && ui.prop[1]==0);
    reset();ui.ready=1;ui.gold=17;
    assert(seed()==(((jlong)17<<32)|1) && !ui.writes && ui.marks==1);
    reset();ui.ready=1;ui.fail_change=2;
    assert(seed()<0 && !ui.marks && !ui.gold && ui.prop[0]==1 && ui.prop[1]==1 && ui.prop[2]==1);
    reset();ui.ready=1;ui.fail_mark=1;
    assert(seed()<0 && !ui.marks && !ui.gold && ui.prop[0]==1 && ui.prop[1]==1 && ui.prop[2]==1);
    reset();ui.ready=1;ui.gold=380;ui.fail_change=1;
    assert(commit(380,1,0,2)<0 && ui.gold==380 && ui.prop[2]==1);
    reset();ui.ready=1;ui.gold=380;ui.fail_write=1;
    assert(commit(380,1,0,2)<0 && ui.gold==380 && ui.prop[2]==1);
    reset();ui.ready=1;ui.gold=0;ui.fail_write=1;
    assert(commit(0,1,380,2)<0 && !ui.gold && ui.prop[2]==1);
    jlong quote=ask(200);
    assert(commit(200,0,700,1)<0 && ui.gold==200 && !ui.writes); // pending popup
    reject(quote,-1,200);
}
static jlong upgrade(void) {
    return Java_com_unity3d_player_LocalGame_wallet(NULL,NULL,3,5200,3,3,3);
}
static int choose(int n,int old,int serial) {
    return Java_com_unity3d_player_LocalGame_selectLevel(NULL,NULL,n,old,serial);
}
static void check_progress(void) {
    reset();ui.ready=1;ui.v1=1;ui.passes=14;ui.gold=123;ui.prop[0]=9;ui.prop[1]=0;
    assert(upgrade()==(((jlong)4803<<32)|1));
    assert(ui.prop[0]==9 && ui.prop[1]==0 && ui.passes==14 && ui.marks==1);
    jlong got=upgrade();assert(got==seed() && ui.gold==4803 && ui.marks==1);
    ui.gold=0;assert(upgrade()==1 && ui.marks==1); // no grant after spending down
    reset();ui.ready=1;ui.v1=1;
    assert(upgrade()==(((jlong)4680<<32)|1) && ui.marks==1);
    reset();ui.ready=1;ui.v1=1;ui.gold=5200;
    got=seed();assert(got==upgrade() && ui.gold==5200 && ui.marks==1); // ci.116
    reset();ui.ready=1;ui.passes=2;ui.gold=17;ui.fail_mark=1;
    assert(upgrade()<0 && ui.gold==17 && !ui.marks && ui.passes==2);
    ui.fail_mark=0;ui.after_stamp=1;
    assert(upgrade()>0 && ui.gold==4697 && ui.marks==1);
    assert(upgrade()>0 && ui.gold==4697 && ui.marks==1);
    reset();ui.ready=1;ui.gold=9999999;
    assert(upgrade()<0 && ui.gold==9999999 && !ui.marks);
    reset();ui.ready=1;
    assert(upgrade()>0 && ui.gold==5200 && ui.prop[2]==3 && ui.marks==1);
    ui.current=101;
    assert(choose(0,0,0)==0 && choose(10,0,1)<0); // not in album
    ui.album=1;
    assert(choose(1,0,1)<0 && choose(2501,0,1)<0 && choose(10,2,1)<0);
    assert(choose(10,0,2)<0 && !ui.used && !ui.passes);
    ui.fail_add=109;
    assert(choose(10,0,1)<0 && !ui.used && !ui.passes && ui.gold==5200);
    assert(!ui.count[0] && !ui.count[1] && ui.current==101);
    ui.fail_add=0;ui.fail_mark=1;
    assert(choose(10,0,1)<0 && !ui.used && !ui.passes && ui.gold==5200);
    assert(!ui.count[0] && !ui.count[1] && ui.current==101);
    ui.fail_mark=0;ui.after_stamp=1;
    assert(choose(10,0,1)==1 && ui.passes==9 && ui.gold==6100 && ui.current==110);
    assert(choose(0,0,0)==1 && choose(10,0,1)==1 && ui.gold==6100);
    assert(choose(10,9,2)<0 && choose(8,9,2)<0 && choose(20,9,1)<0 && ui.used==1);
    ui.after_stamp=0;
    assert(choose(2500,9,2)==2 && ui.passes==2499 && ui.gold==255100);
    assert(ui.count[0]==2499 && ui.count[1]==2499 && ui.current==2600);
    for(int i=0;i<2499;i++)assert(ui.lists[0][i]==101+i && ui.lists[1][i]==1+i);
    assert(choose(0,0,0)==2 && choose(2500,9,2)==2 && ui.gold==255100);
    assert(choose(2500,9,3)<0 && ui.used==2);
    // Continue the existing V1 Unity counter across successive grants.
    for(int initial=0;initial<=2;initial+=2){
        reset();ui.ready=1;ui.album=1;ui.current=101;ui.used=initial;ui.gold=390;
        for(int i=1;i<=5;i++){
            int serial=initial+i;
            assert(choose(0,0,0)==serial-1);
            assert(choose(i+1,i-1,serial+1)<0 && ui.used==serial-1);
            assert(choose(i+1,i-1,serial)==serial);
            assert(choose(i+1,i-1,serial)==serial); // lost acknowledgement
            assert(ui.used==serial && ui.gold==390+100*i && ui.passes==i);
            assert(ui.count[0]==i && ui.count[1]==i);
        }
    }
    reset();ui.ready=1;ui.album=1;ui.current=101;ui.used=9999;
    assert(choose(2,0,10000)==10000 && choose(0,0,0)==10000);
    assert(choose(3,1,10001)<0 && ui.used==10000 && ui.passes==1);
    ui.used=10001;
    assert(choose(0,0,0)<0 && choose(3,1,2)<0 && ui.passes==1);
    reset();ui.ready=1;ui.album=1;ui.passes=4;ui.current=105;ui.gold=390;
    ui.count[0]=ui.count[1]=1;ui.lists[0][0]=106;ui.lists[1][0]=6;
    assert(choose(9,4,1)==1 && ui.passes==8 && ui.gold==690); // skip 5, 7 and 8 only
    assert(ui.count[0]==4 && ui.count[1]==4 && ui.current==109);
    assert(ui.prop[0]==1 && ui.prop[1]==1 && ui.prop[2]==1);
}
static jlong send_mail(int n) {
    return Java_com_unity3d_player_LocalGame_grant(NULL,NULL,n,1,3,2,0xabcdef,
            (int)0x98765432,(int)0xff123456,1);
}
static void check_mail(void) {
    reset();ui.ready=1;ui.gold=150;ui.passes=30;ui.used=2;
    assert(send_mail(100)<0 && !ui.mail);
    assert(seed()>0 && ui.marks==1);
    assert(send_mail(-1)<0 && send_mail(100000)<0 && !ui.mail);
    ui.gold=9999999;
    assert(send_mail(100)<0 && !ui.mail);
    ui.gold=150;ui.prop[1]=99998;
    assert(send_mail(100)<0 && !ui.mail);
    ui.prop[1]=1;ui.fail_mark=1;
    assert(send_mail(100)<0 && !ui.mail && ui.gold==150);
    assert(ui.prop[0]==1 && ui.prop[1]==1 && ui.prop[2]==1);
    ui.fail_mark=0;ui.after_stamp=1;
    assert(send_mail(100)==(((jlong)250<<32)|3) && ui.mail==1);
    assert(ui.prop[0]==2 && ui.prop[1]==4 && ui.prop[2]==3);
    ui.gold=50;ui.prop[1]=0; // spent after a lost callback
    assert(send_mail(100)==(((jlong)50<<32)|3) && ui.mail==1);
    assert(ui.prop[1]==0 && ui.marks==1 && ui.passes==30 && ui.used==2);
}
int main(void) {
    check_mail();
    check_startup();
    check_wallet();
    check_progress();
    // No purchase or extra grant for a late victory action, including
    // a stale version's quote. The engine has already credited +100.
    start(630);ui.offer=-6;
    assert(exchange(0,0)==-6 && !ui.root && !ui.request && ui.cancelled==1);
    assert(ui.gold==630 && !ui.writes && !ui.items);
    start(630);ui.offer=801;
    assert(exchange(0,0)<0 && !pending && !ui.writes && ui.cancelled==1);
    assert(exchange(((jlong)801<<32)|630,20)<0 && !ui.writes && !ui.items);
    jlong stale=ask(630);ui.offer=-6;
    reject(stale,160,630);
    int offers[]={101,201,202,301,302,303,401,501,3001,3002};
    int costs[]={120,200,380,160,200,380,240,40,50,380};
    for (unsigned i=0;i<sizeof(offers)/sizeof(*offers);i++) {
        start(costs[i]);ui.offer=offers[i];
        jlong quote=exchange(0,0);
        assert(quote>0 && exchange(quote,costs[i])==quote && !ui.gold && ui.items==1);
        start(costs[i]);ui.offer=offers[i];
        reject(exchange(0,0),costs[i]/2,costs[i]);  // untrusted or old price
    }
    jlong q = ask(160);                         // Exact balance, double tap
    assert(exchange(q, 160) == q && !ui.gold && ui.items == 1);
    assert(exchange(q, 160) < 0 && ui.writes == 1 && ui.items == 1 && !ui.request);
    reject(ask(159), 160, 159);                  // Insufficient funds
    assert(!ui.writes && ui.cancelled == 1);
    q = ask(200); ui.offer = 302; reject(q, 160, 200);
    q = ask(200); ui.gold = 225; reject(q, 160, 225);
    reject(ask(200), -1, 200);                // Dialog dismissed
    assert(!ui.writes && ui.cancelled == 1);
    ask(200); reject(0, -1, 200);             // Paused before quote reached UI
    assert(!ui.writes && ui.cancelled == 1);
    reject(ask(800), 501, 800);               // Price outside checkout limit
    assert(!ui.writes);
    q = ask(200); ui.request = NULL; reject(q, 160, 200);
    assert(!ui.writes && !ui.cancelled);
    q = ask(200); ui.request = ID(SECOND);     // Same screen, new request
    assert(exchange(q, 160) < 0 && ui.request == ID(SECOND) && !ui.root && !ui.writes);
    q = exchange(0, 0);
    assert(q > 0 && exchange(q, 160) == q && ui.gold == 40 && ui.items == 1);
    q = ask(200); ui.fail_write = 1; reject(q, 160, 200);
    assert(ui.writes == 2 && ui.cancelled == 1);
    q = ask(200); ui.fail_apply = 1; reject(q, 160, 200);
    assert(ui.writes == 2 && exchange(q, 160) < 0 && ui.gold == 200);
    start(200); ui.fail_root = 1; reject(0, 0, 200);
    start(200); ui.offer = 0; reject(0, 0, 200);
    assert(!pending && !ui.root);
    puts("sand checkout: all local transaction checks passed");
    return 0;
}

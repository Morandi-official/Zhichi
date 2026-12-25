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
       APP, TARGET, COUNT };
static unsigned char keys[COUNT];
#define ID(name) (&keys[name])
static struct {
    void *request, *root;
    int offer, gold, writes, items, cancelled;
    int fail_root, fail_write, fail_apply;
    int prop[3], changes, ready, marks, passes, fail_change, fail_mark, unavailable;
    int reads, mixes, rate, cold;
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
    if (same(ns,"Game.Datas") && same(name,"UserData")) return ID(USER);
    if (same(ns,"SandArtMatch.Port.UI") && same(name,"PortUIFlow")) return ID(FLOW);
    return NULL;
}
void *il2cpp_object_get_class(void *obj) {
    if (obj == ID(PLAYER)) return ID(USER);
    if (obj == ID(SCREEN)) return ID(HANDLER);
    assert(obj == ID(FIRST) || obj == ID(SECOND));
    return ID(ACTION);
}
void *il2cpp_class_get_field_from_name(void *cls, const char *name) {
    assert(cls == ID(HANDLER));
    if (same(name,"Instance")) return ID(INSTANCE);
    assert(same(name,"callback"));
    return ID(CALLBACK);
}
unsigned il2cpp_field_get_flags(void *field) { return field == ID(INSTANCE) ? 22 : 6; }
void *il2cpp_field_get_value_object(void *field, void *obj) {
    if (field == ID(INSTANCE) && !obj) return ID(SCREEN);
    assert(field == ID(CALLBACK) && obj == ID(SCREEN));
    return ui.request;
}
void il2cpp_field_set_value_object(void *obj, void *field, void *value) {
    assert(obj == ID(SCREEN) && field == ID(CALLBACK) && !value);
    ui.request = NULL;
}
void *il2cpp_class_get_method_from_name(void *cls, const char *name, int argc) {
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
int il2cpp_type_get_type(void *type) { return type == ID(BOOLEAN) ? 2 : 14; }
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
    if (method == ID(GET) || method == ID(ADD)) {
        assert(obj == ID(PLAYER));
        int slot = same(args[0],"remove") ? 0 : same(args[0],"refresh") ? 1 :
                   same(args[0],"magnet") ? 2 : -1;
        assert(slot >= 0);
        if (method == ID(ADD)) {
            ui.prop[slot]+=*(int *)args[1];
            assert(ui.prop[slot]>=0);
            if (++ui.changes == ui.fail_change) *error=&ui;
        }
        return &ui.prop[slot];
    }
    if (method == ID(MARK) || method == ID(SETMARK)) {
        assert(obj == ID(PLAYER) && same(args[0],"zhichiWalletV1"));
        if (method == ID(SETMARK)) { if (ui.fail_mark) *error=&ui; else ++ui.marks; }
        return &ui.marks;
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
    assert(seed()==(((jlong)17<<32)|1) && !ui.writes && !ui.marks);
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
int main(void) {
    check_startup();
    check_wallet();
    int offers[]={101,201,202,301,302,303,401,501,801,3001,3002};
    int costs[]={120,200,380,160,200,380,240,40,20,50,380};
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

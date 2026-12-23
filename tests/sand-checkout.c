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
       APPLY, BOOLEAN, STRING, PLAYER, SCREEN, FIRST, SECOND, COUNT };
static unsigned char keys[COUNT];
#define ID(name) (&keys[name])
static struct {
    void *request, *root;
    int offer, gold, writes, items, cancelled;
    int fail_root, fail_write, fail_apply;
} ui;

// Use distinct addresses for types, fields, methods and instances.
void *il2cpp_thread_current(void) { return &ui; }
void *il2cpp_domain_get(void) { return &ui; }
void **il2cpp_domain_get_assemblies(void *d, usize *n) {
    static void *images[] = {"Assembly-CSharp.dll"};
    *n = 1;
    return images;
}
void *il2cpp_assembly_get_image(void *a) { return a; }
const char *il2cpp_image_get_name(void *img) { return img; }
void *il2cpp_class_from_name(void *img, const char *ns, const char *name) {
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
    if (cls == ID(FLOW) && same(name,"get_User") && !argc) return ID(CURRENT);
    if (cls == ID(USER) && same(name,"get_Gold") && !argc) return ID(READ);
    if (cls == ID(USER) && same(name,"set_Gold") && argc == 1) return ID(WRITE);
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
int sand_offer(void) { return ui.offer; }
int sand_mix(int gain) { return gain; }

void *il2cpp_runtime_invoke(void *method, void *obj, void **args, void **error) {
    assert(error && !*error);
    if (method == ID(CURRENT)) return ID(PLAYER);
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

int main(void) {
    jlong q = ask(80);                         // Exact balance, double tap
    assert(exchange(q, 80) == q && !ui.gold && ui.items == 1);
    assert(exchange(q, 80) < 0 && ui.writes == 1 && ui.items == 1 && !ui.request);
    reject(ask(79), 80, 79);                  // Insufficient funds
    assert(!ui.writes && ui.cancelled == 1);
    q = ask(200); ui.offer = 302; reject(q, 80, 200);
    q = ask(200); ui.gold = 225; reject(q, 80, 225);
    reject(ask(200), -1, 200);                // Dialog dismissed
    assert(!ui.writes && ui.cancelled == 1);
    ask(200); reject(0, -1, 200);             // Paused before quote reached UI
    assert(!ui.writes && ui.cancelled == 1);
    reject(ask(800), 501, 800);               // Price outside checkout limit
    assert(!ui.writes);
    q = ask(200); ui.request = NULL; reject(q, 80, 200);
    assert(!ui.writes && !ui.cancelled);
    q = ask(200); ui.request = ID(SECOND);     // Same screen, new request
    assert(exchange(q, 80) < 0 && ui.request == ID(SECOND) && !ui.root && !ui.writes);
    q = exchange(0, 0);
    assert(q > 0 && exchange(q, 80) == q && ui.gold == 120 && ui.items == 1);
    q = ask(200); ui.fail_write = 1; reject(q, 80, 200);
    assert(ui.writes == 2 && ui.cancelled == 1);
    q = ask(200); ui.fail_apply = 1; reject(q, 80, 200);
    assert(ui.writes == 2 && exchange(q, 80) < 0 && ui.gold == 200);
    start(200); ui.fail_root = 1; reject(0, 0, 200);
    start(200); ui.offer = 0; reject(0, 0, 200);
    assert(!pending && !ui.root);
    puts("sand checkout: all local transaction checks passed");
    return 0;
}

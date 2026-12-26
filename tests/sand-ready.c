// cc -std=c11 tests/sand-ready.c -o /tmp/sand-ready && /tmp/sand-ready
// Exercise the real readiness probe against a tiny in-memory UI hierarchy.
#include <assert.h>
#include <stdio.h>
#ifdef NDEBUG
#error Compile this test with assertions enabled.
#endif
#include "../tools/native-sand/offer.c"

static struct {
    int id, busy, inactive, hidden, prefab, beach, header, title, gold;
    int session, level, simulation, failed, wrong, cold, detached, no_manager;
    int rank, disabled, clicks, other;
    int hiddenVideo, hiddenWheel, missingBack, moved, refuse;
    float xy[2];
} ui;
static char manager, view, root, button, header, title, coin, session, level;
static char social, popup, close_button, clicked, cls_button;
static char victory, row, next, video, wheel, back, vector;
static unsigned char yes = 1, no;
static void *truth(int v) { return v ? &yes : &no; }
void *il2cpp_get_corlib(void) { return ui.cold ? NULL : &ui; }
void *il2cpp_thread_current(void) { assert(!ui.cold); return ui.detached ? NULL : &ui; }
void *il2cpp_domain_get(void) { assert(!ui.detached); return &ui; }
void **il2cpp_domain_get_assemblies(void *domain, usize *n) {
    static void *images[] = {"Assembly-CSharp.dll","mscorlib.dll",
                             "UnityEngine.CoreModule.dll","UnityEngine.UI.dll"};
    assert(domain == &ui);
    *n = ui.rank ? 4 : 2;
    return images;
}
void *il2cpp_assembly_get_image(void *assembly) { return assembly; }
const char *il2cpp_image_get_name(void *image) { return image; }
// The class and method tokens below are unique by identity.
static char di, rim, rim_type, target;
static int activated, intercept, disabled, other_kind, failed, absent;
static char mgr, loading, binding, main_ui, game_ui, other_ui, boolean, uid, component;
void *il2cpp_class_from_name(void *image, const char *ns, const char *name) {
    if (equal(image,"mscorlib.dll")) return equal(ns,"System") && equal(name,"Boolean") ? &boolean : NULL;
    if (equal(ns,"UnityEngine") && equal(name,"Vector2")) return &vector;
    if (equal(ns,"UnityEngine.UI") && equal(name,"Button")) return &cls_button;
    if (equal(ns,"SandArtMatch.Port") && equal(name,"SandArtImage")) return &rim_type;
    if (equal(ns,"Core.Mgr") && equal(name,"UIMgr")) return &mgr;
    if (equal(ns,"SandArtMatch.Port") && equal(name,"PortLoading")) return &loading;
    if (equal(ns,"") && equal(name,"UIID")) return &uid;
    if (!equal(ns,"SandArtMatch.Port.UI")) return NULL;
    if (equal(name,"BeachSocialUI")) return &social;
    if (equal(name,"PortUIBinding")) return &binding;
    if (equal(name,"PortMainUI")) return &main_ui;
    if (equal(name,"PortGameUI")) return &game_ui;
    if (equal(name,"PortElsshUI")) return &other_ui;
    return NULL;
}
void *il2cpp_object_get_class(void *obj) {
    if (obj==&rim && !other_kind) return &rim_type;
    if (obj == ui.xy) return &vector;
    if (obj == &popup) return &social;
    if (obj == &manager) return &mgr;
    if (obj == &view && !ui.wrong) return ui.id == 0 ? &main_ui : ui.id == 2 ? &game_ui : &other_ui;
    return obj == &yes || obj == &no ? &boolean : &component;
}
void *il2cpp_class_get_field_from_name(void *cls, const char *name) {
    assert(cls == &mgr && equal(name,"Instance"));
    return &manager;
}
unsigned il2cpp_field_get_flags(void *f) { assert(f == &manager); return 22; }
void *il2cpp_field_get_value_object(void *f, void *obj) {
    assert(f == &manager && !obj); return ui.no_manager ? NULL : &manager;
}
void il2cpp_field_set_value(void *obj,void *f,void *value) {
    (void)obj; (void)f; (void)value;
    assert(0 && "readiness inspection must not recolour the game frame");
}
void *il2cpp_class_get_method_from_name(void *cls, const char *name, int argc) {
    if (equal(name,"get_IsTransitioning")) assert(cls == &loading && !argc);
    else if (equal(name,"GetViewById")) assert(cls == &mgr && argc == 1);
    else if (equal(name,"GetComponent")) assert(cls == &component && argc==1);
    else if (equal(name,"Find") && cls==&component && argc==1) return "Path";
    else if (equal(name,"Find")) assert(cls == &binding && argc == 2);
    else if (equal(name,"SetActive") || equal(name,"set_anchoredPosition")) assert(argc==1);
    else assert(!argc);
    return (void *)name;
}
unsigned il2cpp_method_get_flags(void *m, unsigned *impl) {
    *impl = 0;
    return equal(m,"Find") || equal(m,"get_IsTransitioning") ? 22 : 6;
}
void *il2cpp_runtime_invoke(void *m, void *obj, void **args, void **error) {
    assert(error && !*error);
    if (equal(m,"get_IsTransitioning")) {
        if (ui.failed) *error = &ui;
        return truth(ui.busy);
    }
    if (equal(m,"GetViewById")) {
        int id=*(int *)args[0];
        if (id==ui.id) return &view;
        return ui.rank && (id==5 || id==ui.other) ? &popup : NULL;
    }
    if (equal(m,"GetComponent")) {
        if(obj==&di && args[0]==&rim_type)return &rim;
        assert(obj==&close_button && args[0]==&cls_button);
        return &close_button;
    }
    if (equal(m,"get_raycastTarget")) {
        assert(obj==&rim);
        if(failed)*error=&rim;
        return truth(intercept);
    }
    if (equal(m,"get_enabled")) { assert(obj==&rim); return truth(!disabled); }
    if (equal(m,"IsInteractable")) return truth(!ui.disabled);
    if (equal(m,"get_onClick")) { assert(obj==&close_button); return &clicked; }
    if (equal(m,"Invoke")) {
        assert(obj==&clicked && ui.rank && !ui.disabled && !ui.other);
        ui.clicks++; ui.rank=0;
        return NULL;
    }
    if (equal(m,"get_isActiveAndEnabled")) return truth(!ui.inactive);
    if (equal(m,"get_transform")) return obj == &view ? &root : obj;
    if (equal(m,"get_gameObject")) return obj;
    if (equal(m,"get_activeInHierarchy") || equal(m,"get_activeSelf"))
        return truth(obj==&video?!ui.hiddenVideo:obj==&wheel?!ui.hiddenWheel:!ui.hidden);
    if (equal(m,"get_anchoredPosition")) { assert(obj==&next); return ui.xy; }
    if (equal(m,"set_anchoredPosition")) {
        assert(obj==&next && !((float *)args[0])[0] && !((float *)args[0])[1]);
        if(!ui.refuse)ui.xy[0]=0;
        ui.moved++;
        return NULL;
    }
    if (equal(m,"Path")) {
        if(obj==&root && equal(args[0],"ui3d/targetController"))return &target;
        if(obj==&target && equal(args[0],"di"))return absent?NULL:&di;
        if(obj==&target && equal(args[0],"BeachSandFrame"))return NULL;
        assert(obj==&row);
        if(equal(args[0],"videoBtn"))return &video;
        assert(equal(args[0],"nextBtn"));return &next;
    }
    if (equal(m,"SetActive")) {
        if(obj==&di){
            assert(*(unsigned char *)args[0]==1);
            activated++;
            return NULL;
        }
        assert(!*(unsigned char *)args[0]);
        if(obj==&video)ui.hiddenVideo++;
        else {assert(obj==&wheel);ui.hiddenWheel++;}
        return NULL;
    }
    if (equal(m,"get_Session")) return ui.session ? &session : NULL;
    if (equal(m,"get_Level")) return obj == &session && ui.level ? &level : NULL;
    if (equal(m,"get_Simulation")) return ui.simulation ? &session : NULL;
    assert(equal(m,"Find"));
    if (args[0] == &victory) {
        if (equal(args[1],"btnLayout"))return &row;
        if (equal(args[1],"multiplier"))return &wheel;
        assert(equal(args[1],"backBtn"));return ui.missingBack?NULL:&back;
    }
    if (args[0] == &popup && equal(args[1],"SocialCloseButton")) return &close_button;
    if (args[0] == &header) return ui.title && equal(args[1],"PageTitle") ? &title : NULL;
    assert(args[0] == &root);
    if (ui.beach && equal(args[1],"BeachStartButton")) return &button;
    if (ui.prefab && equal(args[1],"startBtn")) return &button;
    if (ui.header && equal(args[1],"BeachLibraryHeader")) return &header;
    if (ui.gold && equal(args[1],"goldLabel")) return &coin;
    return NULL;
}
void *il2cpp_object_unbox(void *box) { return box; }
void *il2cpp_string_new(const char *s) { return (void *)s; }
void *il2cpp_class_get_type(void *p) { assert(p==&cls_button||p==&rim_type); return p; }
void *il2cpp_type_get_object(void *p) { assert(p==&cls_button||p==&rim_type); return p; }
int il2cpp_string_length(void *p) { (void)p; assert(0); return 0; }
const unsigned short *il2cpp_string_chars(void *p) { (void)p; assert(0); return NULL; }

int main(void) {
    // Only the GameUI's non-interactive decorative image may be restored.
    for(int i=0; i<32; i++){
        disabled=i&1; absent=i&2; intercept=i&4; other_kind=i&8; failed=i&16;
        hud_frame(&view,"Assembly-CSharp.dll","UnityEngine.CoreModule.dll",&boolean);
        assert(activated==1);
    }
    disabled=absent=intercept=other_kind=failed=0;
    // Reject unrecognised and already repositioned status bars.
    Point3 gear={312,0,0},life={-233,0,0},cash={22,0,0};
    assert(portrait_slots(gear,life,cash));
    assert(!portrait_slots((Point3){-313,0,0},life,cash));
    assert(!portrait_slots(gear,(Point3){-196,0,0},(Point3){-12,0,0}));
    assert(!portrait_slots(gear,life,(Point3){22,96,0}));
    ui.cold = 1; assert(!sand_ready() && sand_offer()<0); ui.cold = 0;
    ui.detached = 1; assert(!sand_ready() && sand_offer()<0); ui.detached = 0;
    ui.no_manager = 1; assert(!sand_ready() && status==12); ui.no_manager = 0;
    assert(!sand_ready());
    ui.gold = 1; assert(!sand_ready());
    ui.prefab = 1; assert(sand_ready() == 1);
    ui.prefab = 0; ui.beach = 1; assert(sand_ready() == 1);
    ui.hidden = 1; assert(!sand_ready()); ui.hidden = 0;
    ui.inactive = 1; assert(!sand_ready()); ui.inactive = 0;
    ui.failed = 1; assert(!sand_ready()); ui.failed = 0;
    ui.wrong = 1; assert(!sand_ready()); ui.wrong = 0;
    ui.beach = 0; ui.header = 1; assert(!sand_ready());
    ui.title = 1; assert(sand_ready() == 1);
    // Menu probes can request a bounded retry, but cannot advance startup
    // or turn a board/custom popup into a visible home.
    int (*refresh)(void *,void *)=Java_com_unity3d_player_LocalGame_refreshHome;
    status = 42;
    assert(refresh(NULL,NULL)==1 && status==42);
    ui.busy=1; assert(refresh(NULL,NULL)==2 && status==42); ui.busy=0;
    ui.title=0; assert(refresh(NULL,NULL)==2 && status==42); ui.title=1;
    ui.id=2; assert(refresh(NULL,NULL)==0 && status==42);
    ui.id=8; assert(refresh(NULL,NULL)==0 && status==42);
    ui.id=0; assert(refresh(NULL,NULL)==1 && status==42);
    int (*rank)(void *,void *,int)=Java_com_unity3d_player_LocalGame_pressRank;
    for (int n=0;n<3;n++) {
        ui.rank=1;
        assert(refresh(NULL,NULL)==RANK_SHOWN && !rank(NULL,NULL,0));
        ui.disabled=1; assert(!rank(NULL,NULL,1)); ui.disabled=0;
        ui.other=22; assert(refresh(NULL,NULL)==2 && !rank(NULL,NULL,1)); ui.other=0;
        assert(rank(NULL,NULL,1) && ui.clicks==n+1);
        assert(!rank(NULL,NULL,1) && !rank(NULL,NULL,2) && refresh(NULL,NULL)==1);
    }
    ui.id = 2; ui.session = 1; assert(!sand_ready());
    ui.level = 1; ui.busy = 1; assert(!sand_ready() && status==14);
    ui.busy = 0; assert(sand_ready() == 2 && status==17);
    ui.id = 17; assert(!sand_ready());
    ui.simulation = 1; assert(sand_ready() == 2);
    ui.id = 1; assert(!sand_ready());
    // Never hide the original menu under a mismatched touch target.
    // Retire the extra action even while next/back are still animating.
    ui.xy[0]=154;ui.missingBack=1;
    assert(!victory_controls(&ui,&victory,&boolean,&ui));
    assert(ui.hiddenWheel==1 && ui.hiddenVideo==1 && !ui.moved);
    ui.missingBack=0;ui.xy[0]=50;
    assert(!victory_controls(&ui,&victory,&boolean,&ui) && !ui.moved);
    ui.xy[0]=154;ui.refuse=1;
    assert(!victory_controls(&ui,&victory,&boolean,&ui) && ui.moved==1);
    ui.refuse=0;
    assert(victory_controls(&ui,&victory,&boolean,&ui) && ui.moved==2 && !ui.xy[0]);
    assert(victory_controls(&ui,&victory,&boolean,&ui) && ui.moved==2);
    assert(ui.hiddenWheel==1 && ui.hiddenVideo==1 && ui.clicks==3);
    puts("sand readiness: home, tabs, boards, transitions and incomplete views passed");
}

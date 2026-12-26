// Read-only local offer lookup for the supplied SandArt 1.0.2 player.
// Call on UnityMain at request and confirmation, never poll per frame.
// Offer checks only read public getters and fields. No managed object survives
// this call. A stale view, an ambiguous popup or a missing method fails closed.
typedef unsigned long usize;
extern void *il2cpp_get_corlib(void);
extern void *il2cpp_thread_current(void);
extern void *il2cpp_domain_get(void);
extern void **il2cpp_domain_get_assemblies(void *, usize *);
extern void *il2cpp_assembly_get_image(void *);
extern const char *il2cpp_image_get_name(void *);
extern void *il2cpp_class_from_name(void *, const char *, const char *);
extern void *il2cpp_class_get_field_from_name(void *, const char *);
extern unsigned il2cpp_field_get_flags(void *);
extern void *il2cpp_field_get_value_object(void *, void *);
extern void *il2cpp_class_get_method_from_name(void *, const char *, int);
extern unsigned il2cpp_method_get_flags(void *, unsigned *);
extern void *il2cpp_runtime_invoke(void *, void *, void **, void **);
extern void *il2cpp_object_get_class(void *);
extern void *il2cpp_object_unbox(void *);
extern void *il2cpp_class_get_type(void *);
extern void *il2cpp_type_get_object(void *);
extern void *il2cpp_string_new(const char *);
extern int il2cpp_string_length(void *);
extern const unsigned short *il2cpp_string_chars(void *);

static int equal(const char *a, const char *b) {
    if (!a || !b) return 0;
    while (*a && *a == *b) { ++a; ++b; }
    return *a == *b;
}

// Access bits: public = 6, static = 16.
static void *field(void *klass, void *obj, const char *name) {
    if (!klass) return 0;
    void *f = il2cpp_class_get_field_from_name(klass, name);
    if (!f || (il2cpp_field_get_flags(f) & 23) != (obj ? 6 : 22)) return 0;
    return il2cpp_field_get_value_object(f, obj);
}

static void *method(void *klass, const char *name, int argc, unsigned is_static) {
    if (!klass) return 0;
    void *m = il2cpp_class_get_method_from_name(klass, name, argc);
    unsigned impl = 0;
    if (!m || (il2cpp_method_get_flags(m, &impl) & 23) != (is_static ? 22 : 6)) return 0;
    return m;
}

static void *read_property(void *obj, const char *name) {
    if (!obj) return 0;
    void *m = method(il2cpp_object_get_class(obj), name, 0, 0), *error = 0;
    if (!m) return 0;
    void *v = il2cpp_runtime_invoke(m, obj, 0, &error);
    return error ? 0 : v;
}

static int number(void *box, void *expected) {
    if (!box || !expected || il2cpp_object_get_class(box) != expected) return -1;
    int *value = il2cpp_object_unbox(box);
    return value ? *value : -1;
}

static int active(void *obj, const char *name, void *boolean) {
    void *v = read_property(obj, name);
    if (!v || il2cpp_object_get_class(v) != boolean) return 0;
    unsigned char *p = il2cpp_object_unbox(v);
    return p && *p;
}

#define UI "SandArtMatch.Port.UI"

// Find only the named descendant of this panel, and ignore hidden controls.
static void *visible_child(void *assembly, void *panel, const char *name, void *boolean) {
    void *binding = il2cpp_class_from_name(assembly, UI, "PortUIBinding");
    void *find = method(binding, "Find", 2, 1), *error = 0;
    void *root = read_property(panel, "get_transform");
    if (!find || !root) return 0;
    void *args[] = {root, il2cpp_string_new(name)};
    if (!args[1]) return 0;
    void *child = il2cpp_runtime_invoke(find, 0, args, &error);
    if (error || !child) return 0;
    return active(read_property(child, "get_gameObject"), "get_activeInHierarchy", boolean)
        ? child : 0;
}

static void *component_of(void *node, void *klass) {
    if (!node || !klass) return 0;
    // On this assembly Transform retains only GetComponent(System.Type).
    void *m = method(il2cpp_object_get_class(node),"GetComponent",1,0);
    void *type = il2cpp_class_get_type(klass), *error = 0;
    if (!m || !type) return 0;
    void *args[] = {il2cpp_type_get_object(type)};
    if (!args[0]) return 0;
    void *component = il2cpp_runtime_invoke(m,node,args,&error);
    return error ? 0 : component;
}

// PortPopupUI.Props sets a visible title. The three tools share their panel;
// never infer which one the user selected from inventory or the last click.
static int tool(void *assembly, void *panel, void *boolean, void *text, void *string) {
    void *title = visible_child(assembly, panel, "titleLabel", boolean);
    if (!title || !text) return 0;
    void *label = component_of(title,text);
    if (!active(label, "get_isActiveAndEnabled", boolean)) return 0;
    void *value = read_property(label, "get_text");
    if (!value || il2cpp_object_get_class(value) != string || il2cpp_string_length(value) != 4)
        return 0;
    const unsigned short *s = il2cpp_string_chars(value);
    if (!s) return 0;
    static const unsigned short titles[][5] = {u"消除道具", u"打乱道具", u"磁铁道具"};
    for (int i = 0; i < 3; ++i) {
        int j = 0;
        while (j < 4 && titles[i][j] == s[j]) ++j;
        if (j == 4) return 301 + i;
    }
    return 0;
}

// Same comparison as PortGameUI.OnStateChanged when the revive panel opens.
static int revive(void *game, void *integer) {
    void *session = read_property(game, "get_Session");
    void *level = read_property(session, "get_Level");
    if (!level) return 0;
    int slots = number(read_property(session, "get_UnlockedSlots"), integer);
    int max = number(field(il2cpp_object_get_class(level), level, "max"), integer);
    if (slots < 0 || max <= 0) return 0;
    return slots < max ? 201 : 202;
}

// BeachHomeUI.Build hides the prefab's original children, then creates
// the real start button or a separate header in the collection/shop tab.
// A gold counter alone is also present during setup and isn't usable UI.
static int home_ready(void *assembly, void *view, void *boolean) {
    if (visible_child(assembly, view, "BeachStartButton", boolean)
        || visible_child(assembly, view, "startBtn", boolean)) return 1;
    void *header = visible_child(assembly, view, "BeachLibraryHeader", boolean);
    return header && visible_child(assembly, header, "PageTitle", boolean);
}

// Never accept a boot animation or empty SurfaceView as gameplay. Probe
// only the main menu and two boards; polling the full list is for checkout.
// Local enum, written/read on the UnityMain thread only. Never report
// user values, object identities or hierarchy names through the bridge.
static int status;
__attribute__((visibility("default")))
int Java_com_unity3d_player_LocalGame_sceneStage(void *env, void *klass) {
    (void)env; (void)klass;
    return status;
}

#include "home.h"
#include "library.h"
#include "album.h"
#include "gutters.h"
#include "hud.h"
#include "cards.h"

enum scan { OFFER, READINESS, REVISIT, RANK_OPEN, RANK_CLOSE, BOARD_HUD };
enum { RANK_SHOWN=(1<<16)|2, RANK_PRESSED=3 };
static int inspect_ui(enum scan purpose, int chapter) {
    int readiness = purpose == READINESS;
    if (readiness) status = 11;
    // No TLS/domain access until managed startup has published corlib.
    if (!il2cpp_get_corlib() || !il2cpp_thread_current()) return -1;
    void *domain = il2cpp_domain_get();
    if (!domain) return -1;
    usize n = 0;
    void **list = il2cpp_domain_get_assemblies(domain, &n);
    if (!list || n > 4096) return -1;
    void *assembly = 0, *system = 0, *tmp = 0, *core = 0, *ui = 0, *group = 0;
    for (usize i = 0; i < n; ++i) {
        void *image = il2cpp_assembly_get_image(list[i]);
        if (!image) continue;
        const char *s = il2cpp_image_get_name(image);
        if (equal(s, "Assembly-CSharp.dll")) assembly = image;
        else if (equal(s, "mscorlib.dll")) system = image;
        else if (equal(s, "Unity.TextMeshPro.dll")) tmp = image;
        else if (equal(s, "UnityEngine.CoreModule.dll")) core = image;
        else if (equal(s, "UnityEngine.UI.dll")) ui = image;
        else if ((purpose == REVISIT || purpose == RANK_OPEN || purpose == BOARD_HUD) &&
                 equal(s,"UnityEngine.UIModule.dll"))
            group = il2cpp_class_from_name(image,"UnityEngine","CanvasGroup");
    }
    if (!assembly || !system) return -1;
    if (readiness) status = 12;
    void *boolean = il2cpp_class_from_name(system, "System", "Boolean");
    void *uiid = il2cpp_class_from_name(assembly, "", "UIID");
    void *mgr = il2cpp_class_from_name(assembly, "Core.Mgr", "UIMgr");
    void *instance = field(mgr, 0, "Instance");
    void *get = method(mgr, "GetViewById", 1, 0);
    if (!instance || il2cpp_object_get_class(instance) != mgr || !get || !boolean || !uiid)
        return -1;

    if (purpose != OFFER) {
        if (readiness) status = 13;
        // The board may be active but still covered by the input shield.
        // Reveal clears this flag when it has unblocked touch events.
        void *loading = il2cpp_class_from_name(assembly, "SandArtMatch.Port", "PortLoading");
        void *busy = method(loading, "get_IsTransitioning", 0, 1), *exception = 0;
        if (!busy) return 0;
        void *state = il2cpp_runtime_invoke(busy, 0, 0, &exception);
        if (exception || !state || il2cpp_object_get_class(state) != boolean) return 0;
        unsigned char *blocked = il2cpp_object_unbox(state);
        if (!blocked) return 0;
        if (readiness) status = 14;
        if (*blocked) return (readiness || purpose==BOARD_HUD) ? 0 : 2;
        if (purpose==BOARD_HUD)
            return inspect_hud(assembly,system,tmp,boolean,instance,get,chapter,group,core,ui);
        if (purpose==REVISIT && chapter<0 && core && ui) {
            int card=inspect_cards(assembly,core,ui,boolean,instance,get,system,group);
            if (card) return card;
        }
        if (readiness) status = 15;
        static const int ids[] = {2, 0, 17};
        for (unsigned index = 0; index < sizeof(ids) / sizeof(ids[0]); ++index) {
            int id = ids[index];
            // Revisit only the menu. Do not touch the game session or checkout.
            if (!readiness && id != 0) continue;
            void *args[] = {&id}, *error = 0;
            void *view = il2cpp_runtime_invoke(get, instance, args, &error);
            if (error || !view || !active(view, "get_isActiveAndEnabled", boolean)) continue;
            if (readiness) status = 16;
            void *klass = il2cpp_object_get_class(view);
            if (id == 2) {
                if (klass == il2cpp_class_from_name(assembly, UI, "PortGameUI")
                        && read_property(read_property(view, "get_Session"), "get_Level")) return 2;
            } else if (id == 17) {
                if (klass == il2cpp_class_from_name(assembly, UI, "PortElsshUI")
                        && read_property(view, "get_Simulation")) return 2;
            } else if (klass == il2cpp_class_from_name(assembly, UI, "PortMainUI")) {
                if (!readiness && core && ui) {
                    // UIMgr keeps the main panel behind its modals. Only
                    // PanelRank can accept a rank close, never the visually
                    // similar daily-sign popup, settings or a purchase.
                    void *rank = 0;
                    for (int other=2; other<=24; other++) {
                        void *panel = il2cpp_runtime_invoke(get,instance,(void *[]){&other},&error);
                        if (error || (panel && other!=5)) return 2;
                        if (panel) rank=panel;
                    }
                    if (rank) {
                        if (purpose==RANK_OPEN || il2cpp_object_get_class(rank)!=
                            il2cpp_class_from_name(assembly,UI,"BeachSocialUI") ||
                            !active(rank,"get_isActiveAndEnabled",boolean)) return 2;
                        void *close=visible_child(assembly,rank,"SocialCloseButton",boolean);
                        if (!close) return 2;
                        if (purpose==RANK_CLOSE)
                            return rank_button(close,ui,boolean) ? RANK_PRESSED : 2;
                        return RANK_SHOWN;
                    }
                    if (purpose==RANK_CLOSE) return 2;
                    if (purpose==REVISIT && chapter<0) {
                        home_style(assembly,view,boolean,core);
                        library_style(view,boolean,core,system,tmp,assembly,ui);
                        tablet_fullbleed(view,core,system);
                    }
                    int page=inspect_menu(view,assembly,system,core,ui,boolean,group,chapter);
                    if (purpose!=RANK_OPEN) return page;
                    if ((page&15)!=5) return 2;
                    void *home=visible_child(assembly,view,"BeachHome",boolean);
                    return rank_button(at_path(home,"BeachRankButton"),ui,boolean)
                        ? RANK_PRESSED : 2;
                }
                if (!readiness && purpose!=REVISIT) return 2;
                if (!home_ready(assembly, view, boolean)) {
                    if (!readiness) return 2;
                    continue;
                }
                home_style(assembly,view,boolean,core);
                library_style(view,boolean,core,system,tmp,assembly,ui);
                tablet_fullbleed(view,core,system);
                return 1;
            }
        }
        return 0;
    }

    // GetViewById reads the open stack, not the inactive prefab cache.
    // A transient toast (1) can coexist with an offer. Reject competing modals.
    void *game = 0, *home = 0, *sub = 0, *popup = 0;
    int modal = -1;
    for (int id = 0; id <= 24; ++id) {
        if (id == 1) continue;
        void *args[] = {&id}, *error = 0;
        void *panel = il2cpp_runtime_invoke(get, instance, args, &error);
        if (error) return -1;
        if (!panel) continue;
        void *klass = il2cpp_object_get_class(panel);
        if (number(field(klass, panel, "uid"), uiid) != id ||
            !active(panel, "get_isActiveAndEnabled", boolean)) return -1;
        if (id == 0) home = panel;
        else if (id == 2) game = panel;
        else if (id == 17) sub = panel;
        else {
            if (modal >= 0) return 0;
            modal = id;
            popup = panel;
        }
    }
    if (!home && !game && !sub && !popup) return -1;
    if ((game && sub) ||
        (game && il2cpp_object_get_class(game) != il2cpp_class_from_name(assembly, UI, "PortGameUI")) ||
        (sub && il2cpp_object_get_class(sub) != il2cpp_class_from_name(assembly, UI, "PortElsshUI")) ||
        (popup && il2cpp_object_get_class(popup) != il2cpp_class_from_name(assembly, UI, "PortPopupUI")))
        return 0;
    switch (modal) {
        case 6: return -6;  // No checkout on the already-settled victory.
        case 8: return revive(game, il2cpp_class_from_name(system, "System", "Int32"));
        case 9: return game ? 101 : 0;
        case 10:
            if (!game || !tmp) return 0;
            return tool(assembly, popup, boolean, il2cpp_class_from_name(tmp, "TMPro", "TMP_Text"),
                        il2cpp_class_from_name(system, "System", "String"));
        case 11: return 401;
        case 21: return sub ? 3002 : 0;
        case -1:
            // Called only on a local request. The transformed shop already
            // prices all item slots in coins; only its refresh can request here.
            if (sub) return 3001;
            if (!game && home && visible_child(assembly, home, "refreshBtn", boolean)) return 501;
            return 0;
        default: return 0;
    }
}

int sand_offer(void) { return inspect_ui(OFFER,-1); }
int sand_ready(void) {
    int ready = inspect_ui(READINESS,-1);
    if (ready > 0) status = 17;
    return ready > 0 ? ready : 0;
}

// A delayed Android response must not mutate a board, shop, popup or a
// changed collection. Recheck all of these on the UnityMain transaction.
int sand_album_open(int expected){
    int value=inspect_ui(REVISIT,-1);
    return value>0&&(value&15)==9&&((value>>4)&4095)==expected;
}

// Rebuilding a PortMainUI after a level exit does not trigger a wallet read.
// A bounded UnityMain event may refresh that UI without changing readiness.
__attribute__((visibility("default")))
int Java_com_unity3d_player_LocalGame_refreshHome(void *env, void *klass) {
    (void)env; (void)klass;
    int result = inspect_ui(REVISIT,-1);
    return result > 0 ? result : 0;
}

__attribute__((visibility("default")))
int Java_com_unity3d_player_LocalGame_scrollAlbum(void *env, void *klass, int chapter) {
    (void)env; (void)klass;
    if (chapter<0 || chapter>=5) return 0;
    int value = inspect_ui(REVISIT,chapter);
    return value>0 && ((value>>2)&3)==2;
}

__attribute__((visibility("default")))
int Java_com_unity3d_player_LocalGame_pressRank(void *env, void *klass, int close) {
    (void)env; (void)klass;
    if (close!=0 && close!=1) return 0;
    return inspect_ui(close ? RANK_CLOSE : RANK_OPEN,-1)==RANK_PRESSED;
}

// Local calls on the same GL job preserve full-width score and combo
// counters. Gameplay data never enters the wallet or diagnostic messages.
__attribute__((visibility("default")))
long long Java_com_unity3d_player_LocalGame_boardSnapshot(void *env,void *klass,int acknowledged) {
    (void)env; (void)klass;
    int packed=inspect_ui(BOARD_HUD,acknowledged);
    return packed>0 ? ((long long)packed<<32)|board_hud.score : 0;
}

__attribute__((visibility("default")))
long long Java_com_unity3d_player_LocalGame_boardDetail(void *env,void *klass) {
    (void)env; (void)klass;
    return ((long long)board_hud.combo<<32)|board_hud.fine;
}

__attribute__((visibility("default")))
long long Java_com_unity3d_player_LocalGame_boardPopup(void *env,void *klass) {
    (void)env; (void)klass;
    return ((unsigned long long)(unsigned)board_hud.reward<<32) |
           ((board_hud.until+1)<<8) | (board_hud.clear<<7) | board_hud.panel;
}

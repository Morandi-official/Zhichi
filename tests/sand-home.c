// cc -std=c11 -Wall -Werror tests/sand-home.c -o /tmp/sand-home && /tmp/sand-home
#include <assert.h>
#include <stdio.h>
#include <string.h>
#ifdef NDEBUG
#error Compile this test with assertions enabled.
#endif

static void *method(void *, const char *, int, unsigned);
static void *il2cpp_runtime_invoke(void *, void *, void **, void **);
static void *il2cpp_object_get_class(void *);
static void *il2cpp_object_unbox(void *p) { return p; }
static void *il2cpp_string_new(const char *s) { return (void *)s; }
static void *il2cpp_class_from_name(void *, const char *, const char *);
static void *read_property(void *, const char *);
static void *visible_child(void *, void *, const char *, void *);
static int active(void *, const char *, void *);
#include "../tools/native-sand/home.h"

enum { ROOT, VIEW, HOME, BAR, GEAR, LIFE, COINS, ACTIONS, START, SOURCE, ANN,
       NAV, STRIP, BACK, LOCATOR, BOOK, HOUSE, STORE,
       PATH, HERO, TONZI, BLUE, CRAB, POINTS, SPINE, RANK, SIGN, MORE,
       CLUB_SRC, CLUB_ICON, CLUB_TEXT, DOT, RANK_SRC, RANK_ICON, RANK_TEXT,
       SIGN_SRC, SIGN_ICON, SIGN_TEXT, MORE_SRC, MORE_ICON, MORE_TEXT, COUNT };
typedef struct {
    const char *name;
    int parent, enabled, order;
    Point3 position, scale;
    float width, height;
} Node;
static Node nodes[COUNT], *fail;
static const char *failure;
static int writes;
static char vector, boolean;
#define EQ(a,b) (strcmp(a,b)==0)

static void reset(void) {
    // Paths under inactive prefab branches are still reachable via Transform.Find.
    const Node original[COUNT] = {
        {"mainUI",-1,1}, {"mainView",ROOT,1}, {"BeachHome",VIEW,1},
        {"BeachStatusBar",HOME,1}, {"BeachSettingsButton",BAR,1,0,{284,-3,1}},
        {"StaminaPill",BAR,1,0,{-212,0,2}}, {"CoinPill",BAR,1,0,{24,0,3}},
        {"HomeActions",HOME,1,0,{0,-337,0}}, {"BeachStartButton",ACTIONS,1}, {"centerAlignment/startBtn",VIEW,0},
        {"ann",SOURCE,1,0,{2,3,0},{1,1,1}},
        {"BeachNavigation",ROOT,1}, {"bottom",ROOT,0}, {"qieye",STRIP,1},
        {"locator",STRIP,1}, {"layout/collect/lians",STRIP,0},
        {"layout/main/zhuye",STRIP,1}, {"layout/shop/shandian",STRIP,1},
        {"levelItemRoot", VIEW, 1,0,{2,305,0}},
        {"levelItem", PATH,1,0,{0,-383,0}}, {"tonzi",HERO,1}, {"levelItem-004/tzi",PATH,1},
        {"crab",VIEW,0}, {"pointRoot",CRAB,1}, {"spine",CRAB,0},
        {"BeachRankButton", HOME,1,0,{-280,356,0}},
        {"BeachSignButton", HOME,1,0,{280,356,0}},
        {"BeachMoreGamesButton",HOME,1,0,{280,200,0}},
        {"centerAlignment/leftLayout/gameClubBtn",VIEW,0}, {"wwann",CLUB_SRC,1},
        {"label",CLUB_SRC,1}, {"redDot",CLUB_SRC,1},
        {"centerAlignment/leftLayout/rankBtn",VIEW,0}, {"wwann",RANK_SRC,1}, {"label",RANK_SRC,1},
        {"centerAlignment/rightLayout/wxSubscribeBtn",VIEW,0}, {"wwann",SIGN_SRC,1}, {"label",SIGN_SRC,1},
        {"centerAlignment/rightLayout/subGameEntryBtn",VIEW,0}, {"wwann",MORE_SRC,1}, {"label",MORE_SRC,1}
    };
    memcpy(nodes,original,sizeof nodes);
    writes=0;
    fail=NULL;
}

static void *il2cpp_class_from_name(void *core,const char *ns,const char *name) {
    assert(core && EQ(ns,"UnityEngine") && EQ(name,"Vector3"));
    return &vector;
}
static void *il2cpp_object_get_class(void *p) {
    for(int i=0;i<COUNT;i++) if(p==&nodes[i].position) return &vector;
    return p;
}
static void *method(void *cls,const char *name,int count,unsigned is_static) {
    assert(cls && !is_static);
    assert(count==(EQ(name,"SetParent")?2:!strstr(name,"Sibling")));
    return (void *)name;
}
static void *read_property(void *p,const char *key) {
    Node *n=p;
    if(!n) return NULL;
    if(EQ(key,"get_localPosition")) return &n->position;
    if(EQ(key,"get_parent")) return n->parent<0?NULL:&nodes[n->parent];
    assert(EQ(key,"get_transform") || EQ(key,"get_gameObject"));
    return n;
}
static int active(void *p,const char *key,void *type) {
    assert(type==&boolean);
    Node *n=p;
    if(EQ(key,"get_activeSelf")) return n && n->enabled;
    assert(EQ(key,"get_activeInHierarchy"));
    while(n && n->enabled && n->parent>=0) n=&nodes[n->parent];
    return n && n->enabled;
}
static void *visible_child(void *assembly,void *view,const char *key,void *type) {
    (void)assembly;
    for(int i=0;view && i<COUNT;i++)
        if(EQ(nodes[i].name,key) && active(&nodes[i],"get_activeInHierarchy",type)) return &nodes[i];
    return NULL;
}
static void *il2cpp_runtime_invoke(void *m,void *p,void **args,void **error) {
    Node *n=p;
    if(n==fail && EQ(m,failure)) { *error=n; return NULL; }
    if(EQ(m,"Find")) {
        for(int i=0;i<COUNT;i++)
            if(nodes[i].parent==n-nodes && EQ(nodes[i].name,args[0])) return &nodes[i];
        const char *slash=strchr(args[0],'/');
        if (slash) {
            size_t len=(size_t)(slash-(const char *)args[0]);
            for(int i=0;i<COUNT;i++)
                if(nodes[i].parent==n-nodes && strlen(nodes[i].name)==len && !strncmp(nodes[i].name,args[0],len))
                    return at_path(&nodes[i],slash+1);
        }
        return NULL;
    }
    writes++;
    if(EQ(m,"set_localPosition")) n->position=*(Point3 *)args[0];
    else if(EQ(m,"set_localScale")) n->scale=*(Point3 *)args[0];
    else if(EQ(m,"set_sizeDelta")) {n->width=((float *)args[0])[0];n->height=((float *)args[0])[1];}
    else if(EQ(m,"SetActive")) n->enabled=*(unsigned char *)args[0];
    else if(EQ(m,"SetParent")) {
        assert(!*(unsigned char *)args[1]);
        n->parent=(Node *)args[0]-nodes;
    } else if(EQ(m,"SetAsFirstSibling")) n->order=-1;
    else if(EQ(m,"SetAsLastSibling")) n->order=1;
    else assert(0);
    return NULL;
}

static void style(void) { home_style(nodes,nodes,&boolean,&vector); }

int main(void) {
    reset();
    home_style(nodes,NULL,&boolean,&vector);
    home_style(nodes,nodes,&boolean,NULL);
    nodes[START].name="startBtn"; // An unmarked prefab alone is not a Beach menu.
    style();
    assert(!writes);
    reset();
    nodes[START].enabled=0;
    style();
    assert(!writes);
    nodes[START].enabled=1;
    style();
    assert(nodes[GEAR].position.x==-313 && nodes[GEAR].position.y==-3);
    assert(nodes[LIFE].position.x==-118 && nodes[COINS].position.x==118 && nodes[COINS].position.z==3);
    assert(nodes[STRIP].enabled && nodes[STRIP].order==1 && nodes[BOOK].enabled && nodes[NAV].enabled);
    assert(nodes[ANN].parent==START && nodes[ANN].order==-1 && !nodes[SOURCE].enabled);
    assert(nodes[ANN].position.x==0 && nodes[ANN].scale.x==1 && nodes[ANN].scale.y==1);
    assert(nodes[ACTIONS].position.y==-273 && nodes[START].width==354 && nodes[START].height==152);
    float anchor=nodes[PATH].position.y+nodes[PATH].scale.y*nodes[HERO].position.y;
    assert(anchor < -77.999f && anchor > -78.001f && nodes[PATH].scale.x==.84f);
    assert(nodes[CRAB].enabled && !nodes[SPINE].enabled);
    assert(home_icons(nodes,nodes,&boolean)==(1|4|8|16));
    assert(nodes[CLUB_ICON].parent==HOME && nodes[DOT].parent==HOME && nodes[CLUB_TEXT].parent==HOME);
    assert(nodes[RANK_ICON].parent==RANK && nodes[SIGN_ICON].parent==SIGN && nodes[MORE_ICON].parent==MORE);
    assert(!nodes[CLUB_SRC].enabled && !nodes[RANK_SRC].enabled && !nodes[SIGN_SRC].enabled && !nodes[MORE_SRC].enabled);
    assert(nodes[RANK].position.y==-267 && nodes[SIGN].position.y==-104 && nodes[MORE].position.x==290);
    writes=0;
    style();
    assert(!writes);

    reset();
    fail=&nodes[RANK_TEXT];failure="SetParent";
    style();
    assert(!(home_icons(nodes,nodes,&boolean)&4) && nodes[RANK_ICON].parent==RANK_SRC);
    fail=NULL;
    style();
    assert(home_icons(nodes,nodes,&boolean)==29);
    reset();
    nodes[GEAR].position.x=-313; // Older layout already has its gear on the left.
    nodes[STORE].name="unknown";
    nodes[SOURCE].enabled=1;
    home_status(nodes,nodes,&boolean,&vector);
    original_strip(nodes,&boolean);
    start_face(nodes,nodes,&boolean,&vector);
    assert(!writes);
    reset();
    nodes[NAV].name="unknown";
    original_strip(nodes,&boolean);
    nodes[HOME].name="unknown";
    start_face(nodes,nodes,&boolean,&vector);
    assert(!writes);
    for(int i=GEAR;i<=COINS;i++) {
        reset();
        fail=&nodes[i]; failure="set_localPosition";
        home_status(nodes,nodes,&boolean,&vector);
        assert(nodes[GEAR].position.x==284 && nodes[LIFE].position.x==-212 && nodes[COINS].position.x==24);
    }
    reset();
    fail=&nodes[BOOK]; failure="SetActive";
    original_strip(nodes,&boolean);
    assert(!nodes[STRIP].enabled && !nodes[BOOK].enabled && nodes[NAV].enabled);
    fail=&nodes[STRIP];
    original_strip(nodes,&boolean);
    assert(!nodes[STRIP].enabled && nodes[NAV].enabled);
    const char *operations[]={"SetActive","SetParent","SetAsFirstSibling","set_localPosition","set_localScale",NULL};
    for(int i=0;operations[i];i++) {
        fail=&nodes[ANN]; failure=operations[i];
        start_face(nodes,nodes,&boolean,&vector);
        assert(nodes[ANN].parent==SOURCE && nodes[ANN].position.x==2 && nodes[ANN].position.y==3);
        assert(nodes[ANN].scale.x==1 && nodes[ANN].scale.y==1);
    }
    fail=NULL;
    style();
    assert(nodes[STRIP].enabled && nodes[ANN].parent==START);
    puts("Sand home: layout, art, repeated visits and recovery verified with mock Unity nodes.");
}

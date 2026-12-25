// Presentation only. Invoked on UnityMain after PortLoading drops its input
// shield. Never retain a managed reference or a screen-space tap coordinate.
// A different player, missing asset or unknown hierarchy keeps its own UI.
typedef struct {float x,y,z;} Point3;

static int home_call(void *obj, const char *name, int count, void **args) {
    if (!obj) return 0;
    void *m = method(il2cpp_object_get_class(obj), name, count, 0), *error = 0;
    if (!m) return 0;
    il2cpp_runtime_invoke(m, obj, args, &error);
    return !error;
}

static void *at_path(void *parent, const char *path) {
    if (!parent) return 0;
    void *m = method(il2cpp_object_get_class(parent), "Find", 1, 0), *error = 0;
    if (!m) return 0;
    void *args[] = {il2cpp_string_new(path)};
    if (!args[0]) return 0;
    void *child = il2cpp_runtime_invoke(m, parent, args, &error);
    return error ? 0 : child;
}

static int local_point(void *node, void *vector, Point3 *out) {
    void *v = read_property(node, "get_localPosition");
    if (!v || il2cpp_object_get_class(v) != vector) return 0;
    Point3 *p = il2cpp_object_unbox(v);
    if (!p) return 0;
    *out = *p;
    return 1;
}

static int move_to(void *node, Point3 p) {
    return home_call(node, "set_localPosition", 1, (void *[]){&p});
}

// Move complete controls, including their raycast targets and live counters.
// Use the original design canvas (750 units). The parent owns safe-area Y.
static int portrait_slots(Point3 gear, Point3 stamina, Point3 coins) {
    return gear.x >= 280 && gear.x <= 345 &&
           stamina.x >= -296 && stamina.x <= -186 &&
           coins.x >= -25 && coins.x <= 65 &&
           coins.x - stamina.x >= 209 &&
           gear.y - stamina.y >= -15 && gear.y - stamina.y <= 15 &&
           gear.y - coins.y >= -15 && gear.y - coins.y <= 15;
}

static void home_status(void *assembly, void *view, void *boolean, void *vector) {
    void *bar = visible_child(assembly, view, "BeachStatusBar", boolean);
    void *gear = at_path(bar, "BeachSettingsButton");
    void *stamina = at_path(bar, "StaminaPill");
    void *coins = at_path(bar, "CoinPill");
    Point3 a,b,c;
    if (!local_point(gear,vector,&a) || !local_point(stamina,vector,&b) ||
        !local_point(coins,vector,&c) || !portrait_slots(a,b,c)) return;
    Point3 next = b;
    next.x += 94;
    if (!move_to(stamina,next)) return;
    next = c;
    next.x += 94;
    if (move_to(coins,next)) {
        next = a;
        next.x = -313;
        if (move_to(gear,next)) return;
        move_to(coins,c);
    }
    move_to(stamina,b);
}

static int reveal_node(void *node) {
    unsigned char yes = 1;
    return home_call(read_property(node,"get_gameObject"), "SetActive", 1, (void *[]){&yes});
}

// PortMainUI.Init has already connected the three original tab Buttons to
// ShowView and AnimateTag. Bring that exact strip forward, never rebind the
// clicks. Leave the generated navigation below it as a fallback.
static void original_strip(void *view, void *boolean) {
    void *root = read_property(view,"get_transform");
    void *bar = at_path(root,"bottom");
    void *object = read_property(bar,"get_gameObject");
    if (!object || active(object,"get_activeSelf",boolean) ||
        !at_path(root,"BeachNavigation") || !at_path(bar,"qieye") ||
        !at_path(bar,"locator") || !at_path(bar,"layout/main/zhuye") ||
        !at_path(bar,"layout/shop/shandian")) return;
    void *book = at_path(bar,"layout/collect/lians");
    // Prepare the hidden book first. A failed setup must leave the
    // existing interactive navigation on top and allow a later retry.
    if (book && reveal_node(book) && home_call(bar,"SetAsLastSibling",0,0))
        reveal_node(bar);
}

// The first number and the pail retain their original transform in screen
// space. Compress the *path*, not the animated hero. This leaves room for
// the fifth number below the status strip on the shorter 750 x 1334 stage.
static void beach_path(void *root, void *vector, void *boolean) {
    void *path=at_path(root,"levelItemRoot");
    void *hero=at_path(path,"levelItem");
    Point3 base, p;
    if (local_point(path,vector,&base) && base.y>=302 && base.y<=308 &&
        local_point(hero,vector,&p) && p.y>=-386 && p.y<=-380 &&
        at_path(hero,"tonzi") && at_path(path,"levelItem-004/tzi")) {
        Point3 down={.84f,.84f,1}, up={1.f/.84f,1.f/.84f,1}, one={1,1,1};
        Point3 shift={base.x,base.y+p.y*.16f,base.z};
        if (home_call(path,"set_localScale",1,(void *[]){&down}) &&
            (!home_call(hero,"set_localScale",1,(void *[]){&up}) || !move_to(path,shift))) {
            home_call(path,"set_localScale",1,(void *[]){&one});
            home_call(hero,"set_localScale",1,(void *[]){&one});
        }
    }
    // Keep PortHomeView.RunCrabCycle in control of the Spine child and its
    // random waypoints. Build() hides this entire branch before the cycle.
    void *crab=at_path(root,"crab");
    if (crab && at_path(crab,"pointRoot") && at_path(crab,"spine") &&
        !active(read_property(crab,"get_gameObject"),"get_activeSelf",boolean))
        reveal_node(crab);
}

// Transfer graphics only. The platform-specific Buttons, scripts, and old
// click listeners remain on the disabled centerAlignment branch. Their
// non-raycasting "wwann" SkeletonGraphics have four different original
// skins. Preserve each one and the localized label above its plaque.
static int mount_art(void *source, void *owner, void *node, Point3 offset, float k) {
    if (!node) return 0;
    unsigned char keep=0;
    Point3 scale={k,k,1};
    if (!home_call(node,"SetParent",2,(void *[]){owner,&keep})) return 0;
    if (move_to(node,offset) && home_call(node,"set_localScale",1,(void *[]){&scale}) &&
        reveal_node(node)) return 1;
    home_call(node,"SetParent",2,(void *[]){source,&keep});
    return 0;
}
static void beach_entry(void *root, void *home, void *vector, void *boolean,
                        const char *sourcePath, const char *liveName, float x, float y) {
    void *owner=liveName ? at_path(home,liveName) : home;
    if (!owner || at_path(owner,"wwann")) return;
    // The host forwards the full visible hit region to the centre of the
    // same native Button. Its generated graphic fits behind the opaque icon.
    float k=1, dx=x, dy=y;
    if (liveName) {
        Point3 p,small={.26f,.26f,1};
        if (!local_point(owner,vector,&p)) return;
        if (p.x!=x || p.y!=y) {
            if (!move_to(owner,(Point3){x,y,p.z})) return;
            if (!home_call(owner,"set_localScale",1,(void *[]){&small})) {
                move_to(owner,p);
                return;
            }
        }
        k=1.f/.26f;
        dx=dy=0;
    }
    void *origin=at_path(root,sourcePath);
    if (!origin || active(read_property(origin,"get_gameObject"),"get_activeInHierarchy",boolean))
        return;
    void *art=at_path(origin,"wwann"), *label=at_path(origin,"label");
    if (!art || !label) return;
    if (!mount_art(origin,owner,art,(Point3){dx,dy-5*k,0},k)) return;
    if (!mount_art(origin,owner,label,(Point3){dx,dy-48*k,0},k)) {
        unsigned char keep=0;
        home_call(art,"SetParent",2,(void *[]){origin,&keep});
        return;
    }
    void *dot=at_path(origin,"redDot");
    if (dot) mount_art(origin,owner,dot,(Point3){dx+52*k,dy+39*k,0},k);
}
static int home_icons(void *assembly, void *view, void *boolean) {
    void *home=visible_child(assembly,view,"BeachHome",boolean);
    if (!home) return 0;
    int mask=0;
    static const char *dest[]={"wwann","BeachRankButton/wwann","BeachSignButton/wwann","BeachMoreGamesButton/wwann"};
    static const int bits[]={1,4,8,16};
    for (int j=0;j<4;++j) {
        void *node=at_path(home,dest[j]);
        if (node && active(read_property(node,"get_gameObject"),"get_activeInHierarchy",boolean))
            mask|=bits[j];
    }
    return mask;
}

// The supplied start animation is a Spine graphic, not a replacement
// button. Reuse just that graphic under the working start action. Its label,
// touch target, listener, stamina indicator and transition stay live.
static void start_face(void *assembly, void *view, void *boolean, void *vector) {
    void *button = visible_child(assembly,view,"BeachStartButton",boolean);
    if (!button || at_path(button,"ann")) return;
    void *home = visible_child(assembly,view,"BeachHome",boolean);
    void *root = read_property(home,"get_parent");
    void *source = at_path(root,"centerAlignment/startBtn");
    void *face = at_path(source,"ann");
    if (!face || active(read_property(source,"get_gameObject"),"get_activeInHierarchy",boolean))
        return;
    Point3 p;
    if (!local_point(face,vector,&p) || !reveal_node(face)) return;
    unsigned char keep_world = 0;
    if (!home_call(face,"SetParent",2,(void *[]){button,&keep_world})) return;
    Point3 scale = {1,1,1};
    if (home_call(face,"SetAsFirstSibling",0,0) && move_to(face,(Point3){0,0,0}) &&
        home_call(face,"set_localScale",1,(void *[]){&scale})) {
        // Keep the original Spine proportions. The old generated face was
        // 448 x 131, wider than its native 382 x 192 illustration.
        float size[2]={354,152};
        home_call(button,"set_sizeDelta",1,(void *[]){size});
        void *actions=read_property(button,"get_parent");
        Point3 pos;
        if (local_point(actions,vector,&pos) && pos.y<-300 && pos.y>-390)
            move_to(actions,(Point3){pos.x,-273,pos.z});
        return;
    }
    home_call(face,"SetParent",2,(void *[]){source,&keep_world});
    move_to(face,p);
}

static void home_style(void *assembly, void *view, void *boolean, void *core) {
    if (!core) return;
    void *vector = il2cpp_class_from_name(core,"UnityEngine","Vector3");
    if (!vector || !visible_child(assembly,view,"BeachStartButton",boolean)) return;
    home_status(assembly,view,boolean,vector);
    original_strip(view,boolean);
    void *home=visible_child(assembly,view,"BeachHome",boolean);
    void *root=read_property(home,"get_parent");
    if (home && root) {
        if (!at_path(home,"HomeActions/BeachStartButton/ann")) beach_path(root,vector,boolean);
        beach_entry(root,home,vector,boolean,"centerAlignment/leftLayout/gameClubBtn",0,-290,60);
        beach_entry(root,home,vector,boolean,"centerAlignment/leftLayout/rankBtn","BeachRankButton",-290,-267);
        beach_entry(root,home,vector,boolean,"centerAlignment/rightLayout/wxSubscribeBtn","BeachSignButton",290,-104);
        beach_entry(root,home,vector,boolean,"centerAlignment/rightLayout/subGameEntryBtn","BeachMoreGamesButton",290,-267);
    }
    start_face(assembly,view,boolean,vector);
}

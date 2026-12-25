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
static float beach_fit(void *root, void *core) {
    void *box=read_property(root,"get_rect");
    if (!box || il2cpp_object_get_class(box)!=il2cpp_class_from_name(core,"UnityEngine","Rect"))
        return .84f;
    float *rect=il2cpp_object_unbox(box);
    if (!rect || !(rect[2]>0 && rect[3]>0)) return .84f;
    // Reserve the safe-area status strip. Do not squeeze the prefab on a
    // tall handset. On the short/tablet stage keep the fifth bucket clear.
    float h=750.f*rect[3]/rect[2];
    if (h>=1510.f) return 1.f;
    return h>1334.f ? .84f + (h-1334.f)*(.16f/176.f) : .84f;
}

static void beach_path(void *root, void *vector, void *core) {
    void *path=at_path(root,"levelItemRoot");
    void *hero=at_path(path,"levelItem");
    Point3 base, p;
    if (local_point(path,vector,&base) && base.y>=302 && base.y<=308 &&
        local_point(hero,vector,&p) && p.y>=-386 && p.y<=-380 &&
        at_path(hero,"tonzi") && at_path(path,"levelItem-004/tzi")) {
        float fit=beach_fit(root,core);
        if (fit>=1) return;
        Point3 down={fit,fit,1}, up={1.f/fit,1.f/fit,1}, one={1,1,1};
        Point3 shift={base.x,base.y+p.y*(1-fit),base.z};
        if (home_call(path,"set_localScale",1,(void *[]){&down}) &&
            (!home_call(hero,"set_localScale",1,(void *[]){&up}) || !move_to(path,shift))) {
            home_call(path,"set_localScale",1,(void *[]){&one});
            home_call(hero,"set_localScale",1,(void *[]){&one});
        }
    }
}

// The Android BeachHomeUI skips the prefab's animation initializer. The
// 1.0.2 PortHomeView already owns its DOTween sequence and destroys it with
// the page. Start that exact no-argument animation, never a second instance.
// This lookup intentionally does not widen the public UI helper in offer.c.
static void beach_crab(void *assembly, void *root, void *boolean, void *vector) {
    void *crab=at_path(root,"crab"), *face=at_path(crab,"spine");
    if (!face || !at_path(crab,"pointRoot")) return;
    int hidden=!active(read_property(crab,"get_gameObject"),"get_activeSelf",boolean);
    if (hidden && !reveal_node(crab)) return;
    void *klass=il2cpp_class_from_name(assembly,"SandArtMatch.Port.UI","PortHomeView");
    void *page=component_of(root,klass);
    if (page && il2cpp_object_get_class(page)==klass &&
        active(page,"get_isActiveAndEnabled",boolean)) {
        void *tween=il2cpp_class_get_field_from_name(klass,"crabTween");
        void *run=il2cpp_class_get_method_from_name(klass,"RunCrabCycle",0);
        unsigned impl=0;
        // Both members are private and non-static in this particular prefab.
        if (tween && run && (il2cpp_field_get_flags(tween)&23)==1 &&
            (il2cpp_method_get_flags(run,&impl)&23)==1) {
            if (il2cpp_field_get_value_object(tween,page)) return;
            void *error=0;
            il2cpp_runtime_invoke(run,page,0,&error);
            if (!error) return;
        }
    }
    // An unknown component can still show the original Spine idle at its
    // authored distant waypoint. Never modify a moving or hidden sprite.
    Point3 p,small={.50f,.50f,1};
    if (hidden && local_point(face,vector,&p) && p.x==233 && p.y==267)
        home_call(face,"set_localScale",1,(void *[]){&small});
}

// The original bar owns its live gold, heart and countdown labels. Keep the
// safe-area anchor and working gear on BeachStatusBar. If any original
// binding is missing leave the running Android counters in place.
static void beach_counters(void *assembly,void *root,void *home,void *boolean,void *vector) {
    void *bar=at_path(home,"BeachStatusBar"), *top=at_path(root,"top");
    void *info=at_path(top,"infoBar");
    if (!bar || !info || active(read_property(info,"get_gameObject"),"get_activeInHierarchy",boolean) ||
        !at_path(info,"layout/tli/staminaLabel") || !at_path(info,"layout/tli/staminaTimeLabel") ||
        !at_path(info,"layout/jbi/goldLabel")) return;
    Point3 gear;
    if (!local_point(at_path(bar,"BeachSettingsButton"),vector,&gear) || gear.x!=-313) return;
    void *stamina=read_property(at_path(bar,"StaminaPill"),"get_gameObject");
    void *coins=read_property(at_path(bar,"CoinPill"),"get_gameObject");
    if (!active(stamina,"get_activeSelf",boolean) || !active(coins,"get_activeSelf",boolean)) return;
    void *updater=component_of(info,il2cpp_class_from_name(assembly,"SandArtMatch.Port.UI","PortInfoBar"));
    if (!active(updater,"get_enabled",boolean)) return;
    unsigned char no=0,yes=1;
    if (!home_call(info,"SetParent",2,(void *[]){bar,&no})) return;
    if (move_to(info,(Point3){0,7,0}) && reveal_node(info) &&
        active(updater,"get_isActiveAndEnabled",boolean) &&
        home_call(stamina,"SetActive",1,(void *[]){&no}) &&
        home_call(coins,"SetActive",1,(void *[]){&no})) return;
    home_call(stamina,"SetActive",1,(void *[]){&yes});
    home_call(coins,"SetActive",1,(void *[]){&yes});
    home_call(info,"SetParent",2,(void *[]){top,&no});
    move_to(info,(Point3){0,0,0});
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
    // SandArtImage restores localScale on enable. Keep badges on the full-
    // size canvas. The spare subscription action has the same 35x35 badge.
    if (!dot && x>0 && y<-200) {
        void *spare=at_path(root,"centerAlignment/rightLayout/feedSubscribeBtn");
        if (spare && !active(read_property(spare,"get_gameObject"),"get_activeInHierarchy",boolean)) {
            dot=at_path(spare,"redDot");
            origin=spare;
        }
    }
    if (dot) mount_art(origin,home,dot,(Point3){x+52,y+39,0},1);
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
        // Keep the original outlined Chinese caption from the Spine button.
        // Do not transfer displayRoot or any old button callbacks.
        void *caption=at_path(button,"Caption");
        void *bone=at_path(source,"bone"), *text=at_path(bone,"levelLabel");
        if (caption && text && mount_art(bone,button,text,(Point3){0,9,0},1)) {
            unsigned char no=0;
            if (!home_call(read_property(caption,"get_gameObject"),"SetActive",1,(void *[]){&no}))
                home_call(text,"SetParent",2,(void *[]){bone,&keep_world});
        }
        void *actions=read_property(button,"get_parent");
        Point3 pos;
        if (local_point(actions,vector,&pos) && pos.y<-300 && pos.y>-610)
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
        if (!at_path(home,"HomeActions/BeachStartButton/ann")) beach_path(root,vector,core);
        beach_crab(assembly,root,boolean,vector);
        beach_counters(assembly,root,home,boolean,vector);
        beach_entry(root,home,vector,boolean,"centerAlignment/leftLayout/gameClubBtn",0,-290,60);
        beach_entry(root,home,vector,boolean,"centerAlignment/leftLayout/rankBtn","BeachRankButton",-290,-267);
        beach_entry(root,home,vector,boolean,"centerAlignment/rightLayout/wxSubscribeBtn","BeachSignButton",290,-104);
        beach_entry(root,home,vector,boolean,"centerAlignment/rightLayout/subGameEntryBtn","BeachMoreGamesButton",290,-267);
    }
    start_face(assembly,view,boolean,vector);
}

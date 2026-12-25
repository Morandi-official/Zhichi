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
    Point3 scale = {1.19f,.735f,1};
    if (home_call(face,"SetAsFirstSibling",0,0) && move_to(face,(Point3){0,0,0}) &&
        home_call(face,"set_localScale",1,(void *[]){&scale})) return;
    home_call(face,"SetParent",2,(void *[]){source,&keep_world});
    move_to(face,p);
}

static void home_style(void *assembly, void *view, void *boolean, void *core) {
    if (!core) return;
    void *vector = il2cpp_class_from_name(core,"UnityEngine","Vector3");
    if (!vector || !visible_child(assembly,view,"BeachStartButton",boolean)) return;
    home_status(assembly,view,boolean,vector);
    original_strip(view,boolean);
    start_face(assembly,view,boolean,vector);
}

// Called only on UnityMain after a genuine ready scene has been observed.
// No managed object is retained. No setter here touches progression, currency,
// the selected level or the grid's item bindings.
static int menu_progress(void *assembly, void *integer) {
    void *flow = il2cpp_class_from_name(assembly,UI,"PortUIFlow");
    void *get = method(flow,"get_User",0,1), *error = 0;
    if (!get) return -1;
    void *user = il2cpp_runtime_invoke(get,0,0,&error);
    if (error || !user || il2cpp_object_get_class(user) !=
        il2cpp_class_from_name(assembly,"Game.Datas","UserData")) return -1;
    int passed = number(read_property(user,"get_PassLevelNum"),integer);
    return passed > 2500 ? 2500 : passed;
}

static float rect_height(void *node, void *type) {
    void *box = read_property(node,"get_rect");
    if (!box || !type || il2cpp_object_get_class(box) != type) return 0;
    const float *rect = il2cpp_object_unbox(box);
    return rect ? rect[3] : 0;
}

// The 1.0.2 PortCollectGrid pools three 229x302 cards per row, with a
// 312-unit pitch and 20 units of vertical padding. Use the live viewport
// to align the row containing the first work, including on a resized screen.
static int position_album(void *page, void *core, void *ui, void *boolean, int chapter) {
    if (!ui || !core || chapter<0 || chapter>=5) return 0;
    void *node = at_path(page,"scrollView");
    void *scroll = component_of(node,il2cpp_class_from_name(ui,"UnityEngine.UI","ScrollRect"));
    if (!active(scroll,"get_isActiveAndEnabled",boolean)) return 0;
    void *rect = il2cpp_class_from_name(core,"UnityEngine","Rect");
    float height = rect_height(read_property(scroll,"get_content"),rect);
    void *viewport = read_property(scroll,"get_viewport");
    float visible = rect_height(viewport ? viewport : node,rect);
    // Never scroll an unbound prefab with its 30-unit placeholder content.
    if (!(height >= 834*312 && height <= 834*312+40 && visible > 0 && visible < height)) return 0;
    float normalized = 1.f - ((chapter*500/3)*312.f)/(height-visible);
    if (!(normalized >= 0 && normalized <= 1)) return 0;
    return home_call(scroll,"StopMovement",0,0) &&
           home_call(scroll,"set_verticalNormalizedPosition",1,(void *[]){&normalized});
}

// Low two bits retain refreshHome's retry status. The next two describe
// the active tab, bits 4..15 hold the collection count and 16..20 the
// visibility mask of the original five side controls on the home page.
static int inspect_menu(void *view, void *assembly, void *system, void *core,
                        void *ui, void *boolean, void *group, int chapter) {
    void *root = at_path(read_property(view,"get_transform"),"viewRoot");
    if (!root) return 2;
    void *integer = il2cpp_class_from_name(system,"System","Int32");
    int count = number(read_property(root,"get_childCount"),integer);
    void *child = method(il2cpp_object_get_class(root),"GetChild",1,0);
    if (!child || count<1 || count>6) return 2;
    void *page = 0;
    for (int i=0; i<count; i++) {
        void *error = 0;
        void *p = il2cpp_runtime_invoke(child,root,(void *[]){&i},&error);
        if (error || !p) return 2;
        if (!active(read_property(p,"get_gameObject"),"get_activeInHierarchy",boolean)) continue;
        // PortHomeView.Hide only makes a CanvasGroup transparent.
        // isActiveInHierarchy alone matches every previously opened tab.
        void *canvas = component_of(p,group);
        if (canvas && (!active(canvas,"get_interactable",boolean) ||
                       !active(canvas,"get_blocksRaycasts",boolean))) continue;
        if (!canvas && count>1) continue;
        if (page) return 2;
        page = p;
    }
    if (!page) return 2;
    int tab = 0;
    if (at_path(page,"BeachLibraryHeader") && at_path(page,"scrollView")) {
        if (at_path(page,"top/tian")) tab=2;
        else if (at_path(page,"top/shop_sj")) tab=3;
    } else if (visible_child(assembly,view,"BeachStartButton",boolean)) tab=1;
    if (!tab) return 2;
    int passed = menu_progress(assembly,integer);
    if (passed<0) return 2;
    if (chapter>=0 && (tab!=2 || chapter>=5 || chapter*500 > passed ||
                       !position_album(page,core,ui,boolean,chapter))) return 2;
    int mask = tab==1 ? home_icons(assembly,view,boolean) & 31 : 0;
    return (mask<<16) | (passed<<4) | (tab<<2) | 1;
}

// Resolve the original live buttons on each gesture. A close destroys
// RankPanel (autoCache=false); holding its previous listener across an open
// would target a dead panel. Don't invoke an inactive/disabled control or
// infer a purchase action from screen coordinates.
static int rank_button(void *node, void *ui, void *boolean) {
    if (!ui || !node ||
        !active(read_property(node,"get_gameObject"),"get_activeInHierarchy",boolean)) return 0;
    void *button=component_of(node,il2cpp_class_from_name(ui,"UnityEngine.UI","Button"));
    if (!active(button,"get_isActiveAndEnabled",boolean) ||
        !active(button,"IsInteractable",boolean)) return 0;
    return home_call(read_property(button,"get_onClick"),"Invoke",0,0);
}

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

// BeachPopupSkin.Settings binds each row to a live Thumb. Its two settled
// anchored positions are +/-26. Fail closed during construction, while
// another popup is open or if the layout differs. No preference access.
static int inspect_settings(void *assembly, void *core, void *boolean, void *panel,
                            void *instance, void *get) {
    if (il2cpp_object_get_class(panel)!=il2cpp_class_from_name(assembly,UI,"PortPopupUI") ||
        !active(panel,"get_isActiveAndEnabled",boolean)) return 2;
    void *card=visible_child(assembly,panel,"BeachSettingsCard",boolean);
    if (!card || !visible_child(assembly,card,"BeachContinueButton",boolean) ||
        !visible_child(assembly,card,"BeachSettingsClose",boolean)) return 2;
    int board=visible_child(assembly,card,"BeachExitButton",boolean)!=0;
    for (int id=3; id<=24; id++) {
        if (id==4 || id==17) continue;
        void *error=0;
        if (il2cpp_runtime_invoke(get,instance,(void *[]){&id},&error) || error) return 2;
    }
    void *vector=il2cpp_class_from_name(core,"UnityEngine","Vector2");
    if (!vector) return 2;
    static const char *const rows[]={"SettingRow0","SettingRow1","SettingRow2"};
    int mask=board ? 24 : 16;
    for (int i=0; i<3; i++) {
        void *row=visible_child(assembly,card,rows[i],boolean);
        void *thumb=visible_child(assembly,row,"Thumb",boolean);
        void *box=read_property(thumb,"get_anchoredPosition");
        if (!box || il2cpp_object_get_class(box)!=vector) return 2;
        const float *xy=il2cpp_object_unbox(box);
        if (!xy || !(xy[1]>-.5f && xy[1]<.5f)) return 2;
        if (xy[0]>25.5f && xy[0]<26.5f) mask|=1<<i;
        else if (!(xy[0]<-25.5f && xy[0]>-26.5f)) return 2;
    }
    return (mask<<16)|2;
}

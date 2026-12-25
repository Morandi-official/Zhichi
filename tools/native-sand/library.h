// Restore the collection/shop page frames from the supplied 1.0.2 prefabs.
// Only operate under mainUI/viewRoot. The interactive scroll rect, product
// tiles, callbacks, update code and currency logic all stay with PortHomeView.
static int conceal_node(void *node) {
    unsigned char off = 0;
    return home_call(read_property(node,"get_gameObject"), "SetActive", 1, (void *[]){&off});
}

// Reuse the refresh Button and its listener. No new purchase path, no
// duplicated click, and no resurrection of the original video glyph.
static void shop_action(void *root, void *assembly, void *ui, void *text, void *boolean) {
    void *node = at_path(root,"refreshBtn");
    void *face = at_path(node,"BeachButtonFace");
    void *label = component_of(at_path(node,"layout/label"),text);
    if (!face || !label || !ui) return;
    void *button = component_of(node,il2cpp_class_from_name(ui,"UnityEngine.UI","Button"));
    void *image = component_of(node,il2cpp_class_from_name(assembly,"SandArtMatch.Port","SandArtImage"));
    void *old = read_property(button,"get_targetGraphic");
    if (!image || !old || read_property(old,"get_transform") != face ||
        active(image,"get_enabled",boolean)) return;
    unsigned char on = 1, off = 0;
    if (!home_call(image,"set_enabled",1,(void *[]){&on})) return;
    if (!home_call(button,"set_targetGraphic",1,(void *[]){image}) || !conceal_node(face)) {
        home_call(button,"set_targetGraphic",1,(void *[]){old});
        home_call(image,"set_enabled",1,(void *[]){&off});
        return;
    }
    float rect[] = {384,146}, white[] = {1,1,1,1}, font = 45;
    home_call(node,"set_sizeDelta",1,(void *[]){rect});
    move_to(node,(Point3){0,-373,0});
    conceal_node(at_path(node,"layout/ad"));
    home_call(label,"set_color",1,(void *[]){white});
    home_call(label,"set_fontSize",1,(void *[]){&font});
}

static void library_frame(void *root, void *text, void *vector, void *boolean,
                          void *assembly, void *ui) {
    void *frame = at_path(root,"BeachLibraryHeader");
    if (!frame) return;
    void *top = at_path(root,"top"), *bg = at_path(root,"bg");
    if (!top || !bg || !at_path(top,"kuan") || !at_path(top,"titleLabel") ||
        !at_path(frame,"PageTitle") || !at_path(frame,"HeaderCard") ||
        !at_path(root,"scrollView") || active(read_property(top,"get_gameObject"),
                                              "get_activeSelf",boolean)) return;
    int shop = at_path(top,"shop_sj") != 0;
    if (!shop && !at_path(top,"tian")) return;
    void *label = at_path(frame,shop ? "timeLabel" : "progressLabel");
    void *tmp = component_of(label,text);
    Point3 old;
    if (!tmp || !local_point(label,vector,&old)) return;
    // BeachHomeUI previously moved the live counter to its generated header.
    // Restore its parent and the design-space offset, not its placeholder text.
    unsigned char keep = 0;
    if (!home_call(label,"SetParent",2,(void *[]){top,&keep})) return;
    int backdrop = 0;
    if (!move_to(label,(Point3){shop ? 102 : 0,-134,0}) ||
        !(backdrop = reveal_node(bg)) || !reveal_node(top) ||
        !home_call(frame,"SetAsFirstSibling",0,0)) {
        home_call(label,"SetParent",2,(void *[]){frame,&keep});
        move_to(label,old);
        if (backdrop) { conceal_node(top); conceal_node(bg); }
        return;
    }
    // The generated header remains alive behind the original solid
    // backdrop. Its PageTitle is also used to verify page readiness.
    float size[] = {shop ? 140.f : 280.f, 53.f};
    float font = shop ? 31.f : 27.f;
    float ink[] = {1,shop ? .906f : .988f,shop ? .106f : .898f,1};
    home_call(label,"set_sizeDelta",1,(void *[]){size});
    home_call(tmp,"set_fontSize",1,(void *[]){&font});
    home_call(tmp,"set_color",1,(void *[]){ink});
    if (shop) shop_action(root,assembly,ui,text,boolean);
}

static void library_style(void *view, void *boolean, void *core, void *system, void *tmp,
                          void *assembly, void *ui) {
    if (!core || !system || !tmp) return;
    void *root = at_path(read_property(view,"get_transform"),"viewRoot");
    if (!root) return;
    void *integer = il2cpp_class_from_name(system,"System","Int32");
    int count = number(read_property(root,"get_childCount"),integer);
    if (count < 1 || count > 6) return;
    void *child = method(il2cpp_object_get_class(root),"GetChild",1,0);
    void *vector = il2cpp_class_from_name(core,"UnityEngine","Vector3");
    void *text = il2cpp_class_from_name(tmp,"TMPro","TMP_Text");
    if (!child || !vector || !text) return;
    // Cached tabs can coexist. Do not use the first matching title in the
    // whole canvas, which could belong to the page the player just left.
    for (int i = 0; i < count; ++i) {
        void *error = 0;
        void *page = il2cpp_runtime_invoke(child,root,(void *[]){&i},&error);
        if (!error && page) library_frame(page,text,vector,boolean,assembly,ui);
    }
}

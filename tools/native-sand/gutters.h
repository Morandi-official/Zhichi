// MainUI/viewRoot and each of its three authored pages keep a fixed 750-unit
// content column. On wide tablets expand only decorative backgrounds and the
// bottom strip. Never scale the parent, the moving crab, the camera or grid.
// Accept a previous landscape scale when switching back to portrait.
#define MENU_MAX_WIDTH (1334.f*2.f)
static float menu_width(void *node,void *rect) {
    void *box=read_property(node,"get_rect");
    if (!box || il2cpp_object_get_class(box)!=rect) return 0;
    const float *r=il2cpp_object_unbox(box);
    return r ? r[2] : 0;
}

static int menu_dimension(void *screen,void *integer,const char *name) {
    void *get=method(screen,name,0,1),*error=0;
    if (!get) return -1;
    void *v=il2cpp_runtime_invoke(get,0,0,&error);
    return error ? -1 : number(v,integer);
}

static int menu_resize(void *node,void *rect,float width) {
    float w=menu_width(node,rect);
    if (!(w>0 && width>0)) return 0;
    if (w>=width-.05f && w<=width+.05f) return 1;
    int horizontal=0;
    return home_call(node,"SetSizeWithCurrentAnchors",2,(void *[]){&horizontal,&width});
}

static void menu_span(void *node,void *vector,float scale) {
    void *box=read_property(node,"get_localScale");
    if (!box || il2cpp_object_get_class(box)!=vector) return;
    const Point3 *v=il2cpp_object_unbox(box);
    if (!v || !(v->x>=.99f && v->x<=MENU_MAX_WIDTH/750.f+.001f) || v->y!=1 || v->z!=1 ||
        (v->x>=scale-.0001f && v->x<=scale+.0001f)) return;
    Point3 next={scale,1,1};
    home_call(node,"set_localScale",1,(void *[]){&next});
}

static void tablet_fullbleed(void *view,void *core,void *system) {
    if (!core || !system) return;
    void *rect=il2cpp_class_from_name(core,"UnityEngine","Rect");
    void *vector=il2cpp_class_from_name(core,"UnityEngine","Vector3");
    void *integer=il2cpp_class_from_name(system,"System","Int32");
    if (!rect || !vector || !integer) return;
    void *root=read_property(view,"get_transform"), *pages=at_path(root,"viewRoot");
    if (!pages) return;
    float width=menu_width(root,rect);
    void *screen=il2cpp_class_from_name(core,"UnityEngine","Screen");
    int w=menu_dimension(screen,integer,"get_width");
    int h=menu_dimension(screen,integer,"get_height");
    if (w>=128 && h>=128) {
        float logical=1334.f*w/h;
        width=logical>750.f ? logical : 750.f;
    }
    // The same 1334-high canvas is used in either orientation. The old
    // portrait-only bound retained the previous crop after a 90-degree turn.
    if (!(width>=749 && width<=MENU_MAX_WIDTH)) return;
    void *bar=at_path(root,"bottom");
    if (width<751) {
        // No writes on phones. Restore an already expanded strip if a
        // tablet window was resized back to a narrow portrait aspect.
        void *box=read_property(bar,"get_localScale");
        if (!box || il2cpp_object_get_class(box)!=vector) return;
        const Point3 *s=il2cpp_object_unbox(box);
        if (!s || !(s->x>1.001f)) return;
        width=750;
    }
    int count=number(read_property(pages,"get_childCount"),integer);
    void *child=method(il2cpp_object_get_class(pages),"GetChild",1,0);
    if (!child || count<1 || count>6) return;
    float ratio=width/750.f;
    for (int i=0;i<count;i++) {
        void *error=0;
        void *p=il2cpp_runtime_invoke(child,pages,(void *[]){&i},&error);
        if (!p || error) continue;
        void *bg=at_path(p,"BeachBackground");
        int library=at_path(p,"BeachLibraryHeader") && at_path(p,"scrollView");
        if (!library && (!bg || !at_path(p,"BeachHome"))) continue;
        // BeachBackground.Fit re-crops its own UVs on dimension changes.
        if (bg) menu_resize(bg,rect,width);
        if (library) {
            // SandArtWidget owns these rects on LateUpdate. Scale the art
            // only, keeping titles, coins and products at native proportions.
            menu_span(at_path(p,"bg"),vector,ratio);
            menu_span(at_path(p,"top/kuan"),vector,ratio);
        }
    }
    // All three real Buttons and the animated locator retain their local
    // positions. Counter-size just the six graphics, not their hit areas.
    static const char *paths[]={"layout/collect/lians","layout/collect/main_sdian",
        "layout/main/zhuye","layout/main/main_sdian","layout/shop/shandian","layout/shop/main_sdian"};
    static const float sizes[]={122,82,138,82,132,80};
    void *art[6];
    if (!at_path(bar,"qieye") || !at_path(bar,"locator")) return;
    for (int j=0;j<6;j++) {
        art[j]=at_path(bar,paths[j]);
        if (!art[j] || !(menu_width(art[j],rect)>0)) return;
    }
    menu_span(bar,vector,ratio);
    for (int j=0;j<6;j++) menu_resize(art[j],rect,sizes[j]/ratio);
}

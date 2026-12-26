// PortGameTheme binds a dedicated, unpacked 750 x 1680 sprite to
// GameUI/ui3d/bg. BeachGameHUD.Build then hides that Image and installs
// BeachBackground with bg1.jpg for every level. Transfer only the verified
// texture to that live RawImage. Its layout, Fit/UV crop, input and the
// original addressable owners stay intact. Never activate a second canvas.
static int background_id(void *tex,void *texture,void *integer,void *string) {
    if (!tex || il2cpp_object_get_class(tex)!=texture) return 0;
    void *name=read_property(tex,"get_name");
    if (!name || il2cpp_object_get_class(name)!=string) return 0;
    int n=il2cpp_string_length(name);
    if (n!=3 && n!=4) return 0;
    const unsigned short *p=il2cpp_string_chars(name);
    if (!p || p[0]!='b' || p[1]!='g' || p[2]<'1' || p[2]>'9') return 0;
    int id=n==3?p[2]-'0':p[2]=='1' && p[3]=='0'?10:0;
    // There are also two unrelated 650 x 176 textures named "bg2".
    if (!id || number(read_property(tex,"get_width"),integer)!=750 ||
        number(read_property(tex,"get_height"),integer)!=1680) return 0;
    return id;
}

// UnityMain, on the ready HUD hand-off only. The level owns both objects.
// No loads, listeners, managed handles, cached references or per-frame work.
static void hud_background(void *game,void *assembly,void *core,void *ui,
                           void *integer,void *string,void *boolean,int theme) {
    if (theme<1 || theme>10 || !game || !assembly || !ui || !core ||
        !integer || !string || !boolean) return;
    void *root=read_property(game,"get_transform");
    void *wall=at_path(root,"BeachBackground");
    void *hidden=at_path(root,"ui3d/bg");
    if (!wall || !hidden ||
        hud_bool(read_property(read_property(hidden,"get_gameObject"),"get_activeSelf"),boolean)!=0)
        return;
    void *raw=il2cpp_class_from_name(ui,"UnityEngine.UI","RawImage");
    void *image=il2cpp_class_from_name(assembly,"SandArtMatch.Port","SandArtImage");
    void *sprite=il2cpp_class_from_name(core,"UnityEngine","Sprite");
    void *texture=il2cpp_class_from_name(core,"UnityEngine","Texture2D");
    if (!raw || !image || !sprite || !texture) return;
    void *target=component_of(wall,raw);
    if (!target || il2cpp_object_get_class(target)!=raw ||
        !active(target,"get_isActiveAndEnabled",boolean) ||
        hud_bool(read_property(target,"get_raycastTarget"),boolean)!=0) return;
    void *old=read_property(target,"get_texture");
    int current=background_id(old,texture,integer,string);
    if (!current || current==theme) return;
    void *source=component_of(hidden,image);
    if (!source || il2cpp_object_get_class(source)!=image) return;
    void *bound=read_property(source,"get_sprite");
    if (!bound || il2cpp_object_get_class(bound)!=sprite) return;
    void *next=read_property(bound,"get_texture");
    if (background_id(next,texture,integer,string)!=theme) return;
    // Keep the last valid background on a rejected assignment. Both
    // textures have identical extents, so the current UVs are still exact.
    if (!home_call(target,"set_texture",1,(void *[]){next}) ||
        read_property(target,"get_texture")!=next)
        home_call(target,"set_texture",1,(void *[]){old});
}

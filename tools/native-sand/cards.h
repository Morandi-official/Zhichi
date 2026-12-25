// UIMgr panel IDs in the supplied 1.0.2 player. The five menu bits have a
// separate meaning when tab == 0. Only publish values from a live modal.
// Rank = 1, reward = 2, sign = 3 (loading), 4 (claimed), 5..11 (day + 4),
// settings = 16 | inLevel << 3 | vibrate << 2 | effects << 1 | music.
static int card_settings(void *assembly,void *core,void *boolean,void *panel) {
    void *card=visible_child(assembly,panel,"BeachSettingsCard",boolean);
    if (!card || !visible_child(assembly,card,"BeachContinueButton",boolean) ||
        !visible_child(assembly,card,"BeachSettingsClose",boolean)) return 0;
    void *vector=il2cpp_class_from_name(core,"UnityEngine","Vector2");
    if (!vector) return 0;
    static const char *rows[]={"SettingRow0","SettingRow1","SettingRow2"};
    int bits=visible_child(assembly,card,"BeachExitButton",boolean)?24:16;
    for (int i=0;i<3;i++) {
        void *row=visible_child(assembly,card,rows[i],boolean);
        void *thumb=visible_child(assembly,row,"Thumb",boolean);
        void *box=read_property(thumb,"get_anchoredPosition");
        if (!box || il2cpp_object_get_class(box)!=vector) return 0;
        const float *xy=il2cpp_object_unbox(box);
        if (!xy || !(xy[1]>-.5f && xy[1]<.5f)) return 0;
        if (xy[0]>25.5f && xy[0]<26.5f) bits|=1<<i;
        else if (!(xy[0]<-25.5f && xy[0]>-26.5f)) return 0;
    }
    return bits;
}

static int card_sign(void *assembly,void *ui,void *boolean,void *panel) {
    void *card=visible_child(assembly,panel,"SocialCard",boolean);
    if (!card || !visible_child(assembly,card,"SocialCloseButton",boolean) ||
        !visible_child(assembly,card,"Status",boolean)) return 0;
    void *claim=visible_child(assembly,card,"DailyClaimButton",boolean);
    void *button=component_of(claim,il2cpp_class_from_name(ui,"UnityEngine.UI","Button"));
    if (!active(button,"get_isActiveAndEnabled",boolean)) return 3;
    // RefreshSign rebuilds the calendar after a claim. Retain no references
    // between visits, and leave the native button alone during transitions.
    char name[]="SignDay1";
    int count=0;
    for (int i=0;i<7;i++) {
        name[7]='1'+i;
        void *tile=visible_child(assembly,card,name,boolean);
        if (!tile) return 3;
        if (visible_child(assembly,tile,"Claimed",boolean)) {
            if (count!=i) return 3;
            count++;
        }
    }
    if (!active(button,"IsInteractable",boolean)) return count?4:3;
    return count<7?5+count:3;
}

static int card_reward(void *assembly,void *boolean,void *panel,void *ui,void *system,void *group) {
    // The prefab's full-screen transparent tap target acquires a white
    // BeachButtonFace and a close glyph during SkinButton. Fade just their
    // subtree. No button, listener or raycast flag changes. The original
    // animated items, quantity, title and background are independent siblings.
    void *node=visible_child(assembly,panel,"closeBtn",boolean);
    if (!node || !visible_child(assembly,panel,"container",boolean) ||
        !visible_child(assembly,panel,"descLabel",boolean) ||
        !visible_child(assembly,node,"BeachButtonFace",boolean)) return 0;
    void *button=component_of(node,il2cpp_class_from_name(ui,"UnityEngine.UI","Button"));
    void *single=il2cpp_class_from_name(system,"System","Single");
    if (!active(button,"get_isActiveAndEnabled",boolean) || !single) return 0;
    return hud_fade(node,group,single,boolean,0,1)?2:0;
}

static int inspect_cards(void *assembly,void *core,void *ui,void *boolean,void *instance,void *get,
                         void *system,void *group) {
    int id=0;
    void *panel=0,*error=0;
    static const int ids[]={4,13,22};
    for (int i=0;i<3;i++) {
        int key=ids[i];
        panel=il2cpp_runtime_invoke(get,instance,(void *[]){&key},&error);
        if (error) return 2;
        if (panel) {id=key;break;}
    }
    if (!id) return 0;
    if (il2cpp_object_get_class(panel)!=il2cpp_class_from_name(assembly,UI,
            id==22?"BeachSocialUI":"PortPopupUI") ||
        !active(panel,"get_isActiveAndEnabled",boolean)) return 2;
    // The tutorial can remain active under Pause. Exit, personalisation
    // and confirmation must always outrank it, even if it is cached.
    for (int other=3;other<=24;other++) {
        if (other==id || other==16 || other==17 || (id==13 && other==22)) continue;
        if (il2cpp_runtime_invoke(get,instance,(void *[]){&other},&error) || error) return 2;
    }
    int mask=id==4?card_settings(assembly,core,boolean,panel):
             id==22?card_sign(assembly,ui,boolean,panel):card_reward(assembly,boolean,panel,ui,system,group);
    return (mask<<16)|2;
}

// Plain numbers only. Written and consumed synchronously by UnityMain.
// We deliberately keep neither scene object pointers nor screen coordinates.
static struct {
    unsigned score, combo, fine;
    int panel, reward, until, clear;
} board_hud;

static int hud_bool(void *value, void *boolean) {
    if (!value || il2cpp_object_get_class(value)!=boolean) return -1;
    const unsigned char *p=il2cpp_object_unbox(value);
    return p ? *p!=0 : -1;
}

// SandLevelConfig.id is a content key (101 for the first level), and a
// replay does not advance the user's pass count. Use the actual displayed
// level from the current BeachGameHUD, including during a replay.
static int hud_level(void *title, void *string) {
    if (!title || il2cpp_object_get_class(title)!=string) return 0;
    int n=il2cpp_string_length(title);
    if (n<1 || n>16) return 0;
    const unsigned short *p=il2cpp_string_chars(title);
    if (!p) return 0;
    int value=0, done=0;
    for (int i=0; i<n; ++i) {
        if (p[i] >= '0' && p[i] <= '9') {
            if (done) return 0;
            value=value*10+p[i]-'0';
            if (value>2500) return 0;
        } else {
            if (p[i]!=' ' && p[i]!=0x7b2c && p[i]!=0x5173) return 0;
            if (value) done=1;
        }
    }
    return value;
}

static int hud_playing(void *value, void *string) {
    if (!value || il2cpp_object_get_class(value)!=string || il2cpp_string_length(value)!=6) return 0;
    const unsigned short *p=il2cpp_string_chars(value);
    if (!p) return 0;
    for (int i=0;i<6;i++) if (p[i]!=u"InGame"[i]) return 0;
    return 1;
}

// Match PortGameUI.Init's call on the live level. The field called
// "reward" in the level table is NOT the amount of gold granted.
static int hud_reward(void *assembly,void *config,void *integer) {
    if (!config) return -1;
    int hard=number(field(il2cpp_object_get_class(config),config,"level_prompt"),integer);
    if (hard<0) return -1;
    int key=9,base=100,index=(hard==1);
    void *constant=method(il2cpp_class_from_name(assembly,UI,"PortConfig"),"Constant",3,1);
    if (!constant) return -1;
    void *error=0;
    void *result=il2cpp_runtime_invoke(constant,0,(void *[]){&key,&base,&index},&error);
    int coins=error?-1:number(result,integer);
    return coins>0 ? coins : -1;
}

// A defeat pays no reward. Reuse that panel's otherwise unused payout
// word to convey a single consistent, read-only snapshot. Never guess a
// balance or call an economy mutation to refresh the lives display.
static int hud_resources(void *assembly,void *integer,void *boolean) {
    void *flow=il2cpp_class_from_name(assembly,UI,"PortUIFlow");
    void *get=method(flow,"get_User",0,1),*error=0;
    if (!get) return -1;
    void *user=il2cpp_runtime_invoke(get,0,0,&error);
    if (error || !user || il2cpp_object_get_class(user)!=
        il2cpp_class_from_name(assembly,"Game.Datas","UserData")) return -1;
    void *data=read_property(user,"get_Sand");
    if (!data || il2cpp_object_get_class(data)!=
        il2cpp_class_from_name(assembly,"Game.Datas","SandUserRunData")) return -1;
    int gold=number(read_property(user,"get_Gold"),integer);
    int unlimited=hud_bool(read_property(user,"get_IsUnlimitedStamina"),boolean);
    int hearts=number(field(il2cpp_object_get_class(data),data,"stamina"),integer);
    if (gold<0 || gold>9999999 || unlimited<0 || (!unlimited && (hearts<0 || hearts>=63))) return -1;
    return 0x40000000 | ((unlimited?63:hearts)<<24) | gold;
}

// Paired guideSHCfg entries from the supplied 1.0.2 package: type 1
// references a content id, type 2 its user-visible onboarding level.
// Do not promise an unlock on a replay or assume anything beyond the table.
static int hud_until(void *assembly,void *config,void *integer,int level) {
    static const int next[]={6,9,13,18,26};
    if (!config || level<1 || level>=26 ||
        number(field(il2cpp_object_get_class(config),config,"id"),integer)!=100+level ||
        menu_progress(assembly,integer)!=level-1) return -1;
    for (int i=0;i<5;i++) if (next[i]>level) return next[i]-level;
    return -1;
}

extern void il2cpp_field_set_value(void *,void *,void *);

// GameUI has its own non-interactive, sliced frame (di). PortGameTheme
// binds its chapter sprite asynchronously, but BeachGameHUD.Build hides
// the object when it creates BeachSandFrame. Show di in its existing slot,
// underneath bg, sandBoard, particles, buckets and gates. SandArtImage
// emits no mesh until its sprite is ready. Leave the original panel as a
// backing during that interval. No extra loader or new canvas/sorting order.
static void hud_frame(void *game,void *assembly,void *core,void *boolean) {
    if (!core || !assembly || !boolean) return;
    void *target=at_path(read_property(game,"get_transform"),"ui3d/targetController");
    void *di=at_path(target,"di");
    void *image=il2cpp_class_from_name(assembly,"SandArtMatch.Port","SandArtImage");
    void *rim=component_of(di,image);
    if (rim && il2cpp_object_get_class(rim)==image &&
        hud_bool(read_property(rim,"get_raycastTarget"),boolean)==0 &&
        hud_bool(read_property(rim,"get_enabled"),boolean)==1) reveal_node(di);
    void *node=at_path(target,"BeachSandFrame");
    void *panel=il2cpp_class_from_name(assembly,UI,"BeachPanelGraphic");
    void *graphic=component_of(node,panel);
    if (!graphic || il2cpp_object_get_class(graphic)!=panel) return;
    void *border=il2cpp_class_get_field_from_name(panel,"borderColor");
    // Public mutable instance field only, never a static, readonly or literal.
    if (!border || (il2cpp_field_get_flags(border)&0x77)!=6) return;
    void *box=il2cpp_field_get_value_object(border,graphic);
    if (!box || il2cpp_object_get_class(box)!=il2cpp_class_from_name(core,"UnityEngine","Color")) return;
    const float *v=il2cpp_object_unbox(box);
    if (!v || !(v[0]>.15f && v[0]<.16f && v[1]>.64f && v[1]<.65f &&
                v[2]>.97f && v[2]<.98f && v[3]==1.f)) return; // BeachUI.Blue (#28A5F9)
    void *refresh=method(panel,"SetVerticesDirty",0,0),*error=0;
    if (!refresh) return;
    float cream[]={242.f/255,229.f/255,185.f/255,1.f};
    il2cpp_field_set_value(graphic,border,cream);
    il2cpp_runtime_invoke(refresh,graphic,0,&error);
}

// Only the four generated, purely visual children. Never deactivate the
// header, BeachPauseButton, slot controls, native combo animations or hints.
static int hud_widgets(void **widgets, void *boolean, int show, int *replaced) {
    int ok=1;
    for (int i=0;i<4;i++) {
        void *widget=widgets[i];
        void *obj=read_property(widget,"get_gameObject");
        int enabled=hud_bool(read_property(obj,"get_activeSelf"),boolean);
        if (replaced && i==0) *replaced=!show && enabled==1;
        if (enabled<0 || (enabled!=show && !(show?reveal_node(widget):conceal_node(widget))))
            ok=0;
    }
    // If any part fails to hide, retain the complete stock display.
    if (!ok && !show) hud_widgets(widgets,boolean,1,0);
    return ok;
}

// Use CanvasGroup only for display. Never call Close, unbind a listener,
// stop PortGuideUI's lesson state machine or disable an actual popup.
static void *hud_canvas(void *panel,void *group,int create) {
    if (!panel || !group) return 0;
    void *root=read_property(panel,"get_transform");
    void *canvas=component_of(root,group);
    if (!canvas && create) {
        void *obj=read_property(root,"get_gameObject");
        void *type=il2cpp_class_get_type(group);
        void *boxed=type ? il2cpp_type_get_object(type) : 0;
        void *add=obj ? method(il2cpp_object_get_class(obj),"AddComponent",1,0) : 0;
        if (!boxed || !add) return 0;
        void *error=0;
        canvas=il2cpp_runtime_invoke(add,obj,(void *[]){boxed},&error);
        if (error) return 0;
    }
    return canvas && il2cpp_object_get_class(canvas)==group ? canvas : 0;
}

static float hud_alpha(void *canvas,void *single) {
    void *v=read_property(canvas,"get_alpha");
    if (!v || il2cpp_object_get_class(v)!=single) return -1;
    const float *a=il2cpp_object_unbox(v);
    return a?*a:-1;
}

// Exactly representable sub-pixel alpha avoids native alpha-zero culling
// on the still interactive popup. The two guide marks retain its previous
// raycast setting without caching object identities across scene changes.
static int hud_fade(void *panel,void *group,void *single,void *boolean,int guide,int hide) {
    void *canvas=hud_canvas(panel,group,hide);
    if (!canvas) return 0;
    float a=hud_alpha(canvas,single);
    const float passive=1.f/4096,blocking=2.f/4096,card=3.f/4096;
    int ours=guide?(a==passive || a==blocking):a==card;
    if (hide && ours) return 1;
    if ((!hide && !ours) || (hide && a!=1.f)) return 0;
    int ray=guide?hud_bool(read_property(canvas,"get_blocksRaycasts"),boolean):0;
    if (ray<0) return 0;
    float next=!hide?1.f:!guide?card:ray?blocking:passive;
    unsigned char hit=(!hide && a==blocking),old=ray!=0;
    if (guide && hit!=old && !home_call(canvas,"set_blocksRaycasts",1,(void *[]){&hit})) return 0;
    if (!home_call(canvas,"set_alpha",1,(void *[]){&next}) || hud_alpha(canvas,single)!=next) {
        if (guide && hit!=old) home_call(canvas,"set_blocksRaycasts",1,(void *[]){&old});
        home_call(canvas,"set_alpha",1,(void *[]){&a});
        return 0;
    }
    return hide;
}

// The two Spine SkeletonGraphic children in guideUI.prefab also have
// additive passes. CanvasGroup fades the text, but those passes can still
// draw white silhouettes above Settings. Shrink *only* their artwork.
// Preserve the layout roots, animator, typewriter and finger positioning.
// Both marker scales are non-zero, reversible binary shifts. Never change
// an unrecognized transform or undo a scale authored by another animation.
static void hud_lesson_ink(void *panel,void *core,int hide) {
    if (!panel || !core) return;
    void *root=read_property(panel,"get_transform");
    void *vector=il2cpp_class_from_name(core,"UnityEngine","Vector3");
    if (!root || !vector) return;
    static const char *paths[]={"tips/ydaot","fingerRoot/finger/shouz"};
    static const float original[]={1.f,.8f};
    for (int i=0;i<2;i++) {
        void *leaf=at_path(root,paths[i]);
        void *box=read_property(leaf,"get_localScale");
        if (!box || il2cpp_object_get_class(box)!=vector) continue;
        const Point3 *v=il2cpp_object_unbox(box);
        float marker=original[i]/4096.f;
        if (!v || v->z!=1.f || v->x!=v->y || v->x!=(hide?original[i]:marker)) continue;
        float size=hide?marker:original[i];
        Point3 next={size,size,1.f};
        home_call(leaf,"set_localScale",1,(void *[]){&next});
    }
}

// In the bundled BeachPopupSkin.Victory, btnLayout has no automatic
// layout after ResizeAction. Preserve its real next/home buttons and
// handlers. The 100 coins were already saved in CompleteSandLevel.
// There is no second claim, purchase or video action in this edition.
static int victory_controls(void *assembly,void *panel,void *boolean,void *core) {
    void *row=visible_child(assembly,panel,"btnLayout",boolean);
    void *video=at_path(row,"videoBtn");
    if (video && active(read_property(video,"get_gameObject"),"get_activeSelf",boolean)
            && !conceal_node(video)) return 0;
    void *wheel=visible_child(assembly,panel,"multiplier",boolean);
    if (wheel && !conceal_node(wheel)) return 0;
    void *next=at_path(row,"nextBtn");
    if (!next || !active(read_property(next,"get_gameObject"),"get_activeInHierarchy",boolean)
        || !visible_child(assembly,panel,"backBtn",boolean)) return 0;
    void *vector=il2cpp_class_from_name(core,"UnityEngine","Vector2");
    for (int i=0; i<2; ++i) {
        void *p=read_property(next,"get_anchoredPosition");
        if (!p || il2cpp_object_get_class(p)!=vector) return 0;
        const float *v=il2cpp_object_unbox(p);
        if (!v || !(v[1]>-.5f && v[1]<.5f)) return 0;
        if (v[0]>-.5f && v[0]<.5f) return 1;
        if (i || !(v[0]>153.5f && v[0]<154.5f)) return 0;
        float center[]={0.f,0.f};
        if (!home_call(next,"set_anchoredPosition",1,(void *[]){center})) return 0;
    }
    return 0;
}

// This path runs on the game queue, after scene readiness and outside
// purchasing/boot probes. The Java side allows at most one pending sample.
static int inspect_hud(void *assembly,void *system,void *tmp,void *boolean,
                       void *instance,void *get,int acknowledged,void *group,void *core) {
    int id=2;
    void *error=0;
    void *game=il2cpp_runtime_invoke(get,instance,(void *[]){&id},&error);
    if (error || !game || il2cpp_object_get_class(game)!=il2cpp_class_from_name(assembly,UI,"PortGameUI")
        || !active(game,"get_isActiveAndEnabled",boolean)) return 0;
    void *header=at_path(read_property(game,"get_transform"),"BeachGameHeader");
    if (!header) header=visible_child(assembly,game,"BeachGameHeader",boolean);
    if (!header) return 0;
    void *widgets[]={at_path(header,"LevelBadge"),at_path(header,"ScoreBadge"),
                     at_path(header,"ProgressTrack"),at_path(header,"ProgressPercent")};
    void *popup=0,*guide=0,*single=il2cpp_class_from_name(system,"System","Single");
    if (!tmp || !widgets[0] || !widgets[1] || !widgets[2] || !widgets[3]) goto original;
    void *string=il2cpp_class_from_name(system,"System","String");
    void *integer=il2cpp_class_from_name(system,"System","Int32");
    void *label=component_of(at_path(widgets[0],"Level"),il2cpp_class_from_name(tmp,"TMPro","TMP_Text"));
    int level=hud_level(read_property(label,"get_text"),string);
    void *session=read_property(game,"get_Session");
    if (!level || !session || il2cpp_object_get_class(session)!=
        il2cpp_class_from_name(assembly,"Game.Port.Gameplay","SandGameSession") ||
        !read_property(session,"get_Level")) goto original;
    // Keep exactly the score and floor(progress * 100) used in BeachGameHUD.Refresh.
    int score=number(read_property(session,"get_Score"),integer);
    int combo=number(read_property(session,"get_ComboCount"),integer);
    int paused=hud_bool(read_property(session,"get_IsPaused"),boolean);
    void *p=read_property(session,"get_Progress");
    if (score<0 || combo<0 || paused<0 || !p || il2cpp_object_get_class(p)!=single) goto original;
    const float *raw=il2cpp_object_unbox(p);
    if (!raw || !(*raw>=0 && *raw<=1)) goto original;
    float progress=*raw;
    int flags=paused?2:0,modal=0,cover=0;
    void *config=read_property(session,"get_Level");
    int used=number(read_property(session,"get_UsedSlots"),integer);
    int slots=number(read_property(session,"get_UnlockedSlots"),integer);
    int limit=config?number(field(il2cpp_object_get_class(config),config,"max"),integer):-1;
    if (!hud_playing(read_property(session,"get_State"),string)) flags|=4;
    // PanelGuide is a child of the first lesson, not a modal. All other
    // open panels outrank the HUD, even before IsPaused changes.
    for (id=3;id<=24;id++) {
        void *panel=il2cpp_runtime_invoke(get,instance,(void *[]){&id},&error);
        if (error) goto original;
        if (!panel) continue;
        if (id!=16) {
            flags|=4;
            if ((id==4 || id==6 || id==7 || id==12) && active(panel,"get_isActiveAndEnabled",boolean))
                cover=1;
            // A pending ExitLevel can retain Settings behind it.
            // Report only a real, initialized, unambiguous card. The
            // original Unity buttons remain the only source of actions.
            if (id!=4) {
                if (!modal && (id==6 || id==7 || id==12) &&
                    il2cpp_object_get_class(panel)==il2cpp_class_from_name(assembly,UI,"PortPopupUI") &&
                    active(panel,"get_isActiveAndEnabled",boolean) &&
                    visible_child(assembly,panel,id==6?"BeachVictoryCard":
                                  id==7?"BeachFailureCard":"BeachExitCard",boolean) &&
                    (id!=6 || (core && victory_controls(assembly,panel,boolean,core)))) {
                    modal=id;
                    popup=panel;
                } else modal=-1;
            }
            continue;
        }
        if (il2cpp_object_get_class(panel)==il2cpp_class_from_name(assembly,UI,"PortGuideUI") &&
            active(panel,"get_isActiveAndEnabled",boolean)) {
            guide=panel;
            if (level==1 && !score && !progress && used==0) flags|=1;
        }
    }
    if (flags&6) flags&=~1;
    if (modal==6) {
        // Completion has already advanced the profile to the next board.
        // The collection artwork belongs to the just-finished session.
        int id=config?number(field(il2cpp_object_get_class(config),config,"id"),integer):-1;
        if (id>=101 && id<=2600) level=id-100;
    }
    // Keep Unity visible until the exact level has a live Android renderer.
    // Keep that same header behind the in-level settings and other
    // overlays. The popup itself still needs its own exact acknowledgement.
    // Piggyback on the live LevelBadge transition. No scene-object cache
    // and no extra frame lookup on subsequent score/animation samples.
    int replaced=0;
    if (!hud_widgets(widgets,boolean,(acknowledged&4095)!=level,&replaced)) goto original;
    // Start the original sliced rim even before the Android layer acks.
    // Otherwise the first on-screen frame can still have a blue outline.
    if (replaced || (acknowledged&4095)!=level) hud_frame(game,assembly,core,boolean);
    int covered=hud_fade(guide,group,single,boolean,1,cover);
    hud_lesson_ink(guide,core,covered);
    board_hud.panel=modal>0?modal:0;
    board_hud.clear=hud_fade(popup,group,single,boolean,0,
                             modal>0 && acknowledged==(level|(modal<<12)));
    board_hud.reward=board_hud.until=-1;
    if (modal>0) {
        board_hud.reward=modal==7?hud_resources(assembly,integer,boolean):hud_reward(assembly,config,integer);
        board_hud.until=hud_until(assembly,config,integer,level);
    }
    board_hud.score=(unsigned)score;
    board_hud.combo=(unsigned)combo;
    board_hud.fine=(unsigned)(progress*10000.f);
    // Use the same packet as the progress sample. If the slot binding
    // isn't valid leave the Unity label intact, including its touch area.
    if (used>=0 && used<=slots && slots>0 && slots<=limit && limit<=15)
        board_hud.fine|=(unsigned)(used | (slots<<4) | (slots<limit?256:0))<<16;
    return level | ((int)(progress*100.f)<<12) | (flags<<20);
original:
    hud_lesson_ink(guide,core,0);
    hud_fade(guide,group,single,boolean,1,0);
    hud_fade(popup,group,single,boolean,0,0);
    hud_widgets(widgets,boolean,1,0);
    return 0;
}

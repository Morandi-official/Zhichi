// cc -std=c11 -Wall -Werror tests/sand-background.c -o /tmp/sand-background && /tmp/sand-background
// Verify just the Unity texture hand-off. The adapter must never create a
// listener, move a transform, change UVs, load assets or pass a null texture.
#include <assert.h>
#include <stdio.h>
#include <string.h>
#ifdef NDEBUG
#error Compile with assertions enabled.
#endif
static char assembly,core,ui,integer,string,boolean;
static char raw,image,sprite,texture,unknown;
static char game,root,hidden,wall,surface,art,asset;
static int shown,enabled,ray,missing,wrong,refuse,writes;
typedef struct { const unsigned short *name; int width,height; } Texture;
static Texture before,after,*shown_texture;
#define IS(x,y) (strcmp(x,y)==0)

static void *il2cpp_class_from_name(void *where,const char *space,const char *name) {
    if (where==&ui && IS(space,"UnityEngine.UI") && IS(name,"RawImage")) return &raw;
    if (where==&assembly && IS(space,"SandArtMatch.Port") && IS(name,"SandArtImage")) return &image;
    if (where==&core && IS(space,"UnityEngine")) {
        if (IS(name,"Sprite")) return &sprite;
        if (IS(name,"Texture2D")) return &texture;
    }
    assert(0); return 0;
}
static void *il2cpp_object_get_class(void *obj) {
    if (obj==&surface) return &raw;
    if (obj==&art) return &image;
    if (obj==&asset) return wrong?&unknown:&sprite;
    if (obj==&before || obj==&after) return &texture;
    if (obj==before.name || obj==after.name) return &string;
    assert(0); return 0;
}
static const unsigned short *il2cpp_string_chars(void *name) { return name; }
static int il2cpp_string_length(void *name) {
    const unsigned short *p=name;
    int n=0;
    while (p[n]) n++;
    return n;
}
static int number(void *box,void *klass) {
    assert(klass==&integer);
    return box?*(int *)box:-1;
}
static int hud_bool(void *box,void *klass) {
    assert(klass==&boolean);
    return box?*(int *)box:-1;
}
static int active(void *obj,const char *getter,void *klass) {
    assert(obj==&surface && IS(getter,"get_isActiveAndEnabled") && klass==&boolean);
    return enabled;
}
static void *at_path(void *parent,const char *name) {
    assert(parent==&root);
    if (IS(name,"BeachBackground")) return &wall;
    assert(IS(name,"ui3d/bg"));
    return missing==1?NULL:&hidden;
}
static void *component_of(void *node,void *type) {
    if (node==&wall && type==&raw) return missing==2?NULL:&surface;
    assert(node==&hidden && type==&image);
    return &art;
}
static void *read_property(void *obj,const char *name) {
    if (obj==&game && IS(name,"get_transform")) return &root;
    if (obj==&hidden && IS(name,"get_gameObject")) return &hidden;
    if (obj==&hidden && IS(name,"get_activeSelf")) return &shown;
    if (obj==&surface && IS(name,"get_raycastTarget")) return &ray;
    if (obj==&surface && IS(name,"get_texture")) return shown_texture;
    if (obj==&art && IS(name,"get_sprite")) return missing==3?NULL:&asset;
    if (obj==&asset && IS(name,"get_texture")) return missing==4?NULL:&after;
    if (obj==&before || obj==&after) {
        Texture *t=obj;
        if (IS(name,"get_name")) return (void *)t->name;
        if (IS(name,"get_width")) return &t->width;
        if (IS(name,"get_height")) return &t->height;
    }
    assert(0); return 0;
}
static int home_call(void *obj,const char *name,int count,void **args) {
    assert(obj==&surface && IS(name,"set_texture") && count==1);
    assert(args[0]==&before || args[0]==&after);
    writes++;
    shown_texture=args[0];
    return !(refuse && shown_texture==&after);
}
#include "../tools/native-sand/background.h"

static void bind(int theme) {
    hud_background(&game,&assembly,&core,&ui,&integer,&string,&boolean,theme);
}
int main(void) {
    const unsigned short *names[]={u"bg",u"bg1",u"bg2",u"bg3",u"bg4",u"bg5",u"bg6",
                                   u"bg7",u"bg8",u"bg9",u"bg10",u"bg11"};
    enabled=1;
    for (int from=1;from<=10;from++) for (int to=1;to<=10;to++) {
        shown_texture=&before;
        before=(Texture){names[from],750,1680};
        after=(Texture){names[to],750,1680};
        writes=0;
        bind(to);bind(to);
        assert(writes==(from!=to) && shown_texture==(from==to?&before:&after));
    }
    before=(Texture){u"bg1",750,1680};
    after=(Texture){u"bg2",750,1680};
    writes=0;
    for (missing=1;missing<=4;missing++) bind(2);
    missing=0;
    shown=1;bind(2);shown=0;
    enabled=0;bind(2);enabled=1;
    ray=1;bind(2);ray=0;
    wrong=1;bind(2);wrong=0;
    bind(0);bind(3);bind(11);
    after.width=650;after.height=176;bind(2);
    after=(Texture){u"bg02",750,1680};bind(2);
    after.name=u"bg2";before.name=u"beach-background";bind(2);
    before.name=u"bg1";
    assert(!writes && shown_texture==&before);
    refuse=1;bind(2);
    assert(writes==2 && shown_texture==&before);
    puts("Sand background: 100 theme pairs, idempotence, delayed/missing/foreign art and rollback passed");
}

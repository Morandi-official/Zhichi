// cc -std=c11 -Wall -Werror tests/sand-library.c -o /tmp/sand-library && /tmp/sand-library
#include <assert.h>
#include <stdio.h>
#include <string.h>
#ifdef NDEBUG
#error Compile this test with assertions enabled.
#endif

typedef struct { float x,y,z; } Point3;
typedef struct Node {
    const char *name;
    struct Node *parent, *target;
    int enabled, first, value;
    Point3 pos;
    float width, font;
} Node;
static Node nodes[48], *tabs[3], *root, *button, *image, *fail;
static int used, count, writes;
#define EQ(a,b) (strcmp(a,b)==0)
static Node *add(Node *parent,const char *name,int enabled) {
    assert(used<48);
    Node *n=&nodes[used++];
    *n=(Node){.name=name,.parent=parent,.enabled=enabled};
    return n;
}
static Node *at_path(void *parent,const char *path) {
    for(int i=0;parent && i<used;i++)
        if(nodes[i].parent==parent && EQ(nodes[i].name,path)) return &nodes[i];
    return NULL;
}
static void *read_property(void *p,const char *key) {
    if(!p) return NULL;
    if(EQ(key,"get_childCount")) { assert(p==root); return &count; }
    if(EQ(key,"get_targetGraphic")) return ((Node *)p)->target;
    assert(EQ(key,"get_transform") || EQ(key,"get_gameObject"));
    return p;
}
static int active(void *p,const char *key,void *type) {
    assert(type && (EQ(key,"get_activeSelf") || EQ(key,"get_enabled")));
    return p && ((Node *)p)->enabled;
}
static void *component_of(void *node,void *type) {
    if(!node || !type) return NULL;
    if(EQ(type,"TMP_Text")) return node;
    assert(node==button);
    return EQ(type,"SandArtImage")?image:button;
}
static void *il2cpp_class_from_name(void *module,const char *ns,const char *name) {
    assert(module && ns);
    return (void *)name;
}
static int number(void *p,void *type) { assert(EQ(type,"Int32")); return *(int *)p; }
static void *il2cpp_object_get_class(void *node) { return node; }
static void *method(void *p,const char *s,int n,int flag) {
    assert(p==root && EQ(s,"GetChild") && n==1 && !flag);
    return p;
}
static void *il2cpp_runtime_invoke(void *m,void *p,void **args,void **error) {
    int i=*(int *)args[0];
    assert(m==root && p==root && i>=0 && i<3);
    if(tabs[i]==fail) *error=fail;
    return tabs[i];
}
static int local_point(Node *node,void *type,Point3 *out) {
    assert(EQ(type,"Vector3"));
    *out=node->pos;
    return 1;
}
static int move_to(Node *node,Point3 pos) { ++writes; node->pos=pos; return 1; }
static int home_call(Node *n,const char *name,int argc,void **args) {
    if(!n || n==fail) return 0;
    ++writes;
    if(EQ(name,"SetParent")) {
        assert(argc==2 && !*(unsigned char *)args[1]);
        n->parent=args[0];
    } else if(EQ(name,"SetAsFirstSibling")) n->first=1;
    else if(EQ(name,"SetActive") || EQ(name,"set_enabled")) n->enabled=*(unsigned char *)args[0];
    else if(EQ(name,"set_targetGraphic")) n->target=args[0];
    else if(EQ(name,"set_sizeDelta")) n->width=*(float *)args[0];
    else if(EQ(name,"set_fontSize")) n->font=*(float *)args[0];
    else assert(EQ(name,"set_color")); // Never write the counter's text.
    return 1;
}
static int reveal_node(Node *n) {
    return home_call(n,"SetActive",1,(void *[]){&(unsigned char){1}});
}
#include "../tools/native-sand/library.h"

static Node *page(int shop) {
    Node *p=tabs[count++]=add(root,shop?"shop":"collect",1);
    Node *top=add(p,"top",0), *frame=add(p,"BeachLibraryHeader",1);
    add(p,"bg",0); add(p,"scrollView",1);
    add(top,"kuan",1); add(top,"titleLabel",1); add(top,shop?"shop_sj":"tian",1);
    add(frame,"PageTitle",1); add(frame,"HeaderCard",1);
    Node *counter=add(frame,shop?"timeLabel":"progressLabel",1);
    counter->pos=(Point3){12,-59,0};
    counter->value=shop?3599:42;
    if(shop) {
        button=add(p,"refreshBtn",1);
        image=add(button,"image",0);
        button->target=add(button,"BeachButtonFace",1);
        add(button,"layout/label",1); add(button,"layout/ad",0);
    }
    return counter;
}
static void reset(void) {
    used=count=writes=0;
    fail=NULL;
    root=add(add(NULL,"mainUI",1),"viewRoot",1);
    tabs[count++]=add(root,"main",1);
}
static void scan(void) { library_style(nodes,nodes,nodes,nodes,nodes,nodes,nodes); }

int main(void) {
    reset();
    Node *progress=page(0), *header=progress->parent;
    scan();
    assert(progress->parent==at_path(tabs[1],"top") && progress->parent->enabled);
    assert(progress->value==42 && progress->pos.x==0 && progress->width==280);
    assert(header->first && header->enabled && at_path(header,"PageTitle")->enabled);
    tabs[1]->enabled=0; // A previously visited page remains cached.
    progress->value++;
    Node *timer=page(1), *face=button->target;
    scan();
    assert(timer->parent==at_path(tabs[2],"top") && timer->value==3599);
    assert(timer->pos.x==102 && timer->pos.y==-134 && timer->width==140 && timer->font==31);
    assert(button->target==image && image->enabled && !face->enabled && !at_path(button,"layout/ad")->enabled);
    tabs[1]->enabled=1;
    tabs[2]->enabled=0;
    writes=0;
    scan();
    assert(!writes && progress->value==43 && timer->value==3599);

    reset();
    progress=page(0); header=progress->parent;
    fail=header; // Last operation fails after both original layers were revealed.
    scan();
    assert(progress->parent==header && progress->pos.x==12 && progress->pos.y==-59);
    assert(!at_path(tabs[1],"bg")->enabled && !at_path(tabs[1],"top")->enabled);
    timer=page(1); face=button->target;
    fail=face;
    scan();
    assert(header->first && progress->value==42 && timer->value==3599);
    assert(face->enabled && button->target==face && !image->enabled);

    reset();
    progress=page(0); timer=page(1);
    fail=tabs[1];
    at_path(timer->parent,"PageTitle")->name="unknown";
    scan();
    assert(!writes && progress->value==42 && timer->value==3599);
    puts("Sand library: live counters, cached tabs, header rollback and shop fallback verified with mocks.");
}

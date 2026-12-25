// cc -std=c11 -Wall -Werror tests/sand-gutters.c -o /tmp/sand-gutters && /tmp/sand-gutters
#include <assert.h>
#include <stdio.h>
#include <string.h>
#ifdef NDEBUG
#error Compile this test with assertions enabled.
#endif
typedef struct { float x,y,z; } Point3;
typedef struct { const char *name; int parent; float bounds[4]; Point3 scale; } Node;
enum { ROOT, PAGES, HOME, SHOP, BEACH, BEACH_BG, LIBRARY, SCROLL, SHOP_BG, TINT, HEADER,
       BAR, QIEYE, SELECTED, BOOK, LABEL1, HOUSE, LABEL2, BAG, LABEL3, OTHER, COUNT };
static Node tree[COUNT];
static int changes,sw=530,sh=750,children=3;
static char rect,screen,vec,integer,unknown;
#define EQ(x,y) (strcmp(x,y)==0)
static void reset(void){
    const Node nodes[COUNT]={
        {"mainUI",-1},{"viewRoot",ROOT},{"mainView",PAGES},{"shopView",PAGES},
        {"BeachHome",HOME},{"BeachBackground",HOME},{"BeachLibraryHeader",SHOP},
        {"scrollView",SHOP},{"BeachBackground",SHOP},{"bg",SHOP},{"top/kuan",SHOP},
        {"bottom",ROOT},{"qieye",BAR},{"locator",BAR},{"layout/collect/lians",BAR},
        {"layout/collect/main_sdian",BAR},{"layout/main/zhuye",BAR},
        {"layout/main/main_sdian",BAR},{"layout/shop/shandian",BAR},
        {"layout/shop/main_sdian",BAR},{"board",PAGES}
    };
    memcpy(tree,nodes,sizeof tree);
    for (int i=0;i<COUNT;i++){
        tree[i].scale=(Point3){1,1,1};
        tree[i].bounds[2]=750;
    }
    changes=0;
}
static void *il2cpp_class_from_name(void *im,const char *ns,const char *key){
    assert(im && ns);
    return EQ(key,"Screen")?&screen:EQ(key,"Int32")?&integer:EQ(key,"Vector3")?&vec:&rect;
}
static void *il2cpp_object_get_class(void *obj){
    if(obj==&sw||obj==&sh||obj==&children)return &integer;
    for(int i=0;i<COUNT;i++){
        if(obj==tree[i].bounds)return &rect;
        if(obj==&tree[i].scale)return &vec;
    }
    return &unknown;
}
static void *il2cpp_object_unbox(void *obj){return obj;}
static int number(void *obj,void *type){return type==&integer&&obj ? *(int *)obj : -1;}
static void *method(void *cls,const char *name,int count,unsigned stat){
    assert((cls==&screen&&count==0&&stat)||(cls==&unknown&&count==1&&!stat));
    return (void *)name;
}
static void *il2cpp_runtime_invoke(void *meth,void *obj,void **args,void **error){
    assert(!*error);
    if(!obj)return EQ(meth,"get_width")?&sw:&sh;
    assert(obj==&tree[PAGES]&&EQ(meth,"GetChild"));
    return &tree[(int[]){HOME,SHOP,OTHER}[*(int *)args[0]]];
}
static void *at_path(void *parent,const char *path){
    if(parent)for(int i=1;i<COUNT;i++)
        if(parent==&tree[tree[i].parent]&&EQ(path,tree[i].name))return &tree[i];
    return NULL;
}
static void *read_property(void *obj,const char *key){
    Node *n=obj;
    if(!n)return NULL;
    if(EQ(key,"get_rect"))return n->bounds;
    if(EQ(key,"get_childCount"))return &children;
    if(EQ(key,"get_localScale"))return &n->scale;
    assert(EQ(key,"get_transform"));return n;
}
static int home_call(void *obj,const char *key,int count,void **args){
    Node *n=obj;changes++;
    if(EQ(key,"set_localScale")){
        assert(count==1 && (n==&tree[BAR]||n==&tree[TINT]||n==&tree[HEADER]));
        n->scale=*(Point3 *)args[0];
    }else{
        assert(EQ(key,"SetSizeWithCurrentAnchors") && count==2 && *(int *)args[0]==0);
        assert(n==&tree[BEACH_BG]||n==&tree[SHOP_BG]||(n>=&tree[BOOK]&&n<=&tree[LABEL3]));
        n->bounds[2]=*(float *)args[1];
    }
    return 1;
}
#include "../tools/native-sand/gutters.h"
static void apply(void){tablet_fullbleed(&tree[ROOT],&rect,&integer);}
int main(void){
    reset();apply();
    const float w=530*1334.f/750.f,k=w/750;
    assert(changes==11 && tree[BEACH_BG].bounds[2]==w && tree[SHOP_BG].bounds[2]==w);
    assert(tree[BAR].scale.x==k&&tree[BAR].scale.y==1&&tree[TINT].scale.x==k);
    assert(tree[HEADER].scale.x==k&&tree[HOUSE].bounds[2]==138/k);
    assert(tree[BOOK].bounds[2]==122/k&&tree[BAG].bounds[2]==132/k);
    apply();assert(changes==11);
    // Match the compact AVD's 900x636 landscape and the 3000x2120 device.
    // Transitions must not accumulate scaling or mutate the animated tree.
    sw=900;sh=636;apply();
    const float wide=1334.f*900/636,ratio=wide/750;
    assert(changes==22&&tree[BEACH_BG].bounds[2]==wide&&tree[SHOP_BG].bounds[2]==wide);
    assert(tree[BAR].scale.x==ratio&&tree[HEADER].scale.x==ratio&&tree[TINT].scale.x==ratio);
    assert(tree[HOUSE].bounds[2]==138/ratio&&tree[BOOK].bounds[2]==122/ratio);
    assert(tree[HOME].scale.x==1&&tree[BEACH].scale.x==1&&tree[SCROLL].scale.x==1);
    sw=3000;sh=2120;apply();assert(changes==22);
    sw=530;sh=750;apply();
    assert(changes==33&&tree[BEACH_BG].bounds[2]==w&&tree[BAR].scale.x==k);
    sw=1280;sh=800;apply();
    assert(tree[BAR].scale.x==1334.f*1280/800/750);
    sw=540;sh=1200;apply();
    assert(tree[BAR].scale.x==1&&tree[HOUSE].bounds[2]==138&&tree[BEACH_BG].bounds[2]==750);
    reset();apply();assert(!changes);
    sw=1200;sh=540;apply();assert(!changes);
    sw=sh=-1;tree[ROOT].bounds[2]=w;apply();assert(tree[BAR].scale.x==k);
    reset();tree[ROOT].bounds[2]=w;tree[BOOK].name="other";apply();
    assert(tree[BAR].scale.x==1&&tree[BEACH_BG].bounds[2]==w);
    reset();children=12;apply();assert(!changes);
    puts("sand gutters: portrait, 900x636, 3000x2120, 16:10, rotation, missing nodes and repeated inspection passed");
}

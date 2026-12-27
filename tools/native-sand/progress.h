// Local Sand 1.0.2 only. This header is included by edition.c. All mutations
// are synchronous on UnityMain. Do not retain any managed values between calls.
// AddSandRecord increments the receipt counter before SaveSand(true); the
// wallet, lists, active level and receipt go into the same native save.
extern void *il2cpp_field_get_type(void *);
extern void il2cpp_field_get_value(void *,void *,void *);
extern void il2cpp_field_set_value(void *,void *,void *);
extern int sand_album_open(int);
static const char wallet_receipt[]="zhichiWalletV2";
static const char level_receipt[]="zhichiLevelPassV1";

static void *player_data(void *klass,void *user,const char *getter,const char *name){
 void *object=0;
 if(!invoke(klass,user,getter,0,&object)||!object)return 0;
 return il2cpp_object_get_class(object)==lookup("Assembly-CSharp.dll","Game.Datas",name)?object:0;
}
static void *data_field(void *data,const char *name,int type){
 if(!data)return 0;
 void *f=il2cpp_class_get_field_from_name(il2cpp_object_get_class(data),name);
 if(!f||(il2cpp_field_get_flags(f)&0x77)!=6)return 0;
 void *t=il2cpp_field_get_type(f);
 return t&&il2cpp_type_get_type(t)==type?f:0;
}
static void *collection(void *data,const char *key){
 void *f=data_field(data,key,21); // IL2CPP_TYPE_GENERICINST
 return f?il2cpp_field_get_value_object(f,data):0;
}
typedef struct {void *obj,*field;int before;} IntSlot;
static int open_slot(IntSlot *slot,void *obj,const char *key){
 slot->obj=obj;
 slot->field=data_field(obj,key,8); // Int32, not an object reference
 if(!slot->field)return 0;
 il2cpp_field_get_value(obj,slot->field,&slot->before);
 return 1;
}
static int write_slot(IntSlot *slot,int n){
 int current=-1;
 il2cpp_field_set_value(slot->obj,slot->field,&n);
 il2cpp_field_get_value(slot->obj,slot->field,&current);
 return current==n;
}
static int stamp(void *klass,void *user,const char *key,int desired){
 void *s=il2cpp_string_new(key);
 if(!s)return 0;
 int ok=invoke(klass,user,"AddSandRecord",s,0);
 // An observer can throw *after* Unity committed the save. If so, never
 // roll back the associated grant while leaving its receipt in place.
 int actual=count(klass,user,"GetSandRecord",key);
 return actual==desired||(ok&&actual<0);
}
static int stage_stock(void *props,void *setter,int i,int n){
 void *key=il2cpp_string_new(inventory_keys[i]),*error=0;
 if(!key)return 0;
 il2cpp_runtime_invoke(setter,props,(void *[]){key,&n},&error);
 return !error;
}
static jlong open_wallet(void *klass,void *user,const Wallet *before,int legacy){
 int done=count(klass,user,"GetSandRecord",wallet_receipt);
 if(done<0)return -1;
 if(done)return pair(before);
 int v1=count(klass,user,"GetSandRecord",initial_key);
 if(v1<0)return -1;
 // An older profile may have spent its entire balance. Never classify
 // such a profile as new solely by its balance. Only a pre-ci.116 install
 // (mode 3) is eligible for a top-up, even if the V1 marker is present.
 int fresh=!v1&&!before->gold&&!before->passed&&before->item[0]==1&&
           before->item[1]==1&&before->item[2]==1;
 if(!fresh&&!legacy)return stamp(klass,user,wallet_receipt,1)?pair(before):-1;
 int target=fresh?5200:before->gold+4680;
 if(!valid(target,9999999))return -1;
 void *data=player_data(klass,user,"get_Sand","SandUserRunData");
 IntSlot gold;
 if(!open_slot(&gold,data,"gold")||gold.before!=before->gold)return -1;
 void *props=0,*setter=0;
 int touched=0;
 if(fresh){
    // The three entries all exist on a fresh profile. Stage them in the
    // original Dictionary<string,int>; AddProps would save three times.
    props=collection(data,"props");
    if(!props)return -1;
    setter=il2cpp_class_get_method_from_name(il2cpp_object_get_class(props),"set_Item",2);
    if(!setter)return -1;
    for(int i=0;i<3;i++){
       touched++;
       if(!stage_stock(props,setter,i,3))goto failed;
    }
 }
 Wallet after;
 if(!write_slot(&gold,target)||!snapshot(klass,user,&after)||after.gold!=target||
    after.passed!=before->passed)goto failed;
 for(int i=0;i<3;i++)if(after.item[i]!=(fresh?3:before->item[i]))goto failed;
 if(stamp(klass,user,wallet_receipt,1))return pair(&after);
failed:
 write_slot(&gold,before->gold);
 for(int i=0;i<touched;i++)stage_stock(props,setter,i,before->item[i]);
 return -1;
}

// Save the inventory and the full grant ID together. A dropped Binder
// response, restart or replay after spending must never reapply a delta.
JNI jlong Java_com_unity3d_player_LocalGame_grant(void *env,void *clazz,
        int coins,int erase,int shuffle,int magnet,int k0,int k1,int k2,int k3){
 (void)env;(void)clazz;
 int delta[]={erase,shuffle,magnet};
 if(!profile_open||pending||!valid(coins,99999))return -1;
 for(int i=0;i<3;i++)if(!valid(delta[i],99))return -1;
 void *klass=0,*user=local_user(&klass);
 Wallet before,after;
 if(!snapshot(klass,user,&before)||count(klass,user,"GetSandRecord",wallet_receipt)<=0)return -1;
 char key[]="zhichiMail_00000000000000000000000000000000";
 unsigned words[]={(unsigned)k0,(unsigned)k1,(unsigned)k2,(unsigned)k3};
 for(int i=0;i<32;i++)key[sizeof(key)-33+i]="0123456789abcdef"[(words[i/8]>>(28-4*(i%8)))&15];
 int received=count(klass,user,"GetSandRecord",key);
 if(received<0)return -1;
 if(received)return pair(&before);
 if(!valid(before.gold+coins,9999999))return -1;
 for(int i=0;i<3;i++)if(!valid(before.item[i]+delta[i],99999))return -1;
 void *data=player_data(klass,user,"get_Sand","SandUserRunData");
 IntSlot gold;
 if(!open_slot(&gold,data,"gold")||gold.before!=before.gold)return -1;
 void *props=collection(data,"props");
 if(!props)return -1;
 void *setter=il2cpp_class_get_method_from_name(il2cpp_object_get_class(props),"set_Item",2);
 if(!setter)return -1;
 int touched=0;
 for(int i=0;i<3;i++)if(delta[i]){
    touched=i+1;
    if(!stage_stock(props,setter,i,before.item[i]+delta[i]))goto failed;
 }
 if(!write_slot(&gold,before.gold+coins)||!snapshot(klass,user,&after)||
    after.gold!=before.gold+coins||after.passed!=before.passed)goto failed;
 for(int i=0;i<3;i++)if(after.item[i]!=before.item[i]+delta[i])goto failed;
 if(stamp(klass,user,key,1))return pair(&after);
failed:
 write_slot(&gold,before.gold);
 for(int i=0;i<touched;i++)if(delta[i])stage_stock(props,setter,i,before.item[i]);
 return -1;
}

// Preserve ordering and all prior entries, including non-sequential ones.
// Append only. RemoveAt can undo the tail on any pre-commit error.
typedef struct {void *list,*add,*contains,*remove;int length;} LevelList;
static int list_length(const LevelList *l){
 return count(il2cpp_object_get_class(l->list),l->list,"get_Count",0);
}
static int open_list(LevelList *l,void *data,const char *key){
 l->list=collection(data,key);
 if(!l->list)return 0;
 void *cls=il2cpp_object_get_class(l->list);
 l->add=il2cpp_class_get_method_from_name(cls,"Add",1);
 l->contains=il2cpp_class_get_method_from_name(cls,"Contains",1);
 l->remove=il2cpp_class_get_method_from_name(cls,"RemoveAt",1);
 l->length=list_length(l);
 return l->add&&l->contains&&l->remove&&valid(l->length,2500);
}
static int append_level(LevelList *l,int n){
 void *e=0,*args[]={&n};
 void *v=il2cpp_runtime_invoke(l->contains,l->list,args,&e);
 if(e||!v)return -1;
 unsigned char *contained=il2cpp_object_unbox(v);
 if(!contained)return -1;
 if(*contained)return 0;
 il2cpp_runtime_invoke(l->add,l->list,args,&e);
 return e?-1:1;
}
static void undo_tail(LevelList *l){
 for(int i=list_length(l)-1;i>=l->length;i--){
    void *error=0;
    il2cpp_runtime_invoke(l->remove,l->list,(void *[]){&i},&error);
    if(error)break;
 }
}

enum { MAX_LEVEL_PASSES=10000 };
// Keep zhichiLevelPassV1 across all cumulative grant batches. The Android
// host checks entitlement; Unity owns the sequence. Re-reading after a
// lost reply returns the already committed serial without spending again.
// No active level is modified: require the real Collect tab with no popup.
JNI int Java_com_unity3d_player_LocalGame_selectLevel(void *env,void *clazz,
                                                     int level,int expected,int serial){
 (void)env;(void)clazz;
 if(!profile_open||pending)return -1;
 void *klass=0,*user=local_user(&klass);
 if(!user)return -1;
 int used=count(klass,user,"GetSandRecord",level_receipt);
 if(!valid(used,MAX_LEVEL_PASSES))return -1;
 if(!level&&!expected&&!serial)return used;
 if(serial<1||serial>MAX_LEVEL_PASSES||!valid(expected,2498)||level<=expected+1||level>2500)return -1;
 Wallet before;
 if(!snapshot(klass,user,&before))return -1;
 if(serial==used&&before.passed==level-1)return used;
 if(serial!=used+1||expected!=before.passed||!sand_album_open(expected))return -1;
 void *raw=player_data(klass,user,"GetRawData","UserRunData");
 void *data=player_data(klass,user,"get_Sand","SandUserRunData");
 IntSlot current,id,gold;
 LevelList played,owned;
 if(!open_slot(&current,raw,"level")||current.before!=expected+1||
    !open_slot(&id,data,"curLevelId")||!open_slot(&gold,data,"gold")||
    gold.before!=before.gold||!open_list(&played,data,"playedLevelIds")||
    !open_list(&owned,data,"ownCollects"))return -1;
 // The supplied 2500-entry levelSHCfg chain is consecutive. Its id is
 // 100+ordinal and reward (the collection id, not coins) is ordinal.
 // Leave stamina, combo, win streak, inventory and the target untouched.
 int added=0,awards=0;
 for(int n=expected+1;n<level;n++){
    int a=append_level(&played,100+n),b=append_level(&owned,n);
    if(a<0||b<0)goto failed;
    added+=a;
    awards+=b;
 }
 int target=before.gold+100*added;
 if(!valid(target,9999999)||list_length(&played)!=played.length+added||
    list_length(&owned)!=owned.length+awards||
    !write_slot(&current,level)||!write_slot(&id,100+level)||!write_slot(&gold,target))goto failed;
 Wallet after;
 if(!snapshot(klass,user,&after)||after.passed!=level-1||after.gold!=target)goto failed;
 for(int i=0;i<3;i++)if(after.item[i]!=before.item[i])goto failed;
 if(stamp(klass,user,level_receipt,serial))return serial;
failed:
 write_slot(&gold,before.gold);
 write_slot(&id,id.before);
 write_slot(&current,current.before);
 undo_tail(&played);
 undo_tail(&owned);
 return -1;
}

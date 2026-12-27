// Called only on the running game's UnityMain thread. AudioMgr.PlayAddress
// checks its own music/SFX preferences. Its effects and music use the active
// AudioSource pool, including PlayOneShot. RefreshAudioSettings owns mute.
// Do not call mute, Play, Stop, or change the framework's audio focus here.
//
// This particular player retained AudioSource.set_volume but stripped both
// AudioListener.set_volume and AudioSource.get_volume. Apply an absolute gain
// to Unity's current scene only. No microphone, call or other Android media
// streams are part of this scene. No managed object is held between calls.
typedef unsigned long usize;
extern void *il2cpp_thread_current(void);
extern void *il2cpp_domain_get(void);
extern void **il2cpp_domain_get_assemblies(void *,usize *);
extern void *il2cpp_assembly_get_image(void *);
extern const char *il2cpp_image_get_name(void *);
extern void *il2cpp_get_corlib(void);
extern void *il2cpp_class_from_name(void *,const char *,const char *);
extern void *il2cpp_class_get_type(void *);
extern void *il2cpp_type_get_object(void *);
extern void *il2cpp_class_get_methods(void *,void **);
extern const char *il2cpp_method_get_name(void *);
extern unsigned il2cpp_method_get_param_count(void *);
extern void *il2cpp_method_get_param(void *,unsigned);
extern int il2cpp_type_get_type(void *);
extern _Bool il2cpp_method_is_generic(void *);
extern unsigned il2cpp_method_get_flags(void *,unsigned *);
extern void *il2cpp_runtime_invoke(void *,void *,void **,void **);
extern unsigned il2cpp_array_length(void *);
extern void *il2cpp_object_get_class(void *);
extern _Bool il2cpp_class_is_assignable_from(void *,void *);

enum { TYPE_I4=8, TYPE_R4=12, TYPE_CLASS=18, STATIC_METHOD=16 };

static int equal_name(const char *a,const char *b){
 if(!a||!b)return 0;
 while(*a&&*a==*b){a++;b++;}
 return *a==*b;
}

// In particular, System.Array.GetValue also accepts Int64, Int64[] and
// Int32[]. Selecting the first overload by argument count is unsafe.
static void *method(void *klass,const char *name,unsigned count,int first,int is_static){
 void *iter=0,*m;
 if(!klass)return 0;
 while((m=il2cpp_class_get_methods(klass,&iter))){
  if(!equal_name(il2cpp_method_get_name(m),name)||
     il2cpp_method_get_param_count(m)!=count||il2cpp_method_is_generic(m))continue;
  unsigned implementation=0;
  if(!!(il2cpp_method_get_flags(m,&implementation)&STATIC_METHOD)!=is_static)continue;
  void *arg=il2cpp_method_get_param(m,0);
  if(arg&&il2cpp_type_get_type(arg)==first)return m;
 }
 return 0;
}

// Percentages arrive unmodified from the shared game fader. This player's
// AudioSource accepts 0..1. Keep the upper half linear (100% is unity),
// with smaller, continuous steps down to digital silence in the lower half.
// Don't boost the mixed stream: some of the bundled effects peak at 0 dBFS.
static float source_gain(int percent){
 if(percent<=0)return 0.0f;
 if(percent>=100)return 1.0f;
 float x=(float)percent/100.0f;
 return x<0.5f?x*(2.0f*x)*(2.0f-2.0f*x):x;
}

int sand_mix(int volumePercent){
 void *system=il2cpp_get_corlib();
 if(!system||!il2cpp_thread_current())return -1;
 void *domain=il2cpp_domain_get();
 if(!domain)return -1;
 usize count=0;
 void **images=il2cpp_domain_get_assemblies(domain,&count);
 if(!images||count>4096)return -2;
 void *audio=0,*core=0;
 for(usize i=0;i<count&&(!core||!audio);i++){
  void *image=il2cpp_assembly_get_image(images[i]);
  if(!image)continue;
  const char *name=il2cpp_image_get_name(image);
  if(equal_name(name,"UnityEngine.AudioModule.dll"))audio=image;
  else if(equal_name(name,"UnityEngine.CoreModule.dll"))core=image;
 }
 if(!audio||!core)return -2;
 void *source=il2cpp_class_from_name(audio,"UnityEngine","AudioSource");
 void *object=il2cpp_class_from_name(core,"UnityEngine","Object");
 void *array=il2cpp_class_from_name(system,"System","Array");
 void *find=method(object,"FindObjectsByType",3,TYPE_CLASS,1);
 void *value=method(array,"GetValue",1,TYPE_I4,0);
 void *set=method(source,"set_volume",1,TYPE_R4,0);
 if(!find||!value||!set)return -3;
 void *type=il2cpp_class_get_type(source);
 void *reflection=type?il2cpp_type_get_object(type):0;
 if(!reflection)return -4;
 // Exclude inactive objects, prefabs and unloaded assets. Sorting isn't needed.
 int inactive=0,sort=0;
 void *args[]={reflection,&inactive,&sort},*error=0;
 void *sources=il2cpp_runtime_invoke(find,0,args,&error);
 if(error||!sources)return -5;
 unsigned length=il2cpp_array_length(sources);
 if(length>256)return -6;
 float gain=source_gain(volumePercent);
 void *gain_arg[]={&gain};
 int updated=0;
 for(unsigned i=0;i<length;i++){
  int index=(int)i;
  void *index_arg[]={&index};
  void *item=il2cpp_runtime_invoke(value,sources,index_arg,&error);
  if(error)return -7;
  if(!item)continue;
  void *klass=il2cpp_object_get_class(item);
  if(!klass||!il2cpp_class_is_assignable_from(source,klass))return -8;
  il2cpp_runtime_invoke(set,item,gain_arg,&error);
  if(error)return -9;
  updated++;
 }
 return updated;
}

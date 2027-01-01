<template>
  <el-button id="sources" round size="small" @click="open=true">{{selected?.name||'书源'}} · {{visible.length}}</el-button>
  <el-dialog v-model="open" width="min(94vw,520px)" title="书源管理" append-to-body align-center>
    <div v-if="!importing">
      <div class="actions">
        <el-input v-model="filter" placeholder="查找书源" clearable/>
        <el-button id="import" @click="importing=true">导入</el-button>
      </div>
      <el-scrollbar max-height="55dvh">
        <el-button text @click="pick(0)" :type="!selected?'primary':'default'">多源搜索</el-button>
        <div v-for="s in filtered" :key="s.id" class="actions">
          <button @click="pick(s.id)" :disabled="!enabled(s)" :class="{on:selected?.id===s.id}">{{s.name}}<br><small>{{s.host}} {{s.custom?' · 个人导入':''}} {{s.reason||(s.enabled===false?'安卓已停用':'')}}</small></button>
          <el-switch :model-value="enabled(s)" :disabled="s.enabled===false||s.web===false" @change="toggle(s.id)" :aria-label="s.name"/>
        </div>
      </el-scrollbar>
    </div>
    <div v-else>
      <p>选择或粘贴 Legado 书源 JSON，每次最多 100 条、1.5 MB。仅支持无需登录及脚本的公开 HTTPS 书源。</p>
      <input type="file" accept=".json,application/json" @change="file">
      <el-input type="textarea" id="rules" v-model="text" placeholder="粘贴书源 JSON" :rows="5" />
      <p role="alert">{{error}}</p>
      <el-button @click="importing=false">取消</el-button>
      <el-button id="apply" type="primary" @click="upload" :loading="busy">确认导入</el-button>
    </div>
  </el-dialog>
</template>
<script setup lang="ts">
import {flush,pull,enabled,request,selected,session,touch,type Entry} from '@/api/session'
const open=ref(false),importing=ref(false),busy=ref(false),text=ref(''),error=ref(''),filter=ref('')
watch(open,v=>{if(v)void pull()})
const visible=computed(()=>session.value.sources.filter(s=>!s.retired).sort((a,b)=>Number(!!b.custom)-Number(!!a.custom)))
const filtered=computed(()=>visible.value.filter(s=>(s.name+' '+s.host).toLowerCase().includes(filter.value.toLowerCase())))
const emit=defineEmits(['change'])
function pick(id:number){session.value.state.settings.source=id;touch();open.value=false;emit('change')}
function toggle(id:number){
  const settings=session.value.state.settings,off=new Set(settings.hiddenSources||[])
  if(off.has(id))off.delete(id);else off.add(id)
  if(settings.source===id)settings.source=0
  settings.hiddenSources=[...off];touch()
}
async function file(e:Event){
  const f=(e.target as HTMLInputElement).files?.[0]
  if(!f)return
  if(f.size>1500000){error.value='文件超过 1.5 MB';return}
  text.value=await f.text();error.value=''
}
async function upload(){
  if(busy.value)return
  busy.value=true
  try{
    const raw=JSON.parse(text.value.trim()), rules=Array.isArray(raw)?raw:[raw]
    if(!rules.length||rules.length>100||new Blob([JSON.stringify({rules})]).size>1500000)throw Error('请检查导入数量和文件大小')
    await flush()
    const d=await request<{sources:Entry[],added:number,skipped:number}>('import',{rules})
    session.value.sources=d.sources;await pull();text.value='';filter.value='';importing.value=false;error.value=''
    ElMessage.success('新增 '+d.added+' 个书源，跳过 '+d.skipped+' 个')
  }catch(e){error.value=e instanceof SyntaxError?'请提供有效的 JSON':(e as Error).message}
  finally{busy.value=false}
}
</script>
<style scoped>
.actions{display:flex;align-items:center;gap:12px;padding:5px 0}
.actions button:not(.el-button){cursor:pointer;text-align:left;flex:1;color:inherit;border:0;background:none;padding:6px;overflow-wrap:anywhere}
.actions small,.actions button:disabled{opacity:.64}
.actions button.on{color:var(--el-color-primary)}
#sources{max-width:100%;overflow:hidden}
input{max-width:100%;margin-bottom:12px}
</style>

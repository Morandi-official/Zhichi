<template>
  <router-view v-if="session.user" />
  <div v-else class="signin">
    <form v-if="ready" @submit.prevent="login">
      <h1>阅读</h1>
      <p>清风不识字，何故乱翻书</p>
      <el-input v-model="pass" type="password" id="pass" show-password maxlength="64" placeholder="专属阅读码" autocomplete="off" size="large" />
      <el-button id="enter" type="primary" :loading="busy" native-type="submit" size="large">进入书架</el-button>
      <small role="alert">{{message}}</small>
    </form>
  </div>
  <div v-if="fullscreenHint" class="fullscreen-hint" role="status">{{ fullscreenHint }}</div>
</template>
<script setup lang="ts">
import {enter,session} from '@/api/session'
import { fullscreenHint, useFullscreen } from '@/hooks/fullscreen'
import '@/assets/bookshelf.css'
import '@/assets/fonts/shelffont.css'
useFullscreen(() => Boolean(session.value.user))
const ready=ref(false), busy=ref(false),pass=ref(''),message=ref('')
onMounted(async()=>{
  try{await enter()}catch(e){if((e as {status?:number}).status!==401)message.value=(e as Error).message}
  finally{ready.value=true}
})
async function login(){
  if(busy.value)return
  const code=pass.value.trim().replace(/^读者[一二]\s+/,'').replace(/[\s-]/g,'').toUpperCase()
  if(!/^[A-Z0-9]{16}$/.test(code)){message.value='请输入 16 位专属阅读码';return}
  busy.value=true
  try{await enter(code);pass.value=''}catch(e){message.value=(e as Error).message}
  finally{busy.value=false}
}
</script>
<style scoped>
.signin{min-height:100vh;min-height:100svh;display:grid;place-content:center;background:#f7f7f7}
.signin form{width:min(80vw,320px);text-align:center}
.signin h1,.signin p{font-family:FZZCYSK,serif;font-weight:400}
.signin p{color:#74777b;margin-bottom:32px}
#enter{width:100%;margin:16px 0}
.signin small{color:#bf443f}
.fullscreen-hint {
  position:fixed; z-index:101; pointer-events:none; user-select:none; text-align:center;
  left:50%; bottom:calc(54px + env(safe-area-inset-bottom,0px)); transform:translateX(-50%);
  width:max-content; max-width:min(72vw,355px); padding:10px 16px; border-radius:12px;
  background:rgba(28,32,36,.9); color:#fff; font:14px/1.6 system-ui,sans-serif;
}
</style>

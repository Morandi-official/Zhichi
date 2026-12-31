<template>
  <button type="button" class="fullscreen-toggle" :title="label" :aria-label="label"
          :aria-pressed="expanded" @click.stop="toggleFullscreen">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path v-if="expanded" d="M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5"/>
      <path v-else d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5"/>
    </svg>
    <span class="icon-text">{{ expanded && rail ? '退出' : label }}</span>
  </button>
</template>

<script setup lang="ts">
import { expanded, toggleFullscreen } from '@/hooks/fullscreen'
defineProps<{ rail?: boolean }>()
const label = computed(() => expanded.value ? '退出全屏' : '全屏')
</script>

<style scoped>
.fullscreen-toggle {
  display:flex; align-items:center; justify-content:center; gap:6px;
  appearance:none; border:0; padding:0; background:transparent; cursor:pointer;
  color:inherit; font:inherit; font-size:14px; white-space:nowrap; min-height:44px;
}
.fullscreen-toggle.tool-icon {
  box-sizing:content-box; flex-direction:column; justify-content:flex-start;
}
.fullscreen-toggle:focus-visible { outline:2px solid #4580bd!important; outline-offset:-3px }
.icon-text {font-size:12px}
</style>

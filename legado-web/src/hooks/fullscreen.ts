import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

// Safari on older iPads and Macs only exposes the prefixed API. On iPhone,
// fullscreen video support does not imply support for arbitrary HTML.
type SafariDocument = Document & {
  webkitFullscreenElement?: Element
  webkitFullscreenEnabled?: boolean
  webkitExitFullscreen?: () => Promise<void> | void
}
const doc = document as SafariDocument
const root = doc.documentElement as HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void
}
const active = () => (doc.fullscreenElement ?? doc.webkitFullscreenElement) === root
const native = ref(active())
const immersive = ref(false)
export const expanded = computed(() => native.value || immersive.value)
export const fullscreenHint = ref('')
let pending = false
let requestTimer = 0
let hintTimer = 0
let hinted = false

// Desktop WebKit restores the original page offset when fullscreen ends,
// even if the reader navigated from the shelf into a chapter in the meantime.
// Its reset scroll event arrives after fullscreenElement clears but before
// fullscreenchange. Record only offsets from the active fullscreen surface.
let readerOffset = 0
let readerRoute = ''
function trackOffset() {
  if (!native.value || !active()) return
  readerOffset = window.scrollY
  readerRoute = location.hash
}

function settle() {
  pending = false
  clearTimeout(requestTimer)
  const exiting = native.value && !active()
  native.value = active()
  if (exiting && readerRoute === location.hash && readerOffset !== window.scrollY) {
    window.scrollTo({top:readerOffset, behavior:'instant'})
  }
  trackOffset()
  immersive.value = false
  fullscreenHint.value = ''
  clearTimeout(hintTimer)
}

function fallback() {
  if (!pending) return
  settle()
  if (native.value) return
  immersive.value = true
  if (hinted) return
  hinted = true
  const standalone = (navigator as Navigator & {standalone?: boolean}).standalone ||
    matchMedia('(display-mode: standalone)').matches
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  fullscreenHint.value = standalone ? '已进入沉浸模式' : apple
    ? '已进入沉浸模式。要隐藏地址栏，请在 Safari 点「分享」→「添加到主屏幕」，从图标打开。'
    : '浏览器暂不支持全屏，已切换为沉浸模式。'
  hintTimer = window.setTimeout(() => { fullscreenHint.value = '' }, 6500)
}

export async function leaveFullscreen() {
  settle()
  if (!native.value) return
  try {
    if (doc.exitFullscreen) await doc.exitFullscreen()
    else await doc.webkitExitFullscreen?.()
  } catch { /* The browser may already be leaving fullscreen. */ }
  if (!active() && native.value) settle()
}

export function toggleFullscreen() {
  if (expanded.value) return leaveFullscreen()
  if (pending) return
  pending = true
  // Request directly within the trusted click, before any async work. Target
  // <html> to keep the scrolling element, dialogs and route changes together.
  try {
    if (root.requestFullscreen && doc.fullscreenEnabled !== false) {
      root.requestFullscreen({navigationUI: 'hide'}).then(changed, fallback)
    } else if (root.webkitRequestFullscreen && doc.webkitFullscreenEnabled !== false) {
      root.webkitRequestFullscreen()?.then(changed, fallback)
    } else return fallback()
    if (pending) requestTimer = window.setTimeout(fallback, 1500)
  } catch { fallback() }
}

function changed() {
  if (active() || native.value) settle()
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !expanded.value || e.defaultPrevented) return
  const overlays = doc.querySelectorAll('[role="dialog"],.el-popper')
  if (!Array.from(overlays).some(el => el.getClientRects().length)) void leaveFullscreen()
}

export function useFullscreen(authenticated: () => boolean) {
  const events = {
    fullscreenchange: changed, webkitfullscreenchange: changed,
    fullscreenerror: fallback, webkitfullscreenerror: fallback,
  }
  function size() {
    const viewport = window.visualViewport
    const height = viewport && viewport.scale === 1 ? viewport.height : window.innerHeight
    root.style.setProperty('--reader-height', height + 'px')
  }
  onMounted(() => {
    size()
    for (const [name, fn] of Object.entries(events)) doc.addEventListener(name, fn)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', trackOffset, {passive:true})
    window.addEventListener('resize', size)
    window.visualViewport?.addEventListener('resize', size)
  })
  watch(authenticated, loggedIn => {
    if (!loggedIn) {
      hinted = false
      void leaveFullscreen()
    }
  })
  onUnmounted(() => {
    for (const [name, fn] of Object.entries(events)) doc.removeEventListener(name, fn)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('scroll', trackOffset)
    window.removeEventListener('resize', size)
    window.visualViewport?.removeEventListener('resize', size)
    void leaveFullscreen()
  })
}

<template>
  <div
    class="chapter-wrapper"
    :style="bodyTheme"
    :class="{ night: isNight, day: !isNight, paged }"
    @click="tapChapter"
  >
    <div class="tool-bar" @click.stop :style="leftBarTheme">
      <div class="tools">
        <el-popover
          placement="right"
          :width="popupWidth"
          trigger="click"
          :show-arrow="false"
          v-model:visible="popCataVisible"
          popper-class="pop-cata"
        >
          <PopCatalog @getContent="getContent" class="popup" />
          <template #reference>
            <div class="tool-icon" :class="{ 'no-point': false }">
              <div class="iconfont">&#58905;</div>
              <div class="icon-text">目录</div>
            </div>
          </template>
        </el-popover>
        <el-popover
          placement="right"
          :width="popupWidth"
          trigger="click"
          :show-arrow="false"
          v-model:visible="readSettingsVisible"
          popper-class="pop-setting"
        >
          <read-settings class="popup" />
          <template #reference>
            <div class="tool-icon" :class="{ 'no-point': noPoint }">
              <div class="iconfont">&#58971;</div>
              <div class="icon-text">设置</div>
            </div>
          </template>
        </el-popover>
        <div class="tool-icon" @click.stop="marksOpen=true">
          <div class="iconfont">☆</div><div class="icon-text">书签</div>
        </div>
        <div class="tool-icon" @click="toShelf">
          <div class="iconfont">&#58892;</div>
          <div class="icon-text">书架</div>
        </div>
        <div class="tool-icon" :class="{ 'no-point': noPoint }" @click="jumpFromToolbar(false)">
          <div class="iconfont">&#58914;</div>
          <div class="icon-text">顶部</div>
        </div>
        <div
          class="tool-icon"
          :class="{ 'no-point': noPoint }"
          @click="jumpFromToolbar(true)"
        >
          <div class="iconfont">&#58915;</div>
          <div class="icon-text">底部</div>
        </div>
        <FullscreenToggle class="tool-icon" rail />
      </div>
    </div>
    <div class="read-bar" @click.stop :style="rightBarTheme">
      <div class="tools">
        <div
          class="tool-icon"
          :class="{ 'no-point': noPoint }"
          @click="toPreChapter"
        >
          <div class="iconfont">&#58920;</div>
          <span v-if="miniInterface">上一章</span>
        </div>
        <div
          class="tool-icon"
          :class="{ 'no-point': noPoint }"
          @click="toNextChapter"
        >
          <span v-if="miniInterface">下一章</span>
          <div class="iconfont">&#58913;</div>
        </div>
      </div>
    </div>
    <div class="chapter-bar"></div>
    <div class="chapter" ref="content" :style="chapterTheme"
      @wheel="wheelPage" @pointerdown="pointerStarted"
      @touchstart.passive="beginTurn" @touchmove.passive="moveTurn"
      @touchend="finishTurn" @touchcancel.passive="cancelTurn">
      <template v-if="paged">
        <chapter-pages v-if="showContent && pageData" :key="pageData.index"
          ref="spread" :contents="pageData.content" :title="pageData.title"
          :position="chapterPos" :last="enterAtEnd" :spacing="store.config.spacing"
          :fontSize="fontSize" :fontFamily="fontFamily" :duration="getScrollDuration(store.config.jumpDuration)"
          @position="savePage" @boundary="changePageChapter" />
        <div v-if="changing" class="changing" role="status">正在加载章节…</div>
      </template>
      <div v-else class="content">
        <div class="top-bar" ref="top"></div>
        <div
          v-for="data in chapterData"
          :key="data.index"
          :chapterIndex="data.index"
          ref="chapter"
        >
          <chapter-content
            ref="chapterRef"
            :chapterIndex="data.index"
            :contents="data.content"
            :title="data.title"
            :spacing="store.config.spacing"
            :fontSize="fontSize"
            :fontFamily="fontFamily"
            @readedLengthChange="onReadedLengthChange"
            v-if="showContent"
          />
        </div>
        <div v-if="continuationFailed" class="chapter-retry">
          <span role="status">下一章加载失败</span>
          <el-button size="small" @click.stop="retryContinuation">重试加载下一章</el-button>
        </div>
        <div class="bottom-bar" ref="bottom"></div>
      </div>
    </div>
  </div>
  <el-dialog v-model="marksOpen" title="书签" width="min(92vw,460px)" append-to-body align-center>
    <el-input v-model="markNote" placeholder="写下批注（可选）" maxlength="500" />
    <el-button type="primary" :disabled="!showContent" @click="addMark">添加书签</el-button>
    <el-scrollbar max-height="45dvh">
      <div class="mark-line" v-for="m of marks" :key="m.updated">
        <el-button link @click="goMark(m)">{{m.title}} {{m.note}}</el-button>
        <el-button link @click="removeMark(m)">删除</el-button>
      </div>
    </el-scrollbar>
  </el-dialog>
</template>

<script setup lang="ts">
import { expanded } from '@/hooks/fullscreen'
import jump from '@/plugins/jump'
import ChapterPages from '@/components/ChapterPages.vue'
import {live,activeBook,touch,flush,locked,type Mark} from '@/api/session'
import settings from '@/config/themeConfig'
import API, { type ReaderWebChapter, type ReaderWebParagraph } from '@api'
import { useLoading } from '@/hooks/loading'
import { useThrottleFn } from '@vueuse/shared'
import { isNullOrBlank } from '@/utils/utils'
import { offsetInView, scrollToOffset } from '@/utils/chapterProgress'
import { getPageTurnTarget } from '@/utils/pageTurn'
import { initXboxGamepad } from '@/utils/xboxGamepad'

const marksOpen=ref(false),markNote=ref('')
const marks=computed(()=>live(activeBook.value)?.bookmarks||[])
function addMark(){
  const n=live(activeBook.value),p=store.bookProgress
  if(!n||!p||locked())return
  n.bookmarks??=[]
  n.bookmarks.unshift({chapter:p.durChapterIndex,position:p.durChapterPos,title:p.durChapterTitle||'',note:markNote.value.trim(),updated:Date.now()})
  markNote.value='';touch(0)
}
function goMark(m:Mark){
  const i=catalog.value.findIndex(ch=>ch.title===m.title)
  marksOpen.value=false;getContent(i>=0?i:m.chapter,m.position||0)
}
function removeMark(m:Mark){
 const n=live(activeBook.value)
 if(!n||locked())return
 n.bookmarks=marks.value.filter(x=>x!==m);touch(0)
}
const content = ref()
// loading spinner
const { loadingWrapper } = useLoading(content, '正在获取信息')
const store = useBookStore()

const {
  catalog,
  popCataVisible,
  readSettingsVisible,
  miniInterface,
  showContent,
  bookProgress,
  theme,
  isNight,
} = storeToRefs(store)

const chapterPos = computed({
  get: () => store.readingBook.chapterPos,
  set: value => (store.readingBook.chapterPos = value),
})
const chapterIndex = computed({
  get: () => store.readingBook.chapterIndex,
  set: value => (store.readingBook.chapterIndex = value),
})
const isSeachBook = computed({
  get: () => store.readingBook.isSeachBook,
  set: value => (store.readingBook.isSeachBook = value),
})

// 当前阅读书籍readingBook持久化
watch(
  () => store.readingBook,
  book => {
    // 保存localStorage
    // localStorage.setItem(book.bookUrl, JSON.stringify(book));
    // 最近阅读

    //保存 sessionStorage
    sessionStorage.setItem('chapterIndex', book.chapterIndex.toString())
    sessionStorage.setItem('chapterPos', book.chapterPos.toString())
  },
  { deep: 1 },
)

const paged = computed(() => store.config.paged !== false)
const infiniteLoading = computed(() => !paged.value && store.config.infiniteLoading)
const spread = ref<InstanceType<typeof ChapterPages>>()
const changing = ref(false)
const enterAtEnd = ref(false)
let chapterTurn: AbortController | undefined

// 自动翻页（滚动模式，行为对齐App端）
const autoPagePaused = ref(false)
let autoPageRaf = 0
let autoPageLastFrame = 0
let pageElapsed = 0
let autoPageResumeTimer: number | undefined

/**
 * 自动翻页速度（毫秒/页）。防御历史配置或手改 JSON：非法值回落到默认 10 秒/页，
 * 避免 0 造成 `innerHeight / 0` 一次性滚到章末。
 */
const autoPageDurationMs = () => {
  const seconds = Number(store.config.autoPageSpeed)
  return Math.min(120, Math.max(1, Number.isFinite(seconds) ? seconds : 10)) * 1000
}

/**
 * 章末判定。要求内容超过一屏，避免首屏尚未加载时把空页面误判为已到章末。
 */
const atChapterEnd = () =>
  document.documentElement.scrollHeight > window.innerHeight + 1 &&
  window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1

const startAutoPage = () => {
  if (autoPageRaf || !store.config.autoPage) return
  // 弹窗打开期间不启动滚动（细节5：目录/设置弹窗打开时暂停）
  if (popCataVisible.value || readSettingsVisible.value || marksOpen.value) {
    autoPagePaused.value = true
    return
  }
  autoPageLastFrame = 0
  const tick = (now: number) => {
    if (!store.config.autoPage || autoPagePaused.value) {
      autoPageRaf = 0
      return
    }
    if (autoPageLastFrame === 0) autoPageLastFrame = now
    const elapsed = now - autoPageLastFrame
    autoPageLastFrame = now
    if(paged.value){
      if(readable && !changing.value && canTurn() && !document.hidden){
        pageElapsed+=elapsed
        if(pageElapsed>=autoPageDurationMs()){
          pageElapsed=0
          spread.value?.step(1)
        }
      }
      autoPageRaf = requestAnimationFrame(tick)
      return
    }
    // 与App端一致：每帧滚动 视口高度 / (速度秒数 × 1000ms) × 本帧毫秒数
    if (!pendingPage && !pageScroll) {
      window.scrollBy(0, (window.innerHeight / autoPageDurationMs()) * elapsed)
    }
    // 未开启无限加载时章末不会再有新内容：停在章末，不继续空转
    if (!infiniteLoading.value && atChapterEnd()) {
      pauseAutoPage(0)
      return
    }
    autoPageRaf = requestAnimationFrame(tick)
  }
  autoPageRaf = requestAnimationFrame(tick)
}
const stopAutoPage = () => {
  pageElapsed=0
  if (autoPageRaf) cancelAnimationFrame(autoPageRaf)
  autoPageRaf = 0
}
const resumeAutoPage = () => {
  if (autoPageResumeTimer) {
    window.clearTimeout(autoPageResumeTimer)
    autoPageResumeTimer = undefined
  }
  if (!store.config.autoPage) return
  autoPagePaused.value = false
  startAutoPage()
}
/**
 * 暂停自动翻页
 * @param idleResumeMs 大于0时在用户停止交互一段时间后自动恢复；0表示保持暂停直到手动恢复
 */
const pauseAutoPage = (idleResumeMs = 3000) => {
  if (autoPageResumeTimer) {
    window.clearTimeout(autoPageResumeTimer)
    autoPageResumeTimer = undefined
  }
  if (!store.config.autoPage) return
  autoPagePaused.value = true
  stopAutoPage()
  if (idleResumeMs > 0) {
    autoPageResumeTimer = window.setTimeout(resumeAutoPage, idleResumeMs)
  }
}
// 开关切换
watch(
  () => store.config.autoPage,
  on => (on ? startAutoPage() : stopAutoPage()),
)
// 打开目录/设置弹窗时暂停，关闭后恢复
watch([popCataVisible, readSettingsVisible, marksOpen], ([cata, settings, marks]) => {
  if (cata || settings || marks) {
    cancelTurn()
    cancelPendingPage()
    pauseAutoPage(0)
  } else {
    resumeAutoPage()
  }
})
// 用户滚轮/触摸交互时暂停，停止操作一段时间后自动恢复（touchmove 保证长按拖动期间持续暂停）
const onUserScrollInput = () => {
  cancelPendingPage()
  pauseAutoPage()
}

// 字体
const fontFamily = computed(() => {
  if (store.config.font >= 0) {
    return settings.fonts[store.config.font]
  }
  return store.config.customFontName
})
const fontSize = computed(() => {
  return store.config.fontSize + 'px'
})

// 主题部分
const bodyColor = computed(() => settings.themes[theme.value].body)
const chapterColor = computed(() => settings.themes[theme.value].content)
const popupColor = computed(() => settings.themes[theme.value].popup)

const readWidth = computed(() => {
  if (!miniInterface.value) {
    return store.config.readWidth - 130 + 'px'
  } else {
    return window.innerWidth + 'px'
  }
})
const popupWidth = computed(() => {
  if (!miniInterface.value) {
    return store.config.readWidth - 33
  } else {
    return window.innerWidth - 33
  }
})
const bodyTheme = computed(() => {
  return {
    background: bodyColor.value,
  }
})
const chapterTheme = computed(() => {
  return {
    background: chapterColor.value,
    width: readWidth.value,
  }
})
const showToolBar = ref(false)
watch(expanded, () => { showToolBar.value = false })
const hideTools = computed(() => (miniInterface.value || expanded.value) && !showToolBar.value)
const leftBarTheme = computed(() => {
  return {
    background: popupColor.value,
    marginLeft: miniInterface.value
      ? 0
      : -(store.config.readWidth / 2 + 68) + 'px',
    display: hideTools.value ? 'none' : 'block',
  }
})
const rightBarTheme = computed(() => {
  return {
    background: popupColor.value,
    marginRight: miniInterface.value
      ? 0
      : -(store.config.readWidth / 2 + 52) + 'px',
    display: hideTools.value ? 'none' : 'block',
  }
})

/**
 * pc移动端判断 最大阅读宽度修正
 * 阅读宽度最小为640px 加上工具栏 68px 52px 取较大值 为 776px
 */
let readingLine: Element | undefined
let previousWidth = window.innerWidth
const onResize = () => {
  cancelTurn()
  const line = readingLine
  const at=chapterPos.value
  const rotated = previousWidth !== window.innerWidth
  previousWidth = window.innerWidth
  store.setMiniInterface(window.innerWidth <= 820 || window.innerHeight <= 550)
  const width = store.config.readWidth /**包含padding */
  checkPageWidth(width)
  if (!paged.value && rotated && line && window.scrollY > 0) {
    // Reflow can move the text several paragraphs away from its old scrollY.
    nextTick(() => {
      if (!line.isConnected || leavingReader || scrollToOffset(line,at)) return
      const box = line.getBoundingClientRect()
      if (box.top > 24 || box.bottom < 24) line.scrollIntoView({block:'start',behavior:'instant'})
    })
  }
  scheduleContinuation()
}
/** 判断阅读宽度是否超出页面或者低于默认值640 */
const checkPageWidth = (readWidth: number) => {
  if (store.miniInterface) return
  if (readWidth < 640) store.config.readWidth = 640
  if (readWidth + 2 * 68 > window.innerWidth) store.config.readWidth -= 160
}
watch(
  () => store.config.readWidth,
  width => checkPageWidth(width),
)
// 顶部底部跳转
const top = ref<HTMLElement>()
const bottom = ref<HTMLElement>()
const jumpFromToolbar = (end: boolean) => {
  const target = end?bottom.value:top.value
  if (paged.value) {
    pauseAutoPage()
    spread.value?.edge(end)
    return
  }
  if (cancelLockedAnimation || !target) return
  onUserScrollInput()
  jumpWithKeyboardLock(target)
}

// 书架路由切换
const router = useRouter()
const toShelf = () => {
  router.push('/')
}

// 获取章节内容
const chapterData = ref<{ index: number; content: ReaderWebParagraph[]; title: string }[]>(
  [],
)
const pageData=computed(()=>chapterData.value.find(c=>c.index===chapterIndex.value))
const noPoint = ref(true)
const prepareChapter = (bookUrl: string, index: number, data: ReaderWebChapter) => {
  const content = data.paragraphs.map(paragraph => ({ ...paragraph }))
  return { index, content, title: data.title }
}

let pageFetch:AbortController|undefined
let readable=false
const getContent = (index: number, chapterPos = 0) => {
  if(!catalog.value[index]){ElMessage.warning('此章节暂无内容');return}
  cancelChapterTurn()
  enterAtEnd.value=false
  pageFetch?.abort()
  const op=pageFetch=new AbortController()
  readable=false
  cancelLockedJump()
  resetContinuation()
  store.setShowContent(false)
  // 正文重置后立即回到顶部，避免滚动动画与后续进度定位竞争。
  window.scrollTo({ top: 0, behavior: 'instant' })
  saveReadingBookProgressToBrowser(index, chapterPos)
  chapterData.value = []
  const bookUrl = store.readingBook.bookUrl
  const { title, index: chapterIndex } = catalog.value[index]

  loadingWrapper(
    API.getBookContent(bookUrl, chapterIndex,op.signal).then(
      res => {
        if(op.signal.aborted||leavingReader)return
        if (res.data.isSuccess) {
          chapterData.value.push(prepareChapter(bookUrl, index, res.data.data))
          readable=true
          const saved=live(bookUrl)
          if(saved && saved.chapter===index && saved.position==null && saved.progress && !chapterPos){
            chapterPos=Math.round(res.data.data.characterCount*saved.progress)
            saveReadingBookProgressToBrowser(index,chapterPos)
          }
          toChapterPos(chapterPos)
          store.saveBookProgress()
        } else {
          ElMessage({ message: res.data.errorMsg, type: 'error' })
          const content = [{ html: res.data.errorMsg, start: 0, endExclusive: 0 }]
          chapterData.value.push({ index, content, title })
        }
        store.setContentLoading(true)
        noPoint.value = false
        store.setShowContent(true)
        if (!res.data.isSuccess)showToolBar.value=true
      },
      err => {
        if(op.signal.aborted||leavingReader)return
        const content = [{ html: '获取章节内容失败！', start: 0, endExclusive: 0 }]
        chapterData.value.push({ index, content, title })
        store.setShowContent(true)
        showToolBar.value=true
      },
    ),
  )
}

// 无限加载追加正文后，继续滚到本次翻页的目标位置。
const continuationFailed = ref(false)
const pageScrollTolerance = 3
const fastPageScrollDuration = 180
let continuationRequest: AbortController | undefined
let continuationFrame = 0
let pendingPage: { target: number; waitingAt: number; duration: number } | undefined
let pageScroll: { target: number; cancel: () => void } | undefined
let queuedPageDuration: number | undefined
let leavingReader = false
let bookshelfConfirmation: Promise<boolean> | undefined

const cancelPendingPage = () => {
  pendingPage = undefined
  queuedPageDuration = undefined
  pageScroll?.cancel()
  pageScroll = undefined
}

const resetContinuation = () => {
  cancelPendingPage()
  continuationRequest?.abort()
  continuationRequest = undefined
  continuationFailed.value = false
  cancelAnimationFrame(continuationFrame)
  continuationFrame = 0
}

const nextChapterIndex = () => {
  const lastChapter = chapterData.value[chapterData.value.length - 1]
  if (lastChapter && catalog.value[lastChapter.index + 1]) return lastChapter.index + 1
}

const viewportHeight = () => document.documentElement.clientHeight
const scrollEnd = () => Math.max(
  0,
  (document.scrollingElement ?? document.documentElement).scrollHeight - viewportHeight(),
)
const getScrollDuration = (duration: number) =>
  store.config.jumpDuration === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 0
    : duration

const scrollToPageTarget = (target: number, duration: number) => {
  const distance = target - window.scrollY
  const cancel = jump(distance, {
    duration: Math.abs(distance) <= pageScrollTolerance ? 0 : getScrollDuration(duration),
    callback: () => {
      pageScroll = undefined
      if (pendingPage) pendingPage.waitingAt = window.scrollY
    },
  })
  pageScroll = { target, cancel }
}

const loadContinuation = async (index: number) => {
  const request = new AbortController()
  continuationRequest = request
  const bookUrl = store.readingBook.bookUrl
  try {
    const { data } = await API.getBookContent(bookUrl, catalog.value[index].index, request.signal)
    if (request.signal.aborted) return
    if (!data.isSuccess) {
      continuationFailed.value = true
      pendingPage = undefined
      return
    }
    chapterData.value.push(prepareChapter(bookUrl, index, data.data))
    await nextTick()
  } catch {
    if (request.signal.aborted) return
    continuationFailed.value = true
    pendingPage = undefined
  } finally {
    if (continuationRequest === request) {
      continuationRequest = undefined
      scheduleContinuation()
    }
  }
}

const scheduleContinuation = () => {
  if (continuationFrame || leavingReader || !infiniteLoading.value || !showContent.value) return
  continuationFrame = requestAnimationFrame(() => {
    continuationFrame = 0
    const index = nextChapterIndex()
    const end = scrollEnd()
    if (pendingPage && (pendingPage.target <= end || index === undefined)) {
      const { target, duration } = pendingPage
      pendingPage = undefined
      scrollToPageTarget(Math.min(target, end), duration)
    }
    if (index === undefined || continuationRequest || continuationFailed.value) return
    if (pendingPage || end - window.scrollY <= 1.5 * viewportHeight()) {
      void loadContinuation(index)
    }
  })
}

const retryContinuation = () => {
  continuationFailed.value = false
  scheduleContinuation()
}

let trackScroll=0
const onReaderScroll = () => {
  // IntersectionObserver alone cannot see line changes within one paragraph.
  clearTimeout(trackScroll)
  if(!paged.value)trackScroll=window.setTimeout(()=>{
    const row=readingLine
    if(!row?.isConnected||paged.value||!readable||leavingReader||locked())return
    const box=row.getBoundingClientRect()
    if(box.top>=0||box.bottom<=24||box.height<window.innerHeight/2)return
    const offset=offsetInView(row,chapterPos.value)
    if(offset!==chapterPos.value){chapterPos.value=offset;saveBookProgressThrottle()}
  },140)
  if (!pageScroll && pendingPage &&
      Math.abs(window.scrollY - pendingPage.waitingAt) > pageScrollTolerance) {
    cancelPendingPage()
  }
  scheduleContinuation()
}

watch([infiniteLoading, showContent], ([enabled, visible]) => {
  if (enabled && visible) scheduleContinuation()
  else resetContinuation()
})

// 章节进度跳转和计算
const chapter = ref()
const chapterRef = ref()
const toChapterPos = (pos: number) => {
  nextTick(() => {
    if (!paged.value && chapterRef.value?.length === 1)
      chapterRef.value[0].scrollToReadedLength(pos)
  })
}

// 60秒保存一次进度
const saveBookProgressThrottle = useThrottleFn(
  () => readable&&!leavingReader&&store.saveBookProgress(),
  1300,
  true,
)

const onReadedLengthChange = (index: number, pos: number, line: Element) => {
  if(paged.value)return
  readingLine = line
  if(!readable||locked()||leavingReader)return
  const offset=offsetInView(line,index===chapterIndex.value?chapterPos.value:pos)
  saveReadingBookProgressToBrowser(index,offset)
  saveBookProgressThrottle()
}

// 文档标题
watchEffect(() => {
  document.title = catalog.value[chapterIndex.value]?.title || document.title
})

// 阅读记录保存浏览器
const saveReadingBookProgressToBrowser = (index: number, pos: number) => {
  // 保存pinia
  chapterIndex.value = index
  chapterPos.value = pos
}

// 进度同步
// 返回导航变化 同步请求会在获取书架前完成

/**
 * VisibilityChange https://developer.mozilla.org/zh-CN/docs/Web/API/Document/visibilitychange_event
 * 监听关闭页面 切换tab 返回桌面 等操作
 * 注意不用监听点击链接导航变化 不对Safari<14.5兼容处理
 **/
const onVisibilityChange = () => {
  const _bookProgress = bookProgress.value
  if (document.visibilityState == 'hidden' && readable && _bookProgress) {
    store.saveBookProgress()
  }
  if (document.visibilityState === 'hidden') {
    cancelPendingPage()
    pauseAutoPage(0)
  } else {
    resumeAutoPage()
  }
}
// 定时同步

// 章节切换
const toNextChapter = () => {
  pauseAutoPage()
  store.setContentLoading(true)
  const index = chapterIndex.value + 1
  if (typeof catalog.value[index] !== 'undefined') {
    ElMessage({
      message: '下一章',
      type: 'info',
    })
    getContent(index)
  } else {
    ElMessage({
      message: '本章是最后一章',
      type: 'error',
    })
  }
}
const toPreChapter = () => {
  pauseAutoPage()
  store.setContentLoading(true)
  const index = chapterIndex.value - 1
  if (typeof catalog.value[index] !== 'undefined') {
    ElMessage({
      message: '上一章',
      type: 'info',
    })
    getContent(index)
  } else {
    ElMessage({
      message: '本章是第一章',
      type: 'error',
    })
  }
}

let cancelLockedAnimation: (() => void) | undefined
const cancelLockedJump = () => {
  cancelLockedAnimation?.()
  cancelLockedAnimation = undefined
  queuedPageDuration = undefined
}

const pageForward = (duration: number) => {
  pauseAutoPage()
  const start = pageScroll?.target ?? window.scrollY
  const { target, waitingAt } = getPageTurnTarget(start, viewportHeight(), scrollEnd())
  if (target - waitingAt > pageScrollTolerance && nextChapterIndex() !== undefined) {
    continuationFailed.value = false
    pendingPage = { target, waitingAt, duration }
  }
  if (pageScroll?.target !== waitingAt) scrollToPageTarget(waitingAt, duration)
  scheduleContinuation()
}

// Keep the last readable page and its progress intact until the adjacent
// chapter actually loads. Backward turns land on the previous final page.
function cancelChapterTurn(){
  chapterTurn?.abort()
  chapterTurn=undefined
  changing.value=false
}
function savePage(position:number){
  if(!readable||locked()||leavingReader)return
  chapterPos.value=position
  store.saveBookProgress()
}
async function changePageChapter(delta:-1|1){
  if(changing.value||!readable)return
  const index=chapterIndex.value+delta
  const next=catalog.value[index]
  if(!next){
    ElMessage.info(delta>0?'已到最后一页':'已到第一页')
    pauseAutoPage(0)
    return
  }
  const request=chapterTurn=new AbortController()
  const url=store.readingBook.bookUrl
  changing.value=true
  try{
    const {data}=await API.getBookContent(url,next.index,request.signal)
    if(request.signal.aborted||leavingReader||locked())return
    if(!data.isSuccess||!data.data.paragraphs.length){
      pauseAutoPage(0)
      ElMessage.warning('章节暂时无法加载，请再次翻页重试')
      return
    }
    enterAtEnd.value=delta<0
    chapterData.value=[prepareChapter(url,index,data.data)]
    saveReadingBookProgressToBrowser(index,0)
    await nextTick()
    if(!request.signal.aborted && !leavingReader){
      enterAtEnd.value=false
      store.saveBookProgress()
    }
  }finally{
    if(chapterTurn===request)cancelChapterTurn()
  }
}
watch(paged, enabled=>{
  cancelChapterTurn()
  cancelLockedJump()
  resetContinuation()
  readingLine=undefined
  window.scrollTo({top:0,behavior:'instant'})
  if(!showContent.value||!pageData.value)return
  chapterData.value=[pageData.value]
  if(!enabled){
    toChapterPos(chapterPos.value)
    scheduleContinuation()
  }
})
function canTurn(){
  return !changing.value && !leavingReader && !locked() && !readSettingsVisible.value &&
    !popCataVisible.value && !marksOpen.value && !bookshelfConfirmation &&
    !document.querySelector('.el-overlay:not([style*="display: none"]) .el-message-box') &&
    window.getSelection()?.isCollapsed!==false && (window.visualViewport?.scale??1)<=1.01
}
function turnPage(direction:-1|1){
  if(!canTurn()||!readable)return
  pauseAutoPage()
  showToolBar.value=false
  spread.value?.step(direction)
}
let suppressTapUntil=0
let selecting=false
function pointerStarted(){
  // A tap dismissing an active text selection must never turn a page.
  selecting=window.getSelection()?.isCollapsed===false
}
let wheelSum=0,wheelAt=0,wheelTurned=false
function wheelPage(event:WheelEvent){
  if(!paged.value||!readable||!canTurn()||event.ctrlKey||event.metaKey||event.shiftKey)return
  const dx=event.deltaX,dy=event.deltaY
  if(!dx&&!dy)return
  event.preventDefault()
  const now=performance.now()
  const delta=Math.abs(dx)>Math.abs(dy)?dx:dy
  if(now-wheelAt>170 || delta*wheelSum<0){wheelSum=0;wheelTurned=false}
  wheelAt=now
  if(wheelTurned)return
  wheelSum+=delta*(event.deltaMode===1?16:event.deltaMode===2?window.innerHeight:1)
  if(Math.abs(wheelSum)>=38){
    wheelTurned=true
    turnPage(wheelSum<0?-1:1)
  }
}
function tapChapter(event:MouseEvent){
  if(selecting||performance.now()<suppressTapUntil || !canTurn())return
  activateAt(event.detail?event.clientX:undefined)
}
function activateAt(x?:number){
  const box=content.value?.getBoundingClientRect()
  if(paged.value&&readable&&box&&x!==undefined){
    const fraction=(x-box.left)/box.width
    if(fraction<.33||fraction>.67)return turnPage(fraction<.33?-1:1)
  }
  showToolBar.value=!showToolBar.value
}
let turnStart:{x:number,y:number,time:number}|undefined
function beginTurn(e:TouchEvent){
  cancelTurn()
  const t=e.touches[0]
  if(e.touches.length===1)suppressTapUntil=0
  turnStart=!selecting&&canTurn()&&e.touches.length===1&&t.clientX>24&&t.clientX<innerWidth-24?
    {x:t.clientX,y:t.clientY,time:performance.now()}:undefined
}
function cancelTurn(){
  turnStart=undefined
  spread.value?.settle()
}
function moveTurn(e:TouchEvent){
  if(!turnStart||!paged.value)return
  if(e.touches.length!==1||performance.now()-turnStart.time>620||!canTurn())return cancelTurn()
  const dx=e.touches[0].clientX-turnStart.x,dy=e.touches[0].clientY-turnStart.y
  if(Math.abs(dy)>Math.max(15,Math.abs(dx)))return cancelTurn()
  if(Math.abs(dx)>Math.max(8,1.5*Math.abs(dy)))spread.value?.slide(dx)
}
function finishTurn(e:TouchEvent){
  try{completeTurn(e)}finally{cancelTurn()}
}
function completeTurn(e:TouchEvent){
  const start=turnStart,t=e.changedTouches[0]
  turnStart=undefined
  if(!start||!readable||e.touches.length||!canTurn())return
  if(performance.now()-start.time>620){
    suppressTapUntil=performance.now()+420
    return
  }
  const dx=t.clientX-start.x,dy=t.clientY-start.y
  // WebKit and Chromium may suppress the synthetic click after a drag.
  // Resolve taps on touchend and consume only this gesture's emulated click.
  if(paged.value&&Math.hypot(dx,dy)<10){
    if(e.cancelable)e.preventDefault()
    suppressTapUntil=performance.now()+360
    activateAt(t.clientX)
    return
  }
  if(Math.abs(dx)<Math.max(42,1.5*Math.abs(dy)))return
  suppressTapUntil=performance.now()+420
  const delta=dx<0?1:-1
  if(paged.value)return turnPage(delta)
  if(delta>0&&infiniteLoading.value)return pageForward(fastPageScrollDuration)
  if(delta>0&&window.scrollY>=scrollEnd()-2)return toNextChapter()
  if(delta<0&&window.scrollY<2)return toPreChapter()
  if(!cancelLockedAnimation)jumpWithKeyboardLock((viewportHeight()-84)*delta,fastPageScrollDuration)
}
const finishJump = () => {
  cancelLockedAnimation = undefined
  if (queuedPageDuration !== undefined) {
    const duration = queuedPageDuration
    queuedPageDuration = undefined
    pageForward(duration)
  }
}

const jumpWithKeyboardLock = (target: number | HTMLElement, duration = 1000) => {
  cancelLockedAnimation = jump(target, { duration: getScrollDuration(duration), callback: finishJump })
}

// 监听方向键
const handleKeyPress = (event: KeyboardEvent) => {
  const isChapterKey = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
  if (paged.value || !canTurn() || (cancelLockedAnimation && !isChapterKey)) return
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    pauseAutoPage()
  }
  switch (event.key) {
    case 'ArrowLeft':
      event.stopPropagation()
      event.preventDefault()
      toPreChapter()
      break
    case 'ArrowRight':
      event.stopPropagation()
      event.preventDefault()
      toNextChapter()
      break
    case 'ArrowUp':
      event.stopPropagation()
      event.preventDefault()
      if (document.documentElement.scrollTop === 0) {
        ElMessage.warning('已到达页面顶部')
      } else {
        jumpWithKeyboardLock(100 - viewportHeight(), store.config.jumpDuration)
      }
      break
    case 'ArrowDown':
      if (infiniteLoading.value) break
      event.stopPropagation()
      event.preventDefault()
      if (
        document.documentElement.clientHeight +
          document.documentElement.scrollTop ===
        document.documentElement.scrollHeight
      ) {
        ElMessage.warning('已到达页面底部')
      } else {
        jumpWithKeyboardLock(viewportHeight() - 100, store.config.jumpDuration)
      }
      break
  }
}

const onReaderKeyDown = (event: KeyboardEvent) => {
  if (bookshelfConfirmation) return
  const { key, target } = event
  if(paged.value){
    if(!readable||!canTurn()||event.defaultPrevented||event.isComposing||event.altKey||event.metaKey||
      event.ctrlKey||(event.shiftKey&&key!==' ')||target instanceof Element && target.closest(
      'input,textarea,[contenteditable],select,button,a[href],[role="button"]'))return
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown',' ','Home','End'].includes(key))return
    event.preventDefault()
    if(event.repeat)return
    if(key==='Home'||key==='End')return jumpFromToolbar(key==='End')
    turnPage(['ArrowLeft','ArrowUp','PageUp'].includes(key)||event.shiftKey?-1:1)
    return
  }
  const isForwardKey = key === ' ' || key === 'PageDown' || key === 'ArrowDown'
  if (
    infiniteLoading.value && isForwardKey && showContent.value && !leavingReader &&
    !event.defaultPrevented && !event.shiftKey && !event.ctrlKey && !event.altKey &&
    !event.metaKey && !event.isComposing && !popCataVisible.value && !readSettingsVisible.value &&
    !(target instanceof Element && target.closest(
      'button, input, select, textarea, a[href], summary, [contenteditable], [tabindex], [role="button"]',
    ))
  ) {
    event.preventDefault()
    if (pendingPage || (event.repeat && (key !== 'PageDown' || cancelLockedAnimation))) return
    const duration = key === 'ArrowDown' ? store.config.jumpDuration : fastPageScrollDuration
    if (!cancelLockedAnimation) pageForward(duration)
    else queuedPageDuration = duration
    return
  }

  if (key === 'ArrowUp' || (key === 'ArrowDown' && !infiniteLoading.value)) {
    event.preventDefault()
    event.stopPropagation()
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'].includes(key) ||
      (key === ' ' && event.shiftKey)) {
    cancelPendingPage()
  }
}

onMounted(async () => {
  await store.loadWebConfig()
  if (leavingReader) return
  if (store.config.autoPage) startAutoPage()
  window.addEventListener('scroll', onReaderScroll, { passive: true })
  window.addEventListener('wheel', onUserScrollInput, { passive: true })
  window.addEventListener('touchstart', onUserScrollInput, { passive: true })
  window.addEventListener('touchmove', onUserScrollInput, { passive: true })
  window.addEventListener('pointerdown', cancelPendingPage, { passive: true })
  //获取书籍数据
  const bookUrl = sessionStorage.getItem('bookUrl')
  const row=live(bookUrl||'')
  if(!row)return toShelf()
  activeBook.value=row.id
  const name = row.name
  const author = row.author||''
  let chapterIndex = row.chapter||0
  const chapterPos=row.position||0
  const isSeachBook = sessionStorage.getItem('isSeachBook') === 'true'
  if (isNullOrBlank(bookUrl) || isNullOrBlank(name) || author === null) {
    ElMessage.warning('书籍信息为空，即将自动返回书架页面...')
    return setTimeout(toShelf, 500)
  }
  const book: typeof store.readingBook = {
    // @ts-expect-error: bookUrl name author is NON_Blank string here
    bookUrl,
    name,
    author,
    chapterIndex,
    chapterPos,
    isSeachBook,
  }
  onResize()
  window.addEventListener('resize', onResize)
  loadingWrapper(
    store.loadWebCatalog(book).then(chapters => {
      if (leavingReader) return
      if(row.title && chapters[chapterIndex]?.title!==row.title){
        const match=chapters.findIndex(c=>c.title===row.title)
        if(match>=0)chapterIndex=match
      }
      if(!chapters[chapterIndex]){ElMessage.warning('目录有变化，请重新选章');chapterIndex=0}
      book.chapterIndex=chapterIndex
      store.setReadingBook(book)
      getContent(chapterIndex, chapterPos)
      window.addEventListener('keyup', handleKeyPress)
      window.addEventListener('keydown', onReaderKeyDown)
      // 兼容Safari < 14
      document.addEventListener('visibilitychange', onVisibilityChange)
      //第二次点击同一本书 页面标题不会变化
      document.title = '...'
      document.title = (name as string) + ' | ' + chapters[chapterIndex].title
    }).catch(()=>{showToolBar.value=true;noPoint.value=false}),
  )
  initXboxGamepad({
    onScrollInput: () => {
      if (leavingReader) return
      cancelLockedJump()
      onUserScrollInput()
    },
    onToggleCatalog: () => {
      popCataVisible.value = !popCataVisible.value
    },
  })
})

function resume(){
  const row=live(activeBook.value)
  if(!row)return toShelf()
  getContent(row.chapter||0,row.position||0)
}
window.addEventListener('legado-resume',resume)
onUnmounted(() => {
  clearTimeout(trackScroll)
  window.removeEventListener('legado-resume',resume)
  cancelChapterTurn()
  pageFetch?.abort()
  if(readable&&!locked()&&live(activeBook.value))store.saveBookProgress()
  activeBook.value=''
  flush()
  leavingReader = true
  cancelLockedJump()
  resetContinuation()
  window.removeEventListener('keyup', handleKeyPress)
  window.removeEventListener('keydown', onReaderKeyDown)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('scroll', onReaderScroll)
  window.removeEventListener('wheel', onUserScrollInput)
  window.removeEventListener('touchstart', onUserScrollInput)
  window.removeEventListener('touchmove', onUserScrollInput)
  window.removeEventListener('pointerdown', cancelPendingPage)
  // 兼容Safari < 14
  document.removeEventListener('visibilitychange', onVisibilityChange)
  stopAutoPage()
  if (autoPageResumeTimer) {
    window.clearTimeout(autoPageResumeTimer)
    autoPageResumeTimer = undefined
  }
  readSettingsVisible.value = false
  popCataVisible.value = false
})

const addToBookShelfConfirm = async () => {
  const book = store.readingBook
  try {
    await ElMessageBox.confirm(`是否将《${book.name}》放入书架？`, '放入书架', {
      confirmButtonText: '确认',
      cancelButtonText: '否',
      type: 'info',
      /*
        ElMessageBox.confirm默认在触发hashChange事件时自动关闭
        按下物理返回键时触发hashChange事件
        使用router.push("/")则不会触发hashChange事件
        */
      closeOnHashChange: false,
    })
    isSeachBook.value = false
  } catch {
    const { data } = await API.deleteBook(book)
    if (!data.isSuccess) {
      ElMessage.error(data.errorMsg)
      return false
    }
  }
  sessionStorage.removeItem('isSeachBook')
  return true
}

onBeforeRouteLeave(() => {
  if (isSeachBook.value !== true) return
  cancelPendingPage()
  bookshelfConfirmation ??= addToBookShelfConfirm()
    .catch(() => false)
    .finally(() => (bookshelfConfirmation = undefined))
  return bookshelfConfirmation
})
</script>

<style lang="scss" scoped>
:deep(.pop-setting) {
  margin-left: 68px;
  top: 0;
}

:deep(.pop-cata) {
  margin-left: 10px;
}

.chapter-wrapper {
  padding: 0 4%;

  overflow-x: hidden;

  :deep(.no-point) {
    pointer-events: none;
  }

  .tool-bar {
    position: fixed;
    top: 0;
    left: 50%;
    z-index: 100;

    .tools {
      display: flex;
      flex-direction: column;

      .tool-icon {
        font-size: 18px;
        width: 58px;
        height: 48px;
        text-align: center;
        padding-top: 12px;
        cursor: pointer;
        outline: none;

        .iconfont {
          font-family: iconfont;
          width: 16px;
          height: 16px;
          font-size: 16px;
          margin: 0 auto 6px;
        }

        .icon-text {
          font-size: 12px;
        }
      }
    }
  }

  .read-bar {
    position: fixed;
    bottom: 0;
    right: 50%;
    z-index: 100;

    .tools {
      display: flex;
      flex-direction: column;

      .tool-icon {
        font-size: 18px;
        width: 42px;
        height: 31px;
        padding-top: 12px;
        text-align: center;
        align-items: center;
        cursor: pointer;
        outline: none;
        margin-top: -1px;

        .iconfont {
          font-family: iconfont;
          width: 16px;
          height: 16px;
          font-size: 16px;
          margin: 0 auto 6px;
        }
      }
    }
  }

  .chapter {
    font-family: 'Microsoft YaHei', PingFangSC-Regular, HelveticaNeue-Light,
      'Helvetica Neue Light', sans-serif;
    text-align: left;
    padding: 0 65px;
    min-height: 100vh;
    min-height: var(--reader-height,100dvh);
    width: 670px;
    margin: 0 auto;

    .content {
      font-size: 18px;
      line-height: 1.8;
      font-family: 'Microsoft YaHei', PingFangSC-Regular, HelveticaNeue-Light,
        'Helvetica Neue Light', sans-serif;

      .top-bar {height:calc(64px + env(safe-area-inset-top))}
      .bottom-bar {height:calc(64px + env(safe-area-inset-bottom))}

      .chapter-retry {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 16px;
      }
    }
  }
}

.day {
  :deep(.popup) {
    box-shadow:
      0 2px 4px rgba(0, 0, 0, 0.12),
      0 0 6px rgba(0, 0, 0, 0.04);
  }

  :deep(.tool-icon) {
    border: 1px solid rgba(0, 0, 0, 0.1);
    margin-top: -1px;
    color: #000;

    .icon-text {
      color: rgba(0, 0, 0, 0.4);
    }
  }

  :deep(.chapter) {
    border: 1px solid #d8d8d8;
    color: #262626;
  }
}

.night {
  :deep(.popup) {
    box-shadow:
      0 2px 4px rgba(0, 0, 0, 0.48),
      0 0 6px rgba(0, 0, 0, 0.16);
  }

  :deep(.tool-icon) {
    border: 1px solid #444;
    margin-top: -1px;
    color: #666;

    .icon-text {
      color: #666;
    }
  }

  :deep(.chapter) {
    border: 1px solid #444;
    color: #666;
  }

  :deep(.popper__arrow) {
    background: #666;
  }
}

@media (max-width: 820px), (max-height:550px) {
  .chapter-wrapper {
    padding: 0;

    .tool-bar {
      left: 0;
      width: 100vw;
      margin-left: 0 !important;

      .tools {
        flex-direction: row;
        justify-content: space-between;

        .tool-icon {
          border: none;
        }
      }
    }

    .read-bar {
      right: 0;
      width: 100vw;
      margin-right: 0 !important;

      .tools {
        flex-direction: row;
        justify-content: space-between;
        padding: 0 15px;

        .tool-icon {
          border: none;
          width: auto;

          .iconfont {
            display: inline-block;
          }
        }
      }
    }

    .chapter {
      width: 100vw !important;
      padding: 0 max(20px,env(safe-area-inset-right)) 0 max(20px,env(safe-area-inset-left));
      box-sizing: border-box;
    }
  }
}
.mark-line{display:flex;justify-content:space-between;margin:12px 0}
.mark-line button:first-child{white-space:normal;text-align:left}
@media (max-width:820px), (max-height:550px) {
  .chapter-wrapper .tool-bar, .chapter-wrapper .read-bar {
    box-sizing:border-box;
    padding-inline:env(safe-area-inset-left,0px) env(safe-area-inset-right,0px);
  }
  .chapter-wrapper .tool-bar .tools .tool-icon {flex:1; min-width:0; font-size:12px}
}
.night .fullscreen-toggle:deep(.icon-text) {color:#bbb}
.chapter-wrapper.paged {
  height:var(--reader-height,100dvh);
  overflow:hidden;
  padding-inline:0;
  .chapter {
    min-height:0;
    height:100%;
    border-block:none;
    touch-action:pan-y pinch-zoom;
    overscroll-behavior-x:contain;
    -webkit-tap-highlight-color:transparent;
  }
  .changing{
    position:fixed;left:50%;bottom:calc(34px + env(safe-area-inset-bottom,0px));
    transform:translateX(-50%);padding:6px 12px;border-radius:16px;
    background:rgba(20,20,20,.78);color:white;font-size:13px;
  }
}
.night.paged :deep(.leaves){color:#bbb}
</style>

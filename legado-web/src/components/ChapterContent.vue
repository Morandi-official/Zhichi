<template>
  <div class="title" data-chapterpos="0" ref="titleRef">{{ title }}</div>
  <div
    v-for="(para, index) in contents"
    :key="index"
    ref="paragraphRef"
    :data-chapterpos="para.start"
  >
    <div class="paragraph-text" :style="{fontFamily,fontSize}">{{para.html}}</div>
  </div>
</template>

<script setup lang="ts">
import { isLegadoUrl } from '@/utils/utils'
import type { ReaderWebParagraph } from '@api'
import { paragraphAtPosition, scrollToOffset } from '@/utils/chapterProgress'
import jump from '@/plugins/jump'
import type { webReadConfig } from '@/web'

const store = useBookStore()
const readWidth = computed(() => store.config.readWidth)
const bookUrl = computed(() => store.readingBook.bookUrl)

const props = defineProps<{
  chapterIndex: number
  contents: ReaderWebParagraph[]
  title: string
  spacing: webReadConfig['spacing']
  fontFamily: string
  fontSize: string
}>()

const titleRef = ref<HTMLElement>()
const paragraphRef = ref<HTMLElement[]>([])
const scrollToReadedLength = (length: number) => {
  if (length === 0) return
  const paragraphIndex = paragraphAtPosition(props.contents, length)
  if (paragraphIndex === -1) return
  nextTick(() => {
    const row=paragraphRef.value?.[paragraphIndex]
    if(!row?.isConnected||scrollToOffset(row,length))return
    jump(row, {
      duration: 0,
    })
  })
}
defineExpose({
  scrollToReadedLength,
})
let intersectionObserver: IntersectionObserver | null = null
const emit = defineEmits(['readedLengthChange'])
let observedWidth = 0
let observedHeight = 0
let updateTimer = 0
const staleViewport = () => observedWidth !== window.innerWidth || observedHeight !== window.innerHeight
function observeReadingLine() {
  observedWidth = window.innerWidth
  observedHeight = window.innerHeight
  intersectionObserver?.disconnect()
  intersectionObserver = new IntersectionObserver(
    (entries, observer) => {
      if (observer !== intersectionObserver || staleViewport()) return
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          emit(
            'readedLengthChange',
            props.chapterIndex,
            parseInt((target as HTMLElement).dataset.chapterpos as string),
            target,
          )
        }
      }
    },
    {
      rootMargin: `0px 0px -${window.innerHeight - 24}px 0px`,
    },
  )
  intersectionObserver.observe(titleRef.value!)
  paragraphRef.value!.forEach(element => {
    intersectionObserver!.observe(element)
  })
}
// The top reading strip must remain 24px high after rotating or resizing.
// Coalesce mobile address-bar animation events before rebuilding observers.
function resizeLine() {
  clearTimeout(updateTimer)
  if (staleViewport()) {
    updateTimer = window.setTimeout(observeReadingLine, 120)
  }
}
onMounted(() => {
  observeReadingLine()
  window.addEventListener('resize', resizeLine)
})
onUnmounted(() => {
  clearTimeout(updateTimer)
  window.removeEventListener('resize', resizeLine)
  intersectionObserver?.disconnect()
  intersectionObserver = null
})
</script>

<style lang="scss" scoped>
.title {
  margin-bottom: 57px;
  font:
    24px / 32px PingFangSC-Regular,
    HelveticaNeue-Light,
    'Helvetica Neue Light',
    'Microsoft YaHei',
    sans-serif;
}

.paragraph-text {
  display: block;
  word-wrap: break-word;
  /*   word-break: break-all; */
  letter-spacing: calc(v-bind('props.spacing.letter') * 1em);
  line-height: calc(1 + v-bind('props.spacing.line'));
  margin: calc(v-bind('props.spacing.paragraph') * 1em) 0;

  :deep(img) {
    height: 1em;
  }
}

.full {
  display: block;
  width: 100%;
}
</style>

<template>
  <div :class="{ 'index-wrapper': true, expanded, night: isNight, day: !isNight }">
    <div class="navigation-wrapper">
      <div class="navigation-title-wrapper">
        <div class="navigation-title">阅读</div>
        <FullscreenToggle />
        <div class="navigation-sub-title">清风不识字，何故乱翻书</div>
      </div>
      <div class="search-wrapper">
        <el-input
          placeholder="搜索书籍，在线书籍自动加入书架" clearable maxlength="80" enterkeyhint="search"
          v-model="searchWord"
          class="search-input"
          :prefix-icon="SearchIcon"
          @keyup.enter="searchBook"
        >
          <template #suffix><el-button link type="primary" @click="searchBook">搜索</el-button></template>
        </el-input>
      </div>
      <div class="bottom-wrapper">
        <div class="recent-wrapper">
          <div class="recent-title">最近阅读</div>
          <div class="reading-recent">
            <el-tag
              :type="
                readingRecent.name == '尚无阅读记录' ? 'warning' : 'primary'
              "
              class="recent-book"
              size="large"
              @click="
                toDetail(
                  readingRecent.bookUrl,
                  readingRecent.name,
                  readingRecent.author,
                  readingRecent.chapterIndex,
                  readingRecent.chapterPos,
                  readingRecent.isSeachBook,
                  true,
                )
              "
              :class="{ 'no-point': readingRecent.bookUrl == '' }"
            >
              {{ readingRecent.name }}
            </el-tag>
          </div>
        </div>
        <div class="setting-wrapper">
          <div class="setting-title">基本设定</div>
          <div class="setting-item"><PersonalSources @change="searchBook" /></div>
        </div>
      </div>
      <div class="sync-row">
        <el-button text size="small" @click="pull(true)">{{status}}</el-button>
        <el-button text size="small" id="logout" @click="leave">退出登录</el-button>
      </div>
      <small v-if="session.nativeSkipped">{{session.nativeSkipped}} 条安卓记录暂不可用</small>
    </div>
    <div class="shelf-wrapper" ref="shelfWrapper">
      <div v-if="isSearching" class="search-more">
        <span v-if="!searchInfo.total">当前没有启用的书源，请点「书源」选择</span>
        <span v-else aria-live="polite" role="status">
          {{searchInfo.loading?'正在搜索':'已查'}} {{searchInfo.done}} / {{searchInfo.total}} 个书源
          <template v-if="books.length"> · {{books.length}} 条结果</template>
          <template v-if="searchInfo.failed"> · {{searchInfo.failed}} 个暂不可用</template>
        </span>
        <el-button link @click="searchWord=''">返回书架</el-button>
      </div>
      <div v-if="searchInfo.loading && !books.length" class="loading-text">正在搜索…</div>
      <el-empty v-if="!books.length && !searchInfo.loading" :description="!searchWord?'书架是空的，搜索书名开始阅读':isSearching && searchInfo.failed && searchInfo.failed===searchInfo.total?'书源暂时无法访问，请稍后重试':'没有匹配的书籍'" />
      <book-items
        :books="books"
        @pointerdown.capture="holdList"
        @bookClick="handleBookClick" @remove="remove"
        :isSearch="isSearching"
      ></book-items>
    </div>
  </div>
</template>

<script setup lang="ts">
import '@/assets/bookshelf.css'
import '@/assets/fonts/shelffont.css'
import { useBookStore } from '@/store'
import { useEventListener } from '@vueuse/core'
import { titleQuery, titleRank } from '@/utils/titleRank'

import { expanded } from '@/hooks/fullscreen'
import { useLoading } from '@/hooks/loading'
import { Search as SearchIcon } from '@element-plus/icons-vue'
import API,{cancelSearch,searchInfo,searchSources} from '@api'
import {session,status,shelfVersion,source,pull,leave,live} from '@/api/session'
import type {Book,SeachBook} from '@/book'
const store = useBookStore()
const isNight = computed(() => store.isNight)

const readingRecent = ref<typeof store.readingBook>({
  name: '尚无阅读记录',
  author: '',
  bookUrl: '',
  chapterIndex: 0,
  chapterPos: 0,
  isSeachBook: false,
})

const shelfWrapper = ref<HTMLElement>()
//const shelfWrapper = useTemplateRef<HTMLElement>("shelfWrapper")
const { closeLoading, loadingWrapper } = useLoading(
  shelfWrapper,
  '正在获取书籍信息',
)

// 书架书籍和在线书籍搜索
const books = shallowRef<Array<Book | SeachBook>>([])
const shelf = computed(() => store.shelf)
const searchWord = ref('')
const isSearching = ref(false)
watchEffect(() => {
  if (isSearching.value && searchWord.value != '') return
  isSearching.value = false
  books.value = []
  if (searchWord.value == '') {
    books.value = shelf.value
    return
  }
  books.value = shelf.value.filter(book => {
    return (
      book.name.includes(searchWord.value) ||
      book.author.includes(searchWord.value)
    )
  })
})
// BookItems owns the scroll container. Keep the first visible card anchored
// when a later exact result moves above it, including browsers without native
// scroll anchoring. At the top, let new exact matches appear immediately.
const resultList = () => shelfWrapper.value?.querySelector<HTMLElement>('.books-wrapper')
let pressing = false
let pending: (() => Array<Book | SeachBook>) | undefined
let frame = 0
function holdList(event: PointerEvent) {
  if (isSearching.value && event.isPrimary) pressing = true
}
function scheduleList() {
  if (pressing || frame || !pending) return
  frame = requestAnimationFrame(() => {
    frame = 0
    if (pressing || !pending) return
    const list = resultList()
    let anchor: HTMLElement | undefined
    if (list && list.scrollTop > 0) {
      const top = list.getBoundingClientRect().top
      anchor = Array.from(list.querySelectorAll<HTMLElement>('.book'))
        .find(card => card.getBoundingClientRect().bottom > top)
    }
    const before = anchor?.getBoundingClientRect().top
    books.value = pending()
    pending = undefined
    if (list && anchor && before !== undefined) {
      const card = anchor
      nextTick(() => {
        if (card.isConnected) list.scrollTop += card.getBoundingClientRect().top - before
      })
    }
  })
}
// Avoid moving a title between pointerdown and the corresponding click.
useEventListener(window, ['pointerup', 'pointercancel', 'blur'], () => {
  pressing = false
  scheduleList()
}, {capture:true})
function stopSearch(){
  cancelSearch()
  pending = undefined
  if (frame) cancelAnimationFrame(frame)
  frame = 0
}
watch(searchWord,()=>{stopSearch();isSearching.value=false;closeLoading()},{flush:'sync'})
// Session refreshes also update provider metadata when the shelf revision
// did not change. Discard the previous result list and pending requests,
// without silently sending an old search term to newly imported providers.
watch(()=>searchSources.value.join(','),plan=>{
  if(!isSearching.value||plan===searchInfo.value.plan)return
  stopSearch()
  isSearching.value=false
  store.clearSearchBooks()
  ElMessage.info('书源已更新，请重新搜索')
})
onBeforeUnmount(stopSearch)
function searchBook(){
  const key=titleQuery(searchWord.value)
  if(!key)return
  stopSearch()
  books.value=[]
  store.clearSearchBooks()
  const list=resultList()
  if(list)list.scrollTop=0
  isSearching.value=true
  const ranked=titleRank<Book | SeachBook>(key)
  const saved=new Map(store.shelf.map(book=>[book.bookUrl,book]))
  API.search(key,rows=>{
    ranked.append(rows.map(b=>saved.get(b.bookUrl)||b))
    if (!books.value.length && !pressing) {
      books.value=ranked.snapshot()
      return
    }
    pending=ranked.snapshot
    scheduleList()
  })
}
async function remove(book:Book){
  const yes=await ElMessageBox.confirm('从书架中移除《'+book.name+'》及其书签？','移出书架',{confirmButtonText:'移除',cancelButtonText:'取消'}).then(()=>true,()=>false)
  if(yes){await API.deleteBook(book);await store.loadBookShelf()}
}
const router = useRouter()
const handleBookClick = async (book: SeachBook | Book) => {
  // 判断是否为 searchBook
  const isSeachBook = 'respondTime' in book && !live(book.bookUrl)
  if (isSeachBook) {
    try{await API.saveBook(book)}catch(e){ElMessage.error((e as Error).message);return}
  }
  const {
    bookUrl,
    name,
    author,
    // @ts-expect-error: descruct with default value
    durChapterIndex = 0,
    // @ts-expect-error: descruct with default value
    durChapterPos = 0,
  } = book

  toDetail(bookUrl, name, author, durChapterIndex, durChapterPos, isSeachBook)
}
const toDetail = (
  bookUrl: string,
  bookName: string,
  bookAuthor: string,
  chapterIndex: number,
  chapterPos: number,
  isSeachBook: boolean | undefined = false,
  fromReadRecentClick = false,
) => {
  if (bookName === '尚无阅读记录') return
  // 最近书籍不再书架上 自动搜索
  if (
    fromReadRecentClick &&
    shelf.value.every(book => book.bookUrl !== bookUrl)
  ) {
    searchWord.value = bookName
    searchBook()
    return
  }
  sessionStorage.setItem('bookUrl', bookUrl)
  sessionStorage.setItem('bookName', bookName)
  sessionStorage.setItem('bookAuthor', bookAuthor)
  sessionStorage.setItem('chapterIndex', String(chapterIndex))
  sessionStorage.setItem('chapterPos', String(chapterPos))
  sessionStorage.setItem('isSeachBook', String(isSeachBook))
  readingRecent.value = {
    name: bookName,
    author: bookAuthor,
    bookUrl,
    chapterIndex,
    chapterPos,
    isSeachBook,
  }

  router.push({
    path: '/chapter',
  })
}

watch(shelf,()=>{
  const first=shelf.value.find(b=>b.durChapterTitle)
  readingRecent.value={bookUrl:first?.bookUrl||'',name:first?.name||'尚无阅读记录',author:first?.author||'',chapterIndex:first?.durChapterIndex||0,chapterPos:first?.durChapterPos||0}
},{immediate:true})
watch(shelfVersion,()=>store.loadBookShelf())
onMounted(async()=>{
  await store.loadWebConfig()
  await loadingWrapper(store.loadBookShelf())
})
</script>

<style lang="scss" scoped>
.index-wrapper {
  height: 100%;
  width: 100%;
  display: flex;
  flex-direction: row;

  .navigation-wrapper {
    width: 260px;
    min-width: 260px;
    padding: max(48px,env(safe-area-inset-top)) 36px max(24px,env(safe-area-inset-bottom)) max(36px,env(safe-area-inset-left));
    overflow-y:auto;
    .navigation-title-wrapper {
      display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap;
    }
    background-color: #f7f7f7;

    .navigation-title {
      font-size: 24px;
      font-weight: 500;
      font-family: FZZCYSK;
    }

    .navigation-sub-title {
      font-size: 16px;
      font-weight: 300;
      font-family: FZZCYSK;
      margin-top: 8px;
      flex:0 0 100%;
      color: #b1b1b1;
    }

    .search-wrapper {
      .search-input {
        border-radius: 50%;
        margin-top: 24px;

        :deep(.el-input__wrapper) {
          border-radius: 50px;
          border-color: #e3e3e3;
        }
      }
    }

    .bottom-wrapper {
      display: flex;
      flex-direction: column;
    }

    .recent-wrapper {
      margin-top: 36px;

      .recent-title {
        font-size: 14px;
        color: #b1b1b1;
        font-family: FZZCYSK;
      }

      .reading-recent {
        margin: 18px 0;

        .recent-book {
          font-size: 10px;
          /*           // font-weight: 400;
          // margin: 12px 0;
          // font-weight: 500;
          // color: #6B7C87; */
          cursor: pointer;
          /*           // padding: 6px 18px; */
        }
      }
    }

    .setting-wrapper {
      margin-top: 36px;

      .setting-title {
        font-size: 14px;
        color: #b1b1b1;
        font-family: FZZCYSK;
      }

      .no-point {
        pointer-events: none;
      }

      .setting-connect {
        font-size: 8px;
        margin-top: 16px;
        /*         // color: #6B7C87; */
        cursor: pointer;
      }
    }

    .bottom-icons {
      position: fixed;
      bottom: 0;
      height: 120px;
      width: 260px;
      align-items: center;
      display: flex;
      flex-direction: row;
    }
  }

  .shelf-wrapper {
    padding: max(48px,env(safe-area-inset-top)) max(48px,env(safe-area-inset-right)) max(48px,env(safe-area-inset-bottom)) 48px;
    min-height: 0;
    min-width: 0;
    width: 100%;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    overflow: hidden;
  }
}

@media (max-width: 750px) and (min-height:551px), (max-width: 559px) {
  .index-wrapper {
    overflow-x: hidden;
    flex-direction: column;

    .navigation-wrapper {
      padding: calc(8px + env(safe-area-inset-top)) 18px 8px;
      max-height: 65%;
      flex-shrink:0;
      box-sizing: border-box;
      width: 100%;

      .navigation-title-wrapper {
        white-space: nowrap;
        display: flex;
        justify-content: space-between;
        align-items:center;
        .navigation-sub-title {
          flex:1; text-align:center; order:1; margin:0; font-size:14px;
        }
        .fullscreen-toggle {order:2}
        .navigation-title {order:0}

      }

      .bottom-wrapper {
        flex-direction: row;

        > * {
          flex-grow: 1;
          margin-top: 18px;

          .reading-recent,
          .setting-item {
            margin-bottom: 0px;
          }
        }
      }

      .bottom-icons {
        display: none;
      }
    }

    .shelf-wrapper {
      padding: 0 0 env(safe-area-inset-bottom);
      flex-grow: 1;

      :deep(.el-loading-spinner) {
        display: none;
      }
    }
  }
}

.night {
  .navigation-wrapper {
    background-color: #454545;

    .navigation-title {
      color: #aeaeae;
    }

    .search-wrapper {
      .search-input {
        .el-input__wrapper {
          background-color: #454545;
        }

        .el-input__inner {
          color: #b1b1b1;
        }
      }
    }
  }

  :deep(.shelf-wrapper) {
    background-color: #161819;
  }
}
.loading-text{text-align:center;margin-block:18px;color:#969ba3;font-size:14px}
.setting-item,.sync-row,.search-more{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:12px 0 0}
.sync-row :deep(.el-button){margin:0;padding-inline:4px}
.search-more{justify-content:center;gap:12px;font-size:13px;margin:10px}
.recent-book{max-width:100%;cursor:pointer}
.recent-book :deep(.el-tag__content){white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.night .fullscreen-toggle{color:#ddd}
.index-wrapper.expanded .navigation-wrapper {
  .navigation-sub-title {display:none}
  .search-input {margin-top:8px}
}
@media(max-width:360px){
  .navigation-sub-title {display:none}
}
@media(max-height:550px) and (min-width:560px), (min-width:751px) and (max-width:928px){
  .index-wrapper {
    .navigation-wrapper {
      width:clamp(192px,30%,240px); min-width:0; flex-shrink:0;
      padding: max(6px,env(safe-area-inset-top)) 12px max(8px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));
      .navigation-sub-title {display:none}
      .search-input,.setting-wrapper,.recent-wrapper,.reading-recent {margin:8px 0 0}
      .setting-item {margin-top:6px}
    }
    .shelf-wrapper {
      padding: max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) 8px;
    }
  }
}
@media(max-width:750px) and (min-height:551px), (max-width:559px){
 .setting-wrapper,.recent-wrapper{min-width:0;width:50%}
 .recent-wrapper{padding-right:12px}
 .setting-wrapper{text-align:right}
 .setting-item{justify-content:flex-end;margin-top:18px;min-height:32px}
 .sync-row{justify-content:space-between}
 .search-input :deep(input){font-size:16px}
}
</style>

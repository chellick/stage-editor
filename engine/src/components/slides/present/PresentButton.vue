<script setup lang="ts">
import {PopoverTrigger,PopoverPortal,PopoverContent} from 'reka-ui'
import {computed,onDeactivated,ref,useTemplateRef,watch} from 'vue'
import {resolveEditorProfile} from '@open-pencil/core'
import {slideRows,slideNumbers} from '@open-pencil/scene-graph/slides'
import {formatShortcut} from '@open-pencil/vue/editor/commands'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {useSlideThumbnails} from '@/app/editor/slides/thumbnails'
import {stageAction} from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'

const {compact=false}=defineProps<{compact?:boolean}>()
const store = useEditorStore()
const deck = computed(() => resolveEditorProfile(store.state).filmstrip)
const messages = useMessages('slides')
const tools = useMessages('showTools')
const t=useMessages('slidePopups')
const open=ref(false)
const {urls,want}=useSlideThumbnails(store,{width:320})
const popup=usePopoverUI({content:'flex w-[min(23rem,96vw)] overflow-hidden rounded-[0.8125rem] border-0 bg-panel p-0 text-2xs text-surface'})
const choices=useTemplateRef<HTMLButtonElement[]>('buttons')
const slides=useSceneComputed(()=>{
  if(!deck.value)return []
  const page=store.state.currentPageId
  const numbers=slideNumbers(store.graph,page)
  return slideRows(store.graph,page).flat().filter(s=>numbers.get(s.id))
})
const selected=computed(()=>{
  if(!open.value)return
  const id=store.state.focusedSlideId
  return slides.value.find(s=>id?id===s.id:store.state.selectedIds.has(s.id))??slides.value[0]
})
const thumb=computed(()=>selected.value?urls.value.get(selected.value.id):undefined)
watch(()=>selected.value?.id,(id,prev)=>{
  if(prev)want(prev,false)
  if(id)want(id,true)
})
const panels=computed(()=>[
  {id:'current',title:t.value.single,keys:formatShortcut('Mod+Alt+Enter'),hint:t.value.oneView,
    action:'present',aux:'present-all',auxName:messages.value.presentFromStart,auxID:'slides-present-start'},
  {id:'notes',title:t.value.notes,keys:formatShortcut('Mod+Alt+Shift+Enter'),hint:t.value.twoViews,
    action:'notes',aux:'rehearse',auxName:tools.value.rehearse,auxID:'slides-rehearse'}
])
function choose(action:string){
  open.value=false
  void stageAction(action)
}
function navigate(event:KeyboardEvent){
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return
  event.preventDefault()
  const i=choices.value?.indexOf(event.target as HTMLButtonElement)??0
  choices.value?.[i===0?1:0]?.focus()
}
onDeactivated(()=>{open.value=false})
</script>
<template>
  <AppPopoverRoot v-if="deck" v-model:open="open">
    <PopoverTrigger as-child>
      <IconButton :label="messages.present" data-test-id="slides-present" :class="compact?'size-8 rounded-md text-surface':''" :disabled="!slides.length">
        <icon-lucide-play v-if="compact" class="size-4"/>
        <icon-lucide-presentation v-else class="size-3.5"/>
      </IconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent side="bottom" align="end" :side-offset="8" :class="popup.content" :aria-label="t.preview"
        data-test-id="play-choices" @keydown="navigate" @close-auto-focus.prevent>
        <div v-for="panel in panels" :key="panel.id" class="relative min-w-0 flex-1">
          <button ref="buttons" type="button" class="flex h-[13.75rem] w-full flex-col border border-transparent p-4 text-start hover:bg-hover focus-visible:bg-hover focus-visible:outline-none"
            :data-test-id="'slides-present-'+panel.id" @click="choose(panel.action)">
            <strong class="block h-[1.375rem] w-full shrink-0 truncate text-[0.8125rem] leading-[1.375rem] font-[550]" :title="panel.title">{{panel.title}}</strong>
            <kbd class="block h-[1.375rem] shrink-0 font-sans text-[0.8125rem] leading-[1.375rem] text-muted/70">{{panel.keys}}</kbd>
            <span class="relative block h-[6.75rem] w-full shrink-0">
              <span class="absolute start-1 top-4 flex aspect-video w-[90%] items-center justify-center overflow-hidden rounded-[0.1875rem] bg-[#17181a] ring-1 ring-black/10">
                <img v-if="thumb" :src="thumb" alt="" class="size-full object-contain" draggable="false"/>
                <icon-lucide-play v-else class="size-5 text-white"/>
              </span>
              <span v-if="panel.id==='notes'" class="absolute start-[29%] top-10 flex aspect-[1.68] w-[72%] flex-col overflow-hidden rounded-[0.22rem] bg-[#252528] p-[0.25rem] shadow-lg ring-1 ring-black/10">
                <span class="flex h-2 items-start justify-between"><span class="h-[2px] w-4 rounded-full bg-white/70"/><span class="h-[2px] w-2 rounded-full bg-amber-500"/></span>
                <span class="grid min-h-0 flex-1 grid-cols-[3fr_2fr] gap-1">
                  <span class="flex items-center bg-black"><img v-if="thumb" :src="thumb" class="w-full" draggable="false" alt=""/></span>
                  <span class="flex flex-col gap-1 rounded-[1px] bg-white/5 px-1 py-1.5">
                    <span v-for="line in 5" :key="line" class="h-[2px] rounded-sm bg-white/40" :class="line===3?'w-2/3':line===5?'w-1/2':'w-full'"/>
                  </span>
                </span>
                <span class="mt-1 h-0.5 w-1/3 rounded-full bg-white/30"/>
              </span>
            </span>
            <span class="line-clamp-2 text-[0.6875rem] leading-4 text-muted" :title="panel.hint">{{panel.hint}}</span>
          </button>
          <IconButton class="absolute end-3 top-[2.25rem] size-6 rounded text-muted hover:text-surface"
            :label="panel.auxName" :data-test-id="panel.auxID" @click="choose(panel.aux)">
            <icon-lucide-skip-back v-if="panel.id==='current'" class="size-3.5"/>
            <icon-lucide-timer v-else class="size-3.5"/>
          </IconButton>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>

<script setup lang="ts">
import {useLocalStorage,useWindowSize} from '@vueuse/core'
import {PopoverTrigger,PopoverPortal,PopoverContent} from 'reka-ui'
import {computed,nextTick,ref,useTemplateRef,watch} from 'vue'
import type {SceneNode} from '@open-pencil/scene-graph'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {loadFont} from '@/app/editor/fonts'
import {mediaSlide} from '@/app/editor/slides/media/actions'
import {collections,templates,type Collection,type Design} from '@/app/editor/slides/templates/designs'
import {insertTemplates} from '@/app/editor/slides/templates/instantiate'
import {deckThemes,slideTheme} from '@/app/editor/slides/themes'
import {preset,themeLabel,type DeckTheme} from '@/app/editor/slides/themes/presets'
import {useSlideThumbnails} from '@/app/editor/slides/thumbnails'
import {stageHost} from '@/app/stage/host'
import {stageError} from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import {useInlineSide} from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'
import SlidesPanelThumbnail from './SlidesPanelThumbnail.vue'
import SavedTemplates from './templates/SavedTemplates.vue'
import SlidePreview from './templates/SlidePreview.vue'

const {slides,label,disabled,blankId,wide=false}=defineProps<{
  slides:SceneNode[];label:(slide:SceneNode)=>string;disabled:boolean;blankId?:string;wide?:boolean
}>()
const open=defineModel<boolean>('open',{default:false})
const store=useEditorStore()
const t=useMessages('gallery')
const themeNames=useMessages('slideTheme')
const messages=useMessages('slides')
const common=useMessages('common')
const side=useInlineSide('end')
const {width,height}=useWindowSize()
const {urls,want}=useSlideThumbnails(store,{width:384})
const saved=useTemplateRef<InstanceType<typeof SavedTemplates>>('saved')
function editSaved(){
  query.value=''
  void nextTick(()=>scroll.value?.scrollTo({top:0}))
}
function saveCurrent(){
  const target=mediaSlide(store)
  if(target)saved.value?.save(target,label(target))
}
const selected=ref('')
const query=ref('')
const favorites=useLocalStorage<string[]>('stage:favorite-templates',[])
const scroll=useTemplateRef<HTMLElement>('scroll')
const offset=ref(0)
const usingCurrent=ref(false)
const busy=ref(false)
const ui=usePopoverUI({content:'flex flex-col overflow-hidden rounded-xl bg-panel p-0 text-2xs text-surface'})
const barHeight=stageHost?38:0
const columns=computed(()=>Math.max(1,Math.min(4,Math.floor((width.value-450-20)/196))))
const size=computed(()=>Math.min(196*columns.value+16,width.value-32))
const rootStyle=computed(()=>({width:size.value+'px',height:(height.value-barHeight-24)+'px',maxHeight:'calc(100vh - '+(barHeight+24)+'px)'}))
const gridStyle=computed(()=>({gridTemplateColumns:'repeat('+columns.value+', minmax(0, 1fr))'}))
const editionGrid=computed(()=>({gridTemplateColumns:'repeat('+Math.min(3,columns.value)+', minmax(0, 1fr))'}))
function sectionGrid(section:string){
  if(section===t.value.layouts)return editionGrid.value
  if(section===t.value.basic||section===t.value.favorites)return gridStyle.value
  return columns.value===4?{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}:gridStyle.value
}
const current=useSceneComputed(()=>slideTheme(store.graph,mediaSlide(store)))
const known=useSceneComputed(()=>open.value?deckThemes(store):new Map<string,DeckTheme>())
const all=computed(()=>{
  void t.value
  void themeNames.value
  return collections()
})
const filter=computed(()=>query.value.trim().toLocaleLowerCase())
const match=(...values:string[])=>!filter.value||values.some(value=>value.toLocaleLowerCase().includes(filter.value))
const collection=computed(()=>all.value.find(c=>c.id===selected.value))
const activeTheme=computed(()=>{
  if(usingCurrent.value)return current.value
  const id=selected.value||'light'
  return known.value.get(id)??preset(id)
})
const layouts=computed(()=>{
  void t.value
  if(!collection.value)return []
  return templates(collection.value,activeTheme.value)
})
const matches=computed(()=>layouts.value.filter(d=>match(d.title,d.id)))
const groups=computed(()=>{
  if(!open.value||collection.value)return []
  const groups=new Map<string,Collection[]>()
  for(const entry of all.value){
    const group=t.value[entry.group]
    if(!match(entry.name,entry.title,entry.tag,group,entry.id))continue
    for(const category of favorites.value.includes(entry.id)?[t.value.favorites,group]:[group]){
      const list=groups.get(category)??[]
      list.push(entry)
      groups.set(category,list)
    }
  }
  return [...groups].sort(([a],[b])=>a===t.value.favorites?-1:b===t.value.favorites?1:0).map(([name,list])=>({name,list:list.map(entry=>{
    const theme=known.value.get(entry.id)??preset(entry.id)
    const designs=templates(entry,theme)
    return {entry,theme,preview:designs[0],count:designs.length}
  })}))
})
const local=computed(()=>open.value&&!blankId&&!collection.value?slides.filter(s=>match(label(s),s.name)):[])
function measure(event:PointerEvent){
  const button=event.currentTarget
  if(button instanceof HTMLElement)offset.value=barHeight+12-button.getBoundingClientRect().top
}
function browse(id:string){
  selected.value=id
  usingCurrent.value=false
  query.value=''
  void nextTick(()=>scroll.value?.scrollTo({top:0}))
}
function favorite(id:string){
  favorites.value=favorites.value.includes(id)?favorites.value.filter(s=>s!==id):[...favorites.value,id]
}
watch(open,value=>{
  if(!value)return
  const fallback=all.value.find(c=>c.id===current.value.id)?.id??'light'
  browse(blankId?fallback:'')
  if(blankId)usingCurrent.value=current.value.id!=='local'||!!current.value.collection
  if(!blankId)for(const item of all.value){
    const font=preset(item.id).styles[0]
    if(font.family!=='Inter')void loadFont(font.family,'Bold').catch(()=>undefined)
  }
},{immediate:true})
watch(query,()=>{scroll.value?.scrollTo({top:0})})
async function choose(designs:Design[]){
  if(disabled||busy.value||!designs.length)return
  busy.value=true
  try{
    if(await insertTemplates(store,designs,activeTheme.value,blankId))open.value=false
  }catch(error){stageError(error)}
  finally{busy.value=false}
}
function clone(id?:string){
  if(disabled||busy.value)return
  store.addSlide(undefined,id?{slideId:id}:undefined)
  open.value=false
}
const tile='group flex w-full flex-col gap-1.5 rounded-md text-start outline-none hover:text-accent focus-visible:text-accent'
const pic='border border-border group-hover:ring-2 group-hover:ring-[#ff5c16] group-focus-visible:ring-2 group-focus-visible:ring-[#ff5c16]'
</script>
<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverTrigger as-child @pointerdown="measure">
      <button
        v-if="blankId"
        type="button"
        class="flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 text-2xs font-medium whitespace-nowrap text-surface shadow-xs hover:bg-hover"
        data-test-id="deck-fill-blank"
        :disabled="disabled"
      >
        <icon-lucide-panels-top-left class="size-3.5" />{{ messages.layout
        }}<icon-lucide-chevron-down class="size-3 text-muted" />
      </button>
      <button
        v-else-if="wide"
        type="button"
        class="flex h-6 min-w-0 grow items-center justify-center gap-1.5 rounded-s-md border border-border bg-panel px-2 text-2xs font-[450] text-surface hover:bg-hover data-[state=open]:bg-hover"
        data-test-id="slides-templates"
        :disabled="disabled"
        :aria-label="messages.newSlide"
      >
        <span class="whitespace-nowrap">{{ messages.newSlide }}</span>
        <icon-lucide-chevron-down class="size-3 shrink-0 text-muted" />
      </button>
      <IconButton
        v-else
        :label="messages.templates"
        data-test-id="slides-templates"
        :disabled="disabled"
      >
        <icon-lucide-panels-top-left class="size-3.5" />
      </IconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent :side="side" :side-offset="blankId?8:wide?47:12" align="start" :align-offset="offset"
        :collision-padding="{top:barHeight+12,bottom:12,left:12,right:12}" :class="ui.content" :style="rootStyle" data-test-id="template-gallery"
        :aria-label="messages.templates" @close-auto-focus.prevent @open-auto-focus.prevent>
        <div class="flex h-[3.25rem] shrink-0 items-center gap-2 border-b border-border px-3">
          <IconButton v-if="collection" :label="t.back" class="size-6" data-test-id="gallery-back" @click="browse('')"><icon-lucide-arrow-left data-direction="reading" class="size-4"/></IconButton>
          <h3 class="min-w-0 truncate text-xs font-semibold">{{collection?.name??messages.templates}}</h3>
          <label class="ms-auto flex h-7 min-w-0 items-center gap-2 rounded-md bg-hover px-2 text-muted" :class="columns<=2?'max-w-[35%]':'max-w-52'">
            <icon-lucide-search class="size-3.5 shrink-0"/>
            <input v-model="query" data-test-id="gallery-search" class="min-w-0 flex-1 bg-transparent text-2xs text-surface"
              :placeholder="columns<=2?common.search:collection?t.searchLayouts:t.search" :aria-label="t.search"/>
          </label>
          <button v-if="collection" type="button" class="flex h-7 shrink-0 items-center gap-1 rounded-md bg-[#ff5c16] px-2 font-medium whitespace-nowrap text-white hover:bg-[#e34602] disabled:opacity-50"
            data-test-id="gallery-add-all" :title="t.addAll" :aria-label="t.addAll" :disabled="busy||disabled" @click="choose(layouts)">
            <icon-lucide-plus class="size-3.5"/><span v-if="columns>2">{{t.addAll}}</span><span v-else>{{layouts.length}}</span>
          </button>
          <IconButton v-else-if="!blankId" data-test-id="slides-add-from-picker" class="size-7" :label="messages.blankSlide" @click="clone()"><icon-lucide-plus class="size-4"/></IconButton>
          <IconButton v-if="!collection&&!blankId" data-test-id="save-template" class="size-7" :disabled="disabled||!slides.length" :label="t.save" @click="saveCurrent"><icon-lucide-bookmark-plus class="size-4"/></IconButton>
          <IconButton class="size-6" :label="common.close" @click="open=false"><icon-lucide-x class="size-3.5"/></IconButton>
        </div>
        <div ref="scroll" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          <template v-if="collection">
            <label v-if="collection.id!==current.id" class="flex h-10 items-center gap-2 text-muted">
              <input v-model="usingCurrent" type="checkbox" class="accent-[#ff5c16]"/>{{t.theme}} · {{themeLabel(current,themeNames)}}
            </label>
            <div class="grid gap-4 py-3" :style="gridStyle">
              <button v-for="design in matches" :key="design.id" type="button" :class="tile" :title="design.title" :aria-label="design.title"
                :disabled="busy||disabled" :data-layout="design.id" @click="choose([design])">
                <SlidePreview :class="pic" :theme="activeTheme" :design="design"/>
              </button>
            </div>
            <p v-if="!matches.length" class="p-6 text-center text-muted">{{t.empty}}</p>
          </template>
          <template v-else>
            <SavedTemplates ref="saved" :grid-style="gridStyle" :blank-id="blankId" :query="filter" :disabled="disabled||busy" @inserted="open=false" @editing="editSaved"/>
            <div class="grid gap-x-4" :class="columns===4?'grid-cols-2':'grid-cols-1'">
            <section v-for="group in groups" :key="group.name" class="mb-1.5" :class="{'col-span-full':group.name===t.layouts||group.name===t.basic||group.name===t.favorites}">
              <h4 class="flex h-11 items-center font-semibold">{{group.name}}</h4>
              <div class="grid gap-4" :style="sectionGrid(group.name)">
                <div v-for="{entry,theme,preview,count} in group.list" :key="entry.id" class="group/tile relative min-w-0">
                  <button type="button" :class="tile" :data-template="entry.id" :disabled="disabled" @click="browse(entry.id)">
                    <SlidePreview :theme="theme" :design="preview" :class="pic"/>
                    <span class="flex w-full items-center gap-2 text-2xs font-medium">
                      <span class="min-w-0 grow truncate">{{entry.name}}</span>
                      <span class="shrink-0 font-normal text-muted tabular-nums" :aria-label="t.layouts+' · '+count">{{count}}</span>
                    </span>
                  </button>
                  <IconButton class="absolute end-1.5 top-1.5 size-6 bg-panel shadow-sm opacity-0 group-hover/tile:opacity-100 focus-visible:opacity-100"
                    :class="favorites.includes(entry.id)?'opacity-100':''" :label="favorites.includes(entry.id)?t.unfavorite:t.favorite" @click="favorite(entry.id)">
                    <icon-lucide-star class="size-3.5" :class="favorites.includes(entry.id)?'fill-[#ffb024] text-[#ffb024]':''"/>
                  </IconButton>
                </div>
              </div>
            </section>
            </div>
            <section v-if="!blankId" class="mb-1">
              <h4 class="flex h-11 items-center gap-2 font-semibold">{{messages.fromDeck}}</h4>
              <div class="grid gap-4" :style="gridStyle">
                <div v-for="slide in local" :key="slide.id" class="group/source relative min-w-0">
                <button type="button" :data-template-slide="slide.id"
                  :class="tile" :disabled="disabled" @click="clone(slide.id)">
                  <SlidesPanelThumbnail :width="slide.width" :height="slide.height" :url="urls.get(slide.id)"
                    class="block aspect-video w-full overflow-hidden rounded-md border border-border group-hover:ring-2 group-hover:ring-[#ff5c16]" @visible="want(slide.id,$event)"/>
                  <span class="max-w-full truncate">{{label(slide)}}</span>
                </button>
                <IconButton class="absolute end-1.5 top-1.5 size-6 bg-panel shadow-sm opacity-0 group-hover/source:opacity-100 focus-visible:opacity-100" :label="t.new" @click="saved?.save(slide,label(slide))">
                  <icon-lucide-bookmark-plus class="size-3.5"/>
                </IconButton>
                </div>
              </div>
            </section>
            <p v-if="!groups.length&&!local.length&&!saved?.count" class="p-6 text-center text-muted">{{t.empty}}</p>
          </template>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>

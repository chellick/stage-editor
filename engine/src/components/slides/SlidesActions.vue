<script setup lang="ts">
import {useLocalStorage} from '@vueuse/core'
import {PopoverAnchor,PopoverTrigger,PopoverPortal,PopoverContent} from 'reka-ui'
import {computed,defineAsyncComponent,nextTick,onDeactivated,ref,useTemplateRef,watch} from 'vue'

import {useMessages} from '@open-pencil/vue/i18n'
import type {CommandPaletteItem} from '@open-pencil/vue/primitives/CommandPalette'

import {useEditorStore} from '@/app/editor/active-store'
import {useSlideCommands} from '@/app/editor/slides/commands/model'
import {texKeywords} from '@/app/editor/slides/graphics/tools'
import {LIVE_KINDS,initialInteraction,setInteraction,type LiveKind} from '@/app/editor/slides/live'
import {useAppMenu} from '@/app/shell/menu/app-menu'
import {toast} from '@/app/shell/ui'
import {onStageCommand,stageAction} from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'
import SlidesPlugins from './plugins/SlidesPlugins.vue'
import PrototypeImport from './prototype/PrototypeImport.vue'

const AssetsPanel=defineAsyncComponent(()=>import('@/components/assets-panel/AssetsPanel.vue'))
const {tabId}=defineProps<{tabId:string}>()
type Tab='all'|'assets'|'plugins'
const open=ref(false)
const tab=ref<Tab>('all')
const art=useMessages('graphics')
const live=useMessages('live')
const embedded=useMessages('embedded')
const prototypePicker=useTemplateRef('prototypePicker')
const replace=useMessages('replaceFonts')
const stage=useMessages('stage')
const labels=useMessages('slideCommands')
const plugins=useMessages('plugins')
const assets=useMessages('panels/libraries')
const recents=useLocalStorage<string[]>('stage:actions-recent',[])
const pluginList=useTemplateRef<InstanceType<typeof SlidesPlugins>>('pluginList')
const placeholder=computed(()=>tab.value==='plugins'?plugins.value.find:tab.value==='assets'?assets.value.searchLocalComponents:common.value.search)
const lib=useMessages('slideLibrary')
const gpt=useMessages('slideGPT')
const helper=useMessages('outline')
const data=useMessages('slideData')
const slides=useMessages('slides')
const check=useMessages('preflight')
const playback=useMessages('showTools')
const common=useMessages('common')
const menu=useMessages('menu')
const panels=useMessages('panels')
const command=useMessages('commands')
const store=useEditorStore()
const extras=useSlideCommands()
const {commandGroups}=useAppMenu()
const query=ref('')
const index=ref(0)
const search=useTemplateRef<HTMLInputElement>('search')
const results=useTemplateRef<HTMLElement>('results')
const ui=usePopoverUI({content:'flex h-[min(22.125rem,70vh)] w-[min(26.5rem,94vw)] flex-col overflow-hidden rounded-xl bg-panel p-0 text-2xs text-surface'})
const button='size-8 shrink-0 rounded-[0.3125rem] text-surface aria-pressed:border-transparent aria-pressed:bg-[#ff5c16] aria-pressed:text-white'
const tabs=computed<Record<Tab,string>>(()=>({all:stage.value.all,assets:panels.value.assets,plugins:stage.value.plugins}))
function preset(id:string,label:string,keywords:string[]=[]):CommandPaletteItem {
  return {id,label,keywords,onSelect:()=>void stageAction(id)}
}
function interaction(kind:LiveKind):CommandPaletteItem {
  const search={poll:'опрос',stamps:'штампы',alignment:'шкала',prototype:'прототип'}
  return {
    id:'insert-'+kind,label:live.value[kind],searchOnly:true,keywords:[kind,search[kind]],
    onSelect:()=>{
      const init=initialInteraction(kind,store)
      if(kind==='prototype'&&!init.choices.length){toast.info(live.value.addSlides);return}
      setInteraction(store,init)
    }
  }
}
const matches=computed<CommandPaletteItem[]>(()=>{
  const list=[
    preset('templates',slides.value.newSlide,['template','layout','шаблон','макет']),
    preset('image',stage.value.picture,['image','picture','mp4','video','звук']),
    preset('plugins',stage.value.plugins,['javascript','плагины']),
    ...LIVE_KINDS.map(interaction),
    {id:'insert-fig',label:embedded.value.choose,keywords:['.fig','prototype','прототип'],searchOnly:true,onSelect:()=>prototypePicker.value?.choose()},
    preset('qr',art.value.qr,['qrcode','qr code','код','ссылка']),
    preset('tex',art.value.tex,texKeywords),
    preset('trace',art.value.trace,['trace','vectorize','vtracer','обводка','контур','вектор']),
    preset('pattern',art.value.pattern,['pattern','svg','паттерн','фон']),
    preset('mesh',art.value.mesh,['mesh','gradient','сетка','градиент']),
    preset('chart',data.value.addChart,['chart','line','csv','график','диаграмма','excel']),
    preset('table',data.value.addTable,['table','xlsx','csv','таблица','excel']),
    preset('gpt',gpt.value.title,['GPT','ChatGPT','Codex','AI','чат','ИИ']),
    preset('assistant',helper.value.heading,['AI','agent','create','ИИ','помощник','агент','Qwen']),
    preset('outline',helper.value.menu,['Markdown','plan','план','текст','outline']),
    preset('writer',helper.value.edit,['редактор','текст','перевести','translate','summarize','notes']),
    preset('import-pdf',helper.value.pdf,['PDF','импорт']),
    preset('assets',lib.value.components,['assets','компоненты','стили']),
    preset('libraries',lib.value.edit,['libraries','библиотеки']),
    preset('library-publish',lib.value.publish,['publish','опубликовать']),
    preset('preflight',check.value.title,['проверка','проверить','ошибки','ссылки','шрифты','preflight','check','audit','review']),
    preset('theme-dark',menu.value.theme+' · '+menu.value.themeDark,['dark mode','dark theme','темная тема','тёмная тема','тёмный режим','темный режим']),
    preset('theme-light',menu.value.theme+' · '+menu.value.themeLight,['light mode','light theme','светлая тема','светлый режим']),
    preset('theme-auto',menu.value.theme+' · '+menu.value.themeAuto,['system theme','auto theme','системная тема','как в системе']),
    preset('style-library',lib.value.styles,['theme','бренд','стиль','палитра']),
    preset('replace-fonts',replace.value.heading,['шрифт','замена','типографика','fonts','replace','missing']),
    preset('fonts',stage.value.fonts,['шрифт','fonts']),
    preset('share',stage.value.exportCopy,['PDF','PNG','PowerPoint','PPTX','share']),
    preset('movie',playback.value.movie,['MP4','Video','видео']),
    preset('present',slides.value.present),preset('notes',slides.value.presentWithNotes),preset('rehearse',playback.value.rehearse),
    preset('add',stage.value.addBlank),preset('slide-view',slides.value.slideView),preset('grid-view',slides.value.gridView),
    preset('design',slides.value.designMode),preset('toggle-notes',slides.value.notes),
    preset('version-new',menu.value.saveToVersionHistory,['history','версия']),
    preset('versions',menu.value.showVersionHistory,['history','история','версии']),
    preset('shortcuts',menu.value.keyboardShortcuts),
    ...extras?.value.commands??[],
    ...commandGroups.value.flatMap(g=>g.items).filter(item=>!item.disabled && item.onSelect&&!['new','open-url','view-split-right','view-split-down','toggle-ai','toggle-ui','open-tour'].includes(item.id))
  ]
  const needle=query.value.trim().toLocaleLowerCase()
  const seen=new Set<string>()
  return list.filter(item=>{
    if(seen.has(item.id))return false
    seen.add(item.id)
    return (!needle&&!item.searchOnly) || (!!needle&&[item.label,item.description,...item.keywords??[]].some(s=>s?.toLocaleLowerCase().includes(needle)))
  })
})
const entries=computed(()=>{
  const t=labels.value
  const actions=new Map(matches.value.map(item=>[item.id,item]))
  const rows:{item:CommandPaletteItem; heading?:string}[]=[]
  function append(ids:string[],heading?:string){
    for(const id of ids){
      const item=actions.get(id)
      if(!item)continue
      actions.delete(id)
      rows.push({item,heading})
      heading=undefined
    }
  }
  if(!query.value.trim()){
    if(Array.isArray(recents.value))append(recents.value,t.recentActions)
    const hasLayer=matches.value.some(item=>item.id==='slides-selectMatching')
    append(hasLayer?['slides-selectMatching','selection.createComponent','selection.toggleLock','arrange.align-center','arrange.align-middle']:['find-and-replace','selection.selectAll','edit.undo'],t.suggestions)
    append(['view-rulers','snap-pixel-grid','slides-minimize','slides-hide','view-multiplayer-cursors','slides-nudge','shortcuts'],t.commonSettings)
    append([...actions.keys()],t.skills)
  }else append([...actions.keys()])
  return rows
})
const items=computed(()=>entries.value.map(row=>row.item))
function show(target:Tab){
  tab.value=target
  query.value=''
  open.value=true
  void nextTick(()=>search.value?.focus())
}
watch([tab,query],()=>{index.value=0;results.value?.scrollTo({top:0})})
function step(by:number){
  if(tab.value!=='all')return
  const n=items.value.length
  if(!n)return
  index.value=(index.value+by+n)%n
  void nextTick(()=>results.value?.querySelectorAll('[data-action]')[index.value]?.scrollIntoView({block:'nearest'}))
}
function enter(){
 if(tab.value==='all')run(items.value[index.value])
 if(tab.value==='plugins')pluginList.value?.runFirst()
}
function run(item:CommandPaletteItem|undefined){
  if(!item)return
  recents.value=[item.id,...(Array.isArray(recents.value)?recents.value.filter(id=>id!==item.id):[])].slice(0,5)
  if(item.id==='plugins'){show('plugins');return}
  open.value=false
  void nextTick(()=>item.onSelect?.())
}
function openIcons(){
  open.value=false
  store.state.iconPickerOpen=true
}
onStageCommand(async e=>{
  if(e.tab!==tabId)return
  if(e.command==='actions')show('all')
  if(e.command==='assets')show('assets')
  if(e.command==='plugins')show('plugins')
})
onDeactivated(()=>{open.value=false})
</script>
<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverAnchor as-child><span class="pointer-events-none absolute start-1/2 top-0 size-0" aria-hidden="true"/></PopoverAnchor>
    <PopoverTrigger as-child>
      <IconButton :class="button" :active="open&&tab!=='assets'" :label="stage.actions" data-test-id="deck-actions"
        @pointerdown="tab='all';query=''"><icon-lucide-search class="size-4.5"/></IconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent :class="ui.content" :side-offset="8" side="top" data-test-id="action-menu" :aria-label="stage.actions" @close-auto-focus.prevent>
        <div class="mx-2 mt-2 flex h-8 shrink-0 items-center gap-2 rounded-md bg-hover px-2">
          <icon-lucide-search class="size-4 shrink-0 text-muted"/>
          <input v-model="query" ref="search" :data-test-id="tab==='plugins'?'plugin-search':tab==='assets'?'assets-search':'deck-action-search'"
            class="h-full min-w-0 flex-1 bg-transparent text-xs outline-none" :placeholder="placeholder" :aria-label="placeholder"
            @keydown.down.prevent="step(1)" @keydown.up.prevent="step(-1)" @keydown.enter.prevent="enter"/>
          <button v-if="query" type="button" class="grid size-5 place-items-center rounded text-muted hover:text-surface"
            :aria-label="common.close" @click="query='';search?.focus()"><icon-lucide-circle-x class="size-3.5"/></button>
        </div>
        <div class="flex shrink-0 items-center gap-1 px-2 py-2">
          <button v-for="(label,id) in tabs" :key="id" type="button" :aria-pressed="tab===id" :data-actions-tab="id"
            class="h-6 rounded-[0.3125rem] px-2 font-medium hover:bg-hover aria-pressed:bg-hover" @click="show(id)">{{label}}</button>
          <IconButton class="ms-auto size-6" :label="common.close" @click="open=false"><icon-lucide-x class="size-3.5"/></IconButton>
        </div>
        <div v-if="tab==='all'" ref="results" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
          <template v-for="({item,heading},i) in entries" :key="item.id">
          <div v-if="heading" class="flex h-6 items-center justify-between px-2 font-medium text-muted">
            <span>{{heading}}</span>
            <button type="button" v-if="heading===labels.recentActions" class="grid size-5 place-items-center rounded hover:bg-hover"
              :aria-label="labels.clearRecent" :title="labels.clearRecent" data-test-id="actions-forget" @click="recents=[];index=0"><icon-lucide-x class="size-3"/></button>
          </div>
          <button type="button" :data-current="index===i" :data-action="item.id"
            class="flex h-8 w-full items-center gap-2 rounded-md px-2 text-start data-[current=true]:bg-hover"
            @pointermove="index=i" @click="run(item)">
            <component :is="item.icon" v-if="item.icon" class="size-4 shrink-0" />
            <icon-lucide-move-horizontal v-else-if="item.id==='slides-nudge'" class="size-4"/>
            <icon-lucide-square-dashed v-else-if="item.id==='slides-selectMatching'" class="size-4"/>
            <icon-lucide-panel-left-close v-else-if="item.id==='slides-minimize'" class="size-4"/>
            <icon-lucide-panel-top v-else-if="item.id==='slides-hide'" class="size-4"/>
            <icon-lucide-keyboard v-else-if="item.id==='shortcuts'" class="size-4"/>
            <icon-lucide-arrow-up-right v-else class="size-4 shrink-0 text-muted" data-direction="reading"/>
            <span class="truncate">{{item.label}}</span>
            <span v-if="item.shortcut" class="ms-auto text-muted">{{item.shortcut.keys.join('')}}</span>
          </button>
          </template>
          <p v-if="!items.length" class="p-5 text-center text-muted">{{command.paletteNoCommands}}</p>
        </div>
        <template v-if="tab==='assets'">
          <div class="mx-2 flex shrink-0 items-center gap-1 border-b border-border pb-2">
            <button type="button" class="flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 text-start hover:bg-hover" data-test-id="assets-icon" @click="openIcons">
              <icon-lucide-smile-plus class="size-4 shrink-0"/><span class="truncate">{{panels.insertIcon}}</span>
            </button>
            <button type="button" class="flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 hover:bg-hover" :aria-label="slides.templates"
              data-test-id="assets-templates" @click="run(preset('templates',slides.newSlide))">
              <icon-lucide-panels-top-left class="size-4 shrink-0"/><span class="truncate">{{slides.templates}}</span>
            </button>
            <button type="button" class="ms-auto flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 hover:bg-hover"
              data-test-id="assets-styles" @click="run(preset('style-library',lib.styles))">
              <icon-lucide-palette class="size-4 shrink-0"/><span class="truncate">{{lib.styles}}</span>
            </button>
          </div>
          <AssetsPanel v-model:query="query" external-search @inserted="open=false"/>
        </template>
        <SlidesPlugins ref="pluginList" :query="query" v-if="tab==='plugins'" @close="open=false"/>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
  <IconButton :class="button" :active="open&&tab==='assets'" :label="panels.assets" data-test-id="deck-assets"
    @click="show('assets')"><icon-lucide-layout-template class="size-4.5"/></IconButton>
  <PrototypeImport ref="prototypePicker"/>
</template>

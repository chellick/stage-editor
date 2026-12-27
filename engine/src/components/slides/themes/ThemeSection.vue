<script setup lang="ts">
import {PopoverContent,PopoverPortal,PopoverTrigger} from 'reka-ui'
import {computed,ref} from 'vue'
import {resolveEditorProfile} from '@open-pencil/core'
import type {SceneNode} from '@open-pencil/scene-graph'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {applyTheme,deckThemes,prepareTheme,slideTheme,type Scope} from '@/app/editor/slides/themes'
import {basicThemes,themes,preset,freeTheme,swatches,themeLabel,type DeckTheme} from '@/app/editor/slides/themes/presets'
import {savedStyles,loadStyles} from '@/app/editor/slides/themes/library'
import {stageError,stageAction} from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import {useInlineSide} from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'
import ThemeEditor from './ThemeEditor.vue'

const {slide}=defineProps<{slide:SceneNode}>()
const store=useEditorStore()
const labels=useMessages('slides')
const gallery=useMessages('gallery')
const t=useMessages('slideTheme')
const library=useMessages('slideLibrary')
void loadStyles().catch(stageError)
const newer=computed(()=>{
  const style=active.value
  return !!style.library&&savedStyles.value.some(row=>row.id===style.library&&row.number>(style.revision??0))
})
function showLibrary(){
  open.value=false
  edit.value=false
  void stageAction('style-library')
}
const layer=useMessages('slideLayer')
const active=useSceneComputed(()=>slideTheme(store.graph,store.graph.getNode(slide.id)))
const edit=ref(false)
const open=ref(false)
const side=useInlineSide('start')
const ui=usePopoverUI({content:'w-70 rounded-xl bg-panel p-0 text-2xs text-surface'})
const editable=useSceneComputed(()=>{
  const profile=resolveEditorProfile(store.state)
  return profile.edits&&profile.layerEdits==='all'&&!slide.locked
})
const available=useSceneComputed(()=>{
  if(!open.value)return []
  const items=deckThemes(store)
  if(!items.has(active.value.id))items.set(active.value.id,active.value)
  if(!items.has('local'))items.set('local',preset('local'))
  const basic=basicThemes.map(theme=>items.get(theme.id)??theme)
  const other=(theme:DeckTheme)=>!basic.some(row=>row.id===theme.id)
  return [
    {label:gallery.value.basic,list:basic},
    {label:t.value.inDeck,list:[...items.values()].filter(other)},
    {label:t.value.more,list:themes.filter(theme=>other(theme)&&!items.has(theme.id))}
  ]
})
function name(theme:DeckTheme){
  const id=theme.id
  if(id==='local'&&theme.name===preset(id).name)return layer.value.local
  return themeLabel(theme,t.value)
}
let update=0
async function commit(theme:DeckTheme,scope:Scope='selection'){
  if(!editable.value)return
  const stamp=++update
  const id=slide.id
  const graph=store.graph
  try{
    await prepareTheme(theme)
    if(stamp!==update||graph!==store.graph||!editable.value||id!==slide.id)return
    applyTheme(store,id,theme,scope)
    if(scope!=='linked')open.value=false
  }catch(error){stageError(error)}
}
function remix(){
  const source=active.value
  const colors=source.paints.filter(p=>['pink','red','flame','green','teal','blue','purple','accent'].includes(p.id))
  const alternate=source.paints.filter(p=>['rose','blush','peach','lime','mint','ice','lilac','subtle'].includes(p.id))
  function next(id:string,current:string){
    for(const entries of [colors,alternate]){
      const index=entries.findIndex(p=>p.id===id)
      if(index!==-1)return entries[(index+1)%entries.length].hex
    }
    return current
  }
  void commit({...source,paints:source.paints.map(p=>({...p,hex:next(p.id,p.hex)}))},'linked')
}
function duplicate(){
  void commit({...freeTheme(active.value),name:name(active.value)+' · '+t.value.copy},'current')
}
function reset(){
  const source=active.value
  const defaults=preset(source.id)
  const clean={...defaults,id:source.id,collection:source.collection,
    styles:defaults.styles.map(s=>({...s,ref:source.styles.find(row=>row.id===s.id)?.ref})),
    paints:defaults.paints.map(p=>({...p,ref:source.paints.find(row=>row.id===p.id)?.ref}))}
  void commit(clean,'linked')
}
const chips=computed(()=>swatches(active.value))
</script>
<template>
  <section data-test-id="template-style" class="flex flex-col gap-2 border-b border-border px-4 py-3 text-2xs">
    <div class="flex h-6 items-center justify-between">
      <h3 class="font-semibold">{{labels.templateStyle}}</h3>
      <div class="ms-auto flex items-center">
      <IconButton v-if="active.library" data-test-id="theme-updates" class="relative size-6" :label="newer?library.newVersion:library.styles" @click="showLibrary">
        <icon-lucide-library class="size-3.5"/>
        <span v-if="newer" class="absolute end-0 top-0 size-2 rounded-full bg-[#ff5c16]" data-test-id="theme-update-badge"/>
      </IconButton>
      <AppPopoverRoot v-model:open="edit">
        <PopoverTrigger as-child>
          <IconButton data-test-id="theme-edit" :label="t.edit" class="size-6" :disabled="!editable"><icon-lucide-settings-2 class="size-4"/></IconButton>
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent :class="ui.content" :side="side" align="start" :side-offset="16" :aria-label="t.edit" @open-auto-focus.prevent @close-auto-focus.prevent>
            <ThemeEditor :theme="active" @save="commit($event,'linked')" @copy="duplicate" @reset="reset" @close="edit=false"/>
          </PopoverContent>
        </PopoverPortal>
      </AppPopoverRoot>
      </div>
    </div>
    <AppPopoverRoot v-model:open="open">
      <PopoverTrigger as-child>
        <button type="button" data-test-id="slide-style" :disabled="!editable" :aria-label="labels.templateStyle"
          class="flex h-12 w-full items-center gap-2 rounded-lg border border-border px-2 text-start hover:bg-hover data-[state=open]:bg-hover">
          <span class="flex h-8 w-10 shrink-0 overflow-hidden rounded border border-border">
            <span v-for="(hex,i) in chips" :key="i" class="min-w-0 flex-1" :style="{backgroundColor:hex}"/>
          </span>
          <span class="min-w-0 flex-1 truncate leading-4 font-medium">{{name(active)}}<span class="block truncate text-3xs font-normal text-muted">{{active.styles[0]?.family}}</span></span>
          <icon-lucide-chevron-down class="size-3 text-muted"/>
        </button>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent :class="ui.content" :side="side" :side-offset="12" align="start" :aria-label="t.styles" @open-auto-focus.prevent @close-auto-focus.prevent>
          <div class="max-h-[min(78vh,36rem)] overflow-y-auto overscroll-contain rounded-xl">
            <div class="sticky top-0 z-[1] border-b border-border bg-panel p-2">
              <button type="button" data-test-id="theme-library" class="flex h-8 w-full items-center gap-2 rounded-md px-2 hover:bg-hover" @click="showLibrary"><icon-lucide-library class="size-3.5"/>{{library.styles}}<span v-if="newer" class="ms-auto size-2 rounded-full bg-[#ff5c16]"/></button>
              <button type="button" data-test-id="remix-theme" class="flex h-8 w-full items-center gap-2 rounded-md px-2 hover:bg-hover" @click="remix"><icon-lucide-shuffle class="size-3.5"/>{{t.remix}}</button>
              <button type="button" data-test-id="apply-all-theme" class="flex h-8 w-full items-center gap-2 rounded-md px-2 hover:bg-hover" @click="commit(active,'all')"><icon-lucide-gallery-horizontal-end class="size-3.5"/>{{t.apply}}</button>
            </div>
            <section v-for="group in available" :key="group.label" class="p-2">
              <h4 v-if="group.list.length" class="px-2 py-1 text-muted">{{group.label}}</h4>
              <button v-for="theme in group.list" :key="theme.id" type="button" :data-palette="theme.id" :aria-pressed="theme.id===active.id"
                class="flex h-12 w-full items-center gap-2 rounded-md px-2 text-start hover:bg-hover aria-pressed:bg-hover" @click="commit(theme)">
                <span class="flex h-8 w-10 shrink-0 overflow-hidden rounded border border-border">
                  <span v-for="(hex,i) in swatches(theme)" :key="i" class="min-w-0 flex-1" :style="{backgroundColor:hex}"/>
                </span>
                <span class="min-w-0 grow truncate">{{name(theme)}}<span class="block truncate text-3xs text-muted">{{theme.styles[0].family}}</span></span>
                <icon-lucide-check v-if="theme.id===active.id" class="size-3.5"/>
              </button>
            </section>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
  </section>
</template>

<script setup lang="ts">
import {computed,ref,shallowRef} from 'vue'
import {colorToSRGBHex,colorToFill,tryParseColor,convertColor} from '@open-pencil/scene-graph/color'
import type {Color} from '@open-pencil/scene-graph/primitives'
import {useLibraryAssetSource} from '@open-pencil/vue/controls/library-assets'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {loadStyles,savedStyles} from '@/app/editor/slides/themes/library'
import type {ColorPreset} from '@/app/editor/slides/themes/presets'
import IconButton from '@/components/ui/button/IconButton.vue'
import SlideColorControls from './SlideColorControls.vue'

const {initial,themeColors,mode,title,allowDelete=false}=defineProps<{
  initial:ColorPreset;themeColors:ColorPreset[];mode:'theme'|'new'|'custom';title?:string;allowDelete?:boolean
}>()
const emit=defineEmits<{apply:[entry:ColorPreset];close:[];delete:[]}>()
const t=useMessages('slidePopups')
const common=useMessages('common')
const store=useEditorStore()
const source=useLibraryAssetSource()
const color=(item:ColorPreset):Color=>({...colorToFill(item.hex,store.graph.documentColorSpace).color,a:item.alpha??1})
const current=shallowRef<Color>(color(initial))
const name=ref(initial.name)
const expanded=ref(false)
const libraries=ref(false)
const value=computed(()=>colorToSRGBHex(current.value,store.graph.documentColorSpace).toUpperCase())
const opacity=computed(()=>current.value.a)
const named=computed(()=>mode!=='custom')
const label=computed(()=>title??(mode==='theme'?t.value.editTheme:mode==='new'?t.value.addTheme:t.value.addColor))
const all=computed(()=>{
  if(!libraries.value)return []
  const external=new Map<string,ColorPreset[]>()
  function add(group:string,entry:ColorPreset){
    const row=external.get(group)??[]
    row.push(entry)
    external.set(group,row)
  }
  for(const item of source?.variables(['COLOR'])??[]){
    if(!item.color)continue
    add(item.libraryName+' · '+item.collection,{id:item.id,name:item.name,
      hex:colorToSRGBHex(item.color,store.graph.documentColorSpace),alpha:item.color.a})
  }
  const graph=store.graph
  for(const v of graph.variables.values()){
    const collection=graph.variableCollections.get(v.collectionId)
    if(v.deleted||v.type!=='COLOR'||!collection||collection.deleted)continue
    const paint=graph.resolveVariable(v.id)
    if(!paint||typeof paint!=='object'||!('r' in paint))continue
    add(collection.name,{id:v.id,name:v.name,hex:colorToSRGBHex(paint,graph.documentColorSpace),alpha:paint.a})
  }
  for(const entry of savedStyles.value){
    for(const paint of entry.theme.paints)add(entry.theme.name+' · v'+entry.number,paint)
  }
  return [...external].map(([heading,items])=>({heading,items}))
})
function library(){
  libraries.value=true
  void loadStyles().catch(()=>{})
}
function pick(item:ColorPreset){
  current.value=color(item)
  if(mode==='new'&&item.name)name.value=item.name
  libraries.value=false
}
function commit(){
  if(!name.value.trim()&&named.value)return
  emit('apply',{...initial,name:name.value.trim().slice(0,160),hex:value.value,alpha:Math.max(0,Math.min(1,opacity.value))})
}
function paste(event:ClipboardEvent){
  if(event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement)return
  const raw=event.clipboardData?.getData('text/plain').trim()??''
  if(!raw||raw.length>185)return
  const parsed=tryParseColor(raw)
  if(!parsed)return
  event.preventDefault()
  event.stopPropagation()
  current.value=convertColor(parsed,'srgb',store.graph.documentColorSpace,'map')
}
const active=(item:ColorPreset)=>value.value===item.hex.toUpperCase()&&Math.abs(opacity.value-(item.alpha??1))<.002
const cell='size-7 rounded-[0.32rem] ring-accent ring-offset-2 ring-offset-panel hover:ring-1 aria-pressed:ring-2'
const tab='h-6 rounded-[0.3125rem] px-2 font-medium text-muted hover:bg-hover aria-pressed:bg-hover aria-pressed:text-surface'
</script>
<template>
  <div class="flex max-h-[min(94vh,var(--reka-popover-content-available-height,94vh))] w-60 max-w-full flex-col overflow-hidden"
    data-test-id="paint-editor" @paste="paste">
    <header class="flex h-10 shrink-0 items-center gap-1 border-b border-border ps-4 pe-2">
      <strong class="me-auto min-w-0 truncate font-semibold">{{label}}</strong>
      <IconButton v-if="allowDelete" data-test-id="paint-delete" :label="t.deleteColor" class="size-6" @click="emit('delete')"><icon-lucide-trash-2 class="size-3.5"/></IconButton>
      <IconButton :label="common.close" class="size-6" data-test-id="paint-close" @click="emit('close')"><icon-lucide-x class="size-3.5"/></IconButton>
    </header>
    <div class="flex h-10 shrink-0 items-center gap-1 px-2">
      <button type="button" :class="tab" :aria-pressed="!libraries" data-test-id="paint-custom" @click="libraries=false">{{t.custom}}</button>
      <button type="button" :class="tab" :aria-pressed="libraries" data-test-id="paint-libraries" @click="library">{{t.libraries}}</button>
    </div>
    <div v-if="libraries" class="flex h-[25.25rem] flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-4">
      <p v-if="!all.length" class="text-muted">{{t.noColor}}</p>
      <div v-for="group in all" :key="group.heading">
        <h4 class="mb-2 truncate font-medium">{{group.heading}}</h4>
        <div class="grid grid-cols-6 gap-2">
          <button v-for="(item,index) in group.items" :key="item.id+index" type="button" :class="cell" :aria-label="item.name"
            :title="item.name+' · '+item.hex" :data-paint-library="item.id" :aria-pressed="active(item)" @click="pick(item)">
            <span class="block size-full rounded-[0.32rem] border border-black/10" :style="{backgroundColor:item.hex,opacity:item.alpha??1}"/>
          </button>
        </div>
      </div>
    </div>
    <div v-else class="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-1.5 pb-2.5">
      <SlideColorControls v-model="current"/>
      <div class="grid grid-cols-6 gap-2 py-0.5">
        <button v-for="item in expanded?themeColors:themeColors.slice(0,12)" :key="item.id" type="button" :class="cell"
          :aria-label="item.name" :title="item.name+' · '+item.hex" :aria-pressed="active(item)" :data-paint-key="item.id" @click="pick(item)">
          <span class="block size-full rounded-[0.32rem] border border-black/10" :style="{backgroundColor:item.hex,opacity:item.alpha??1}"/>
        </button>
      </div>
      <IconButton v-if="themeColors.length>12" :label="expanded?t.less:t.more" class="mx-auto -mt-2 size-6 shrink-0" data-test-id="paint-expand" @click="expanded=!expanded">
        <icon-lucide-chevron-down class="size-3.5" :class="{'rotate-180':expanded}"/>
      </IconButton>
    </div>
    <footer class="flex shrink-0 flex-col gap-2 border-t border-border px-4 py-3">
      <label v-if="named" class="flex h-6 items-center gap-2">
        <span class="w-10 shrink-0 text-muted">{{t.name}}</span>
        <input v-model="name" class="h-6 min-w-0 flex-1 truncate rounded bg-hover px-2 focus:ring-1 focus:ring-accent"
          :placeholder="t.placeholder" data-test-id="paint-name" maxlength="160" @keydown.enter.stop.prevent="commit"/>
      </label>
      <div class="flex items-center gap-2">
        <span class="size-6 shrink-0 overflow-hidden rounded border border-border">
          <span class="block size-full" :style="{backgroundColor:value,opacity}"/>
        </span>
        <span class="min-w-0 flex-1 truncate font-mono text-3xs tabular-nums text-muted">{{value}} {{Math.round(opacity*100)}}%</span>
        <button type="button" class="h-6 shrink-0 rounded-md bg-accent px-2 font-medium text-white hover:brightness-95 disabled:opacity-40"
          data-test-id="paint-apply" :title="mode==='theme'?t.themeHint:mode==='new'?t.newThemeHint:label" :disabled="named&&!name.trim()" @click="commit">{{t.commit}}</button>
      </div>
    </footer>
  </div>
</template>

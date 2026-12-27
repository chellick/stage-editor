<script setup lang="ts">
import {PopoverTrigger,PopoverPortal,PopoverContent,PopoverAnchor} from 'reka-ui'
import {computed,defineAsyncComponent,ref,shallowRef,watch} from 'vue'
import {selectionColors} from '@open-pencil/core'
import type {SceneNode} from '@open-pencil/scene-graph'
import {colorToSRGBHex} from '@open-pencil/scene-graph/color'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {pickerOutsideHandlers} from '@open-pencil/vue/primitives/ColorPicker'
import {useEditorStore} from '@/app/editor/active-store'
import {applyTheme,slideTheme} from '@/app/editor/slides/themes'
import {type ColorPreset} from '@/app/editor/slides/themes/presets'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import {stageError} from '@/app/stage/session'
import {useEyedropperKeepOpen} from '@/components/color-picker-panel/eyedropper'
import IconButton from '@/components/ui/button/IconButton.vue'
import {useInlineSide} from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'
const SlideColorEditor=defineAsyncComponent(()=>import('./SlideColorEditor.vue'))
const {node,color,opacity=1,compact=false,caption}=defineProps<{node:SceneNode;color:string;opacity?:number;compact?:boolean;caption?:string}>()
const emit=defineEmits<{choose:[color:string,opacity:number,key?:string]}>()
const store=useEditorStore()
const t=useMessages('slideLayer')
const labels=useMessages('slidePopups')
const common=useMessages('common')
const pop=usePopoverUI({content:'w-60 rounded-xl bg-panel p-0 text-2xs text-surface'})
const side=useInlineSide('start')
const keep=useEyedropperKeepOpen()
const outside=pickerOutsideHandlers(()=>keep)
const open=ref(false)
const slide=useSceneComputed(()=>store.graph.closest(node.id,layer=>layer.type==='SLIDE'))
const theme=useSceneComputed(()=>slideTheme(store.graph,slide.value))
const editing=shallowRef<{mode:'new'|'custom'|'theme';item:ColorPreset;themeId:string}>()
const writable=useSceneComputed(()=>canEditMedia(store,slide.value)&&canEditMedia(store,store.graph.getNode(node.id)))
const matches=(item:ColorPreset)=>item.hex.toUpperCase()===color.toUpperCase()&&Math.abs((item.alpha??1)-opacity)<.005
const current=computed(()=>theme.value.paints.find(matches))
const custom=useSceneComputed(()=>{
  if(!open.value)return []
  const ids=slideRows(store.graph,store.state.currentPageId).flat().map(slide=>slide.id)
  const values=selectionColors(store.graph,ids)
  const result:ColorPreset[]=[]
  for(const entry of values){
    const hex=colorToSRGBHex(entry.color,store.graph.documentColorSpace).toUpperCase()
    const alpha=entry.opacity
    if(theme.value.paints.some(p=>p.hex===hex&&Math.abs((p.alpha??1)-alpha)<.005))continue
    result.push({name:hex,hex,alpha,id:hex+'-'+alpha})
    if(result.length>=96)break
  }
  return result
})
const lists=computed(()=>[{title:t.value.templateColors,presets:true,items:theme.value.paints},{title:t.value.other,presets:false,items:custom.value}])
const editorOpen=computed({get:()=>!!editing.value,set:value=>{if(!value)editing.value=undefined}})
const removable=computed(()=>editing.value?.mode==='theme'&&theme.value.paints.length>4&&
  !['paper','ink','mist','muted','accent','subtle'].includes(editing.value.item.id))
watch(open,visible=>{if(!visible)editing.value=undefined})
function pick(item:ColorPreset,link:boolean){
  if(!writable.value)return
  emit('choose',item.hex,item.alpha??1,link?item.id:undefined)
  open.value=false
}
function edit(mode:'new'|'custom'|'theme',item?:ColorPreset){
  if(!writable.value)return
  const next=theme.value.paints.length+1
  const fresh={id:crypto.randomUUID().slice(0,12),name:labels.value.fallbackName+' '+next,hex:color,alpha:opacity}
  editing.value={mode,item:item??fresh,themeId:theme.value.id}
}
function save(item:ColorPreset|null){
  const job=editing.value
  const base=theme.value
  const active=slide.value
  if(!writable.value||!job||!active||base.id!==job.themeId)return
  if(job.mode==='custom'){if(item)pick(item,false);return}
  if(!item&&!removable.value)return
  const paints=item?(job.mode==='new'?[...base.paints,item]:base.paints.map(row=>row.id===item.id?item:row)):
    base.paints.filter(p=>p.id!==job.item.id)
  if(paints.length>96||paints.length<4)return
  try{
    store.undo.runBatch(labels.value.editTheme,()=>{
      applyTheme(store,active.id,{...base,paints},'linked')
      if(job.mode==='new'&&item)pick(item,true)
    })
    editing.value=undefined
  }catch(error){stageError(error)}
}
</script>
<template>
  <AppPopoverRoot v-model:open="open" overlay-kind="picker">
    <PopoverTrigger as-child>
      <button type="button" class="flex h-6 shrink-0 items-center justify-center rounded-md hover:bg-active" :class="compact?'w-full gap-1.5 bg-hover px-1.5':'w-6'"
         :aria-label="t.picker" :title="(caption??current?.name??color)+' · '+Math.round(opacity*100)+'%'" :data-test-id="caption?'selection-swatch':'slide-swatch'" :disabled="!writable">
        <span class="size-4 shrink-0 rounded-[0.23rem] border border-black/10" :style="{background:color,opacity}"/>
        <template v-if="compact">
          <span class="min-w-0 grow truncate text-start">{{caption??current?.name??color.slice(1)}}</span>
          <icon-lucide-chevron-down class="size-3 shrink-0 text-muted"/>
        </template>
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent :class="pop.content" :side="side" :side-offset="compact?16:20" align="start" :align-offset="0"
        data-test-id="presentation-palette" :aria-label="t.picker" data-picker-content @open-auto-focus.prevent @close-auto-focus.prevent
        @pointer-down-outside="outside.onPointerDownOutside" @focus-outside="outside.onFocusOutside">
        <AppPopoverRoot v-model:open="editorOpen" overlay-kind="picker">
          <PopoverAnchor as-child>
            <div class="w-60 max-w-full">
              <div class="flex h-10 items-center justify-between border-b border-border ps-4 pe-2 font-semibold">{{t.fill}}
                <IconButton class="size-6" :label="common.close" @click="open=false"><icon-lucide-x class="size-3.5"/></IconButton>
              </div>
              <div class="max-h-[min(70vh,28rem)] overflow-y-auto overscroll-contain pb-2">
                <section v-for="group in lists" :key="group.title" class="border-b border-border pb-3 last:border-0">
                  <h4 class="flex h-10 items-center justify-between ps-4 pe-2 font-medium">{{group.title}}
                    <IconButton v-if="group.presets" class="size-6" :disabled="group.items.length>=96" :label="labels.addTheme"
                      data-test-id="new-theme-color" @click="edit('new')"><icon-lucide-plus class="size-4"/></IconButton>
                  </h4>
                  <div class="mx-3 grid grid-cols-[repeat(6,2rem)] gap-1">
                    <div v-if="!group.presets" class="flex size-8 items-center justify-center">
                      <button type="button" :aria-label="labels.addColor" data-test-id="new-free-color"
                        class="flex size-7 items-center justify-center rounded-md border border-border hover:bg-hover" @click="edit('custom')">
                        <icon-lucide-plus class="size-4"/>
                      </button>
                    </div>
                    <div v-for="item in group.items" :key="item.id" class="group relative flex size-8 items-center justify-center">
                      <button type="button" :data-swatch="item.id" :aria-label="item.name" :title="item.name+' · '+item.hex" :aria-pressed="matches(item)"
                        class="size-7 rounded-[0.3125rem] ring-accent ring-offset-2 ring-offset-panel hover:ring-1 aria-pressed:ring-2"
                        @click="pick(item,group.presets)">
                        <span class="block size-full rounded-[0.3125rem] border border-black/10" :style="{background:item.hex,opacity:item.alpha??1}"/>
                      </button>
                      <button v-if="group.presets" type="button" :aria-label="item.name+' · '+labels.editTheme" :data-swatch-edit="item.id"
                        class="absolute -end-1 -top-1 hidden size-[1.125rem] items-center justify-center rounded-full border border-border bg-panel text-surface shadow-sm group-focus-within:flex group-hover:flex hover:bg-hover"
                        :class="{'!flex':matches(item)}" @click="edit('theme',item)">
                        <icon-lucide-pencil class="size-2.5"/>
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </PopoverAnchor>
          <PopoverPortal>
            <PopoverContent :side="side" align="start" :align-offset="40" :side-offset="0" :class="pop.content" :collision-padding="8"
              data-picker-content @open-auto-focus.prevent @close-auto-focus.prevent
              @pointer-down-outside="outside.onPointerDownOutside" @focus-outside="outside.onFocusOutside">
              <SlideColorEditor v-if="editing" :key="editing.item.id" :mode="editing.mode" :initial="editing.item" :theme-colors="theme.paints" :allow-delete="removable"
                @close="editing=undefined" @delete="save(null)" @apply="save"/>
            </PopoverContent>
          </PopoverPortal>
        </AppPopoverRoot>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>

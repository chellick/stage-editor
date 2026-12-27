<script setup lang="ts">
import {useFileDialog,useObjectUrl} from '@vueuse/core'
import {PopoverTrigger,PopoverPortal,PopoverContent} from 'reka-ui'
import {computed,ref,defineAsyncComponent} from 'vue'
import type {SceneNode,Fill} from '@open-pencil/scene-graph'
import {colorToSRGBHex,colorToFill} from '@open-pencil/scene-graph/color'
import {imageMimeType} from '@open-pencil/scene-graph/images'
import {readSlideMedia} from '@open-pencil/scene-graph/slides'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useMessages} from '@open-pencil/vue/i18n'
import {pickerOutsideHandlers} from '@open-pencil/vue/primitives/ColorPicker'
import {useEditorStore} from '@/app/editor/active-store'
import {canEditMedia,replaceSlideMedia,setMediaBackground} from '@/app/editor/slides/media/actions'
import {appearance,visibleMedia,setLook,adjustments,looks,cropFields,cropLevel,type Adjustment} from '@/app/editor/slides/media/appearance'
import {BACKGROUND_MEDIA_ACCEPT} from '@/app/editor/slides/media/files'
import {hex} from '@/app/editor/slides/themes/presets'
import {stageHost,type PhotoMode} from '@/app/stage/host'
import {meshOfPaint} from '@open-pencil/scene-graph/mesh'
import {stageError,stageAction} from '@/app/stage/session'
import {useEyedropperKeepOpen} from '@/components/color-picker-panel/eyedropper'
import SlideSwatch from '@/components/slides/inspector/SlideSwatch.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import {useInlineSide} from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'
import MediaLevel from './MediaLevel.vue'

const PhotoTools=defineAsyncComponent(()=>import('./PhotoTools.vue'))
const art=useMessages('graphics')
const tools=useMessages('photoTools')
const photo=ref<PhotoMode>()
const {node,background=false}=defineProps<{node:SceneNode;background?:boolean}>()
const emit=defineEmits<{clear:[]}>()
const store=useEditorStore()
const layer=useSceneComputed(()=>store.graph.getNode(node.id)??node)
const t=useMessages('slidePopups')
const paint=useMessages('slideTheme')
const common=useMessages('common')
const pop=usePopoverUI({content:'w-60 rounded-xl bg-panel p-0 text-2xs text-surface'})
const side=useInlineSide('start')
const keep=useEyedropperKeepOpen()
const outside=pickerOutsideHandlers(()=>keep)
const panels=['overlay','blur','adjust'] as const
type Panel=typeof panels[number]
const active=ref<Panel>()
const busy=ref(false)
const dialog=useFileDialog({accept:BACKGROUND_MEDIA_ACCEPT,multiple:false,reset:true})
const fill=useSceneComputed(()=>visibleMedia(layer.value))
const enabled=useSceneComputed(()=>canEditMedia(store,layer.value)&&!busy.value)
const isAudio=useSceneComputed(()=>readSlideMedia(layer.value)?.kind==='audio')
const properties=useSceneComputed(()=>fill.value?appearance(layer.value,fill.value):undefined)
const color=useSceneComputed(()=>properties.value?colorToSRGBHex(properties.value.overlay,store.graph.documentColorSpace).toUpperCase():'#000000')
const opacity=useSceneComputed(()=>(properties.value?.overlay.a??0)*100)
const posterHash=useSceneComputed(()=>fill.value?.imageHash)
const poster=computed(()=>posterHash.value?store.graph.images.get(posterHash.value):undefined)
const url=useObjectUrl(computed(()=>{
  const src=poster.value
  return src?new Blob([new Uint8Array(src)],{type:imageMimeType(src)}):undefined
}))
const crop=useSceneComputed(()=>fill.value&&cropFields(layer.value,fill.value,poster.value))
const cropKeys=['zoom','panX','panY'] as const
const fields='h-6 rounded-[0.3rem] bg-hover ps-2 text-2xs text-surface'
const scaleMode=useSceneComputed(()=>fill.value?.imageScaleMode??'FILL')
const modes=computed(()=>({FILL:paint.value.fill,FIT:paint.value.fit,CROP:t.value.crop,TILE:t.value.tile}))
const changed=useSceneComputed(()=>adjustments.some(key=>!!fill.value?.filters?.[key]))
const canRotate=computed(()=>scaleMode.value!=='CROP')
function set(patch:Partial<Fill>,key?:string){
  if(properties.value)setLook(store,node.id,properties.value.hash,patch,undefined,key)
}
function adjust(name:Adjustment,value:number,key?:string){
  set({filters:{...fill.value?.filters,[name]:value/100}},key)
}
function rotate(){
  if(canRotate.value)set({imageRotation:((fill.value?.imageRotation??0)+90)%360})
}
function chooseMode(event:Event){
  if(!(event.target instanceof HTMLSelectElement))return
  const mode=event.target.value
  if(mode==='CROP'&&crop.value)set({imageScaleMode:mode,imageTransform:crop.value.crop,imageRotation:0})
  else if(mode==='FIT'||mode==='FILL'||mode==='TILE')set({imageScaleMode:mode})
}
function changeCrop(name:typeof cropKeys[number],value:number,key?:string){
  if(crop.value)set({imageTransform:cropLevel(crop.value,name,value)},key)
}
function tint(value:string,alpha?:number){
  const rgb=hex(value)
  if(!rgb||!properties.value)return
  const a=alpha!==undefined&&alpha<1?alpha:properties.value.overlay.a||.35
  setLook(store,node.id,properties.value.hash,{},{overlay:{...colorToFill(rgb,store.graph.documentColorSpace).color,a}})
}
function changeColor(event:Event){
  if(!(event.target instanceof HTMLInputElement))return
  const value=hex(event.target.value)
  if(value)tint(value)
  event.target.value=(value??color.value).slice(1)
}
function level(panel:Panel,value:number,key?:string){
  const effect=properties.value
  if(effect)setLook(store,node.id,effect.hash,{},panel==='overlay'?{overlay:{...effect.overlay,a:value/100}}:{blur:value},key)
}
function reset(panel:Panel){
  if(panel==='adjust')set({filters:undefined})
  else level(panel,0)
}
dialog.onChange(async files=>{
  const file=files?.item(0)
  if(!file||!enabled.value)return
  busy.value=true
  try{
    if(node.type==='SLIDE')await setMediaBackground(store,node.id,file)
    else await replaceSlideMedia(store,node.id,file)
  }catch(error){stageError(error)}
  finally{busy.value=false}
})
</script>
<template>
  <div v-if="fill&&properties&&!isAudio" class="flex flex-col gap-2 text-2xs" :class="!background?'border-b border-border px-4 py-3':''" data-test-id="media-look">
    <div v-if="background||fill.type==='IMAGE'" class="group/cover relative h-25 overflow-hidden rounded-md bg-hover" dir="ltr">
      <img v-if="url" :src="url" alt="" class="size-full object-cover" :class="{'object-contain':scaleMode==='FIT'}"
        :style="{transform:'rotate('+(scaleMode==='CROP'?0:fill.imageRotation??0)+'deg)'}"/>
      <div class="absolute inset-0" :style="{background:color,opacity:properties.overlay.a}"/>
      <button type="button" class="absolute inset-0 flex items-center justify-center bg-black/0 text-white transition-colors hover:bg-black/20" :aria-label="t.choose"
        :disabled="!enabled" data-test-id="media-look-choose" @click="dialog.open()">
        <span class="flex h-6 items-center gap-1.5 rounded-md bg-black/60 px-3 opacity-0 transition-opacity group-focus-within/cover:opacity-100 group-hover/cover:opacity-100" :class="{'opacity-100':!url||busy}">
          <icon-lucide-loader-circle v-if="busy" class="size-3 animate-spin"/>{{paint.replace}}
        </span>
      </button>
      <button v-if="background" type="button" :disabled="!enabled" :aria-label="paint.remove" :title="paint.remove"
        class="absolute end-1 top-1 flex size-6 items-center justify-center rounded-md bg-black/45 text-white hover:bg-black/65"
        data-test-id="clear-background-media" @click="emit('clear')"><icon-lucide-minus class="size-3.5"/></button>
    </div>
    <button v-if="meshOfPaint(node,fill)" type="button" class="flex h-7 items-center justify-center gap-1.5 rounded-md bg-hover hover:bg-active" data-test-id="art-edit-mesh" @click="stageAction('mesh')">
      <icon-lucide-blend class="size-3.5"/>{{art.editMesh}}
    </button>
    <template v-else-if="stageHost&&fill.type==='IMAGE'&&url&&posterHash">
      <div class="grid grid-cols-2 gap-2">
        <button class="flex h-6 min-w-0 items-center justify-center gap-1 rounded-md bg-hover px-1 hover:bg-active" type="button" :disabled="!enabled" data-test-id="photo-cutout" :title="tools.cutout" @click="photo='cutout'">
          <icon-lucide-scan-line class="size-3.5 shrink-0"/><span class="truncate">{{tools.shortCutout}}</span>
        </button>
        <button class="flex h-6 min-w-0 items-center justify-center gap-1 rounded-md bg-hover px-1 hover:bg-active" type="button" :disabled="!enabled" data-test-id="photo-text" :title="tools.text" @click="photo='text'">
          <icon-lucide-scan-text class="size-3.5 shrink-0"/><span class="truncate">{{tools.shortText}}</span>
        </button>
      </div>
      <button type="button" :disabled="!enabled" class="flex h-6 items-center justify-center gap-1.5 rounded-md bg-hover hover:bg-active" data-test-id="photo-trace" @click="stageAction('trace')"><icon-lucide-pen-tool class="size-3.5"/>{{art.trace}}</button>
      <PhotoTools v-if="photo" :key="posterHash" :mode="photo" :node="node" :source="url" :hash="posterHash" @update:open="v=>{if(!v)photo=undefined}"/>
    </template>
    <div class="flex h-6 items-center gap-1">
      <select :class="fields" class="min-w-0 grow" :disabled="!enabled" :aria-label="t.mediaScale" :value="scaleMode" data-test-id="media-scale" @change="chooseMode">
        <option v-for="(label,mode) in modes" :key="mode" :value="mode">{{label}}</option>
      </select>
      <IconButton :label="t.rotate" :disabled="!enabled||!canRotate" class="size-6" data-test-id="media-rotate" @click="rotate"><icon-lucide-rotate-cw class="size-3.5"/></IconButton>
    </div>
    <template v-if="scaleMode==='CROP'&&crop">
      <div v-for="key in cropKeys" :key="key">
        <div class="mb-1 text-muted">{{t[key]}}</div>
        <MediaLevel :field="key" :label="t[key]" :value="crop[key]" :min="key==='zoom'?100:0" :max="key==='zoom'?1200:100"
          :disabled="!enabled||(key==='panX'&&crop.crop.m00>=1)||(key==='panY'&&crop.crop.m11>=1)" @adjust="(n,k)=>changeCrop(key,n,k)"/>
      </div>
    </template>
    <template v-if="scaleMode==='TILE'">
      <span class="text-muted">{{t.tileScale}}</span>
      <MediaLevel field="tile" :label="t.tileScale" :value="(fill.scale??1)*100" :min="1" :max="1000" :disabled="!enabled" @adjust="(n,k)=>set({scale:n/100},k)"/>
    </template>
    <div class="grid grid-cols-2 gap-2">
      <AppPopoverRoot v-for="panel in panels" :key="panel" :open="active===panel" overlay-kind="picker"
        @update:open="v=>{if(v)active=panel;else if(active===panel)active=undefined}">
        <PopoverTrigger as-child>
          <button type="button" :disabled="!enabled" class="flex h-6 min-w-0 items-center gap-1.5 rounded-md bg-hover px-2 text-start hover:bg-active aria-expanded:bg-active"
            :class="{'col-span-2':panel==='adjust'}" :data-effect="panel" :aria-label="t[panel]" :title="t[panel]">
            <span v-if="panel==='overlay'" class="size-3 shrink-0 rounded-full border border-current/20" :style="{background:opacity?color:'linear-gradient(125deg,#ddd 0%,#777 100%)'}"/>
            <icon-lucide-blend v-else-if="panel==='blur'" class="size-3.5 shrink-0"/>
            <icon-lucide-sliders-horizontal v-else class="size-3.5 shrink-0"/>
            <span class="min-w-0 grow truncate">{{t[panel]}}</span>
            <span v-if="panel==='adjust'&&changed||panel==='blur'&&properties.blur||panel==='overlay'&&opacity" class="size-1.5 shrink-0 rounded-full bg-[#0d99ff]"/>
          </button>
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent :class="pop.content" :side="side" :side-offset="panel==='blur'?124:16" align="start" :align-offset="-4" :collision-padding="8"
            :data-effect-panel="panel" data-picker-content :aria-label="t[panel]" @open-auto-focus.prevent @close-auto-focus.prevent
            @pointer-down-outside="outside.onPointerDownOutside" @focus-outside="outside.onFocusOutside">
            <header class="flex h-10 items-center gap-0.5 border-b border-border ps-4 pe-2">
              <strong class="me-auto min-w-0 truncate font-semibold">{{panel==='blur'?t.blurTitle:t[panel]}}</strong>
              <IconButton :label="t.reset" :data-reset-effect="panel" class="size-6" @click="reset(panel)"><icon-lucide-rotate-ccw class="size-3.5"/></IconButton>
              <IconButton :label="common.close" class="size-6" @click="active=undefined"><icon-lucide-x class="size-3.5"/></IconButton>
            </header>
            <div v-if="panel==='adjust'" class="flex max-h-[min(70vh,32rem)] flex-col gap-2 overflow-auto p-4">
              <div class="mb-1 grid grid-cols-3 gap-1">
                <button v-for="(filters,name) in looks" :key="name" type="button" :data-look="name" class="h-6 min-w-0 truncate rounded-md bg-hover px-1 hover:bg-active"
                  @click="set({filters:{...filters}})">{{t[name]}}</button>
              </div>
              <div v-for="key in adjustments" :key="key">
                <div class="mb-0.5 text-muted">{{t[key]}}</div>
                <MediaLevel :field="key" :label="t[key]" :value="(fill.filters?.[key]??0)*100" :min="-100" @adjust="(n,k)=>adjust(key,n,k)"/>
              </div>
            </div>
            <div v-else class="flex flex-col gap-3 p-4">
              <MediaLevel :field="panel" :label="panel==='blur'?t.strength:t.opacity" :value="panel==='blur'?properties.blur:opacity"
                @adjust="(n,k)=>level(panel,n,k)"/>
              <div v-if="panel==='overlay'" class="flex h-6 items-center gap-1 rounded-md bg-hover px-1" dir="ltr">
                <SlideSwatch :node="node" :color="color" :opacity="properties.overlay.a||1" @choose="tint"/>
                <input class="min-w-0 grow bg-transparent px-1 uppercase" maxlength="7" :value="color.slice(1)" :aria-label="t.overlay+' HEX'" data-test-id="overlay-hex"
                  @change="changeColor" @keydown.enter.prevent.stop="($event.target as HTMLInputElement).blur()"/>
                <span class="w-12 shrink-0 text-center text-muted tabular-nums">{{Math.round(opacity)}}%</span>
              </div>
            </div>
          </PopoverContent>
        </PopoverPortal>
      </AppPopoverRoot>
    </div>
  </div>
</template>

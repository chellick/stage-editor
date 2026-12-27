<script setup lang="ts">
import {useClipboard,useObjectUrl} from '@vueuse/core'
import {computed,ref,shallowRef,toRaw,useTemplateRef,watch} from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {artTools,type ArtTool} from '@/app/editor/slides/graphics/tools'
import {startQR,startTex,readGenerated,generate,startPattern,startMesh,levels,motifs,seeds,saveSVG,contrast,type Art,type Seed} from '@/app/editor/slides/graphics/art'
import {defaultDetail,curves,presets,traceSource,vectorize} from '@/app/editor/slides/graphics/trace'
import {meshOn,placeArt} from '@/app/editor/slides/graphics/place'
import {mediaSlide} from '@/app/editor/slides/media/actions'
import {visibleMedia} from '@/app/editor/slides/media/appearance'
import {stageError} from '@/app/stage/session'
import MeshFillPicker from '@/components/fill-picker/mesh/MeshFillPicker.vue'
import {AppDialog} from '@/components/ui/dialog'
import ArtColor from './ArtColor.vue'
import MeshPreview from './MeshPreview.vue'
import TexEditor from './TexEditor.vue'

const open=defineModel<boolean>('open',{default:true})
const {initial}=defineProps<{initial:ArtTool}>()
const store=useEditorStore()
const t=useMessages('graphics'),common=useMessages('common')
const mode=ref(initial)
const slide=mediaSlide(store)
const [selected,...others]=store.getSelectedNodes()
const target=selected&&!others.length&&selected.type!=='SLIDE'?selected:undefined
const state=readGenerated(target)
const storedMesh=meshOn(target)
const qr=ref(state?.type==='qr'?state:startQR())
const tex=ref(state?.type==='tex'?state:startTex(slide))
const texArt=shallowRef<Art>()
const {copy:copySvg,copied}=useClipboard()
const pattern=ref(state?.type==='pattern'?state:startPattern())
const mesh=shallowRef(storedMesh??startMesh('aurora'))
const active=ref<number|null>(4),seed=ref<Seed>('aurora')
const details=ref(defaultDetail())
const updating=computed(()=>!!target&&(state?.type===mode.value||mode.value==='mesh'&&!!storedMesh))
const whole=ref(true)
const aspect=computed(()=>{
 const base=updating.value?target:slide
 return base&&base.width>0&&base.height>0?base.width/base.height:16/9
})
const image=shallowRef<Blob>()
const imageURL=useObjectUrl(image)
const input=useTemplateRef<HTMLInputElement>('input')
const pathResult=shallowRef<Art>()
const issue=ref('')
const busy=ref(false)
const showOriginal=ref(false)
const vector=computed(()=>mode.value==='tex'?texArt.value:mode.value==='trace'?pathResult.value:mode.value==='mesh'?undefined:generate(mode.value==='qr'?qr.value:pattern.value,aspect.value))
const preview=useObjectUrl(computed(()=>mode.value!=='tex'&&vector.value?new Blob([vector.value.svg],{type:'image/svg+xml'}):undefined))
const canInsert=computed(()=>!!slide&&!busy.value&&(mode.value==='mesh'||!!vector.value))
const weak=computed(()=>mode.value==='qr'&&contrast(qr.value.ink,qr.value.paper)<4.5)
const field='h-7 min-w-0 rounded-md bg-hover px-2 text-2xs tabular-nums'
const action='flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-2xs font-medium hover:bg-hover disabled:opacity-40'
const checkers='repeating-conic-gradient(#8882 0% 25%, #0000 0% 50%) 0 0/24px 24px'
const tones={aurora:['#10256B','#797CFA','#89F0BE'],sun:['#30105E','#FE5A5A','#FFF1B3'],inkMesh:['#04080F','#293D57','#668FA6'],candy:['#FC394F','#FFC569','#66CAF3']}
const name=computed(()=>t.value[mode.value])

function prepare(bytes:Uint8Array){
 issue.value=''
 try{image.value=traceSource(bytes)}
 catch(err){image.value=undefined;issue.value=err instanceof Error?err.message:t.value.unavailable}
}
const original=target??slide
const fill=original&&visibleMedia(original)
if(fill?.type==='IMAGE'&&fill.imageHash&&!storedMesh){
 const bytes=store.graph.images.get(fill.imageHash)
 if(bytes)prepare(bytes)
}
async function load(file?:File){
 if(!file)return
 if(file.size>64*1024*1024){image.value=undefined;issue.value=t.value.sourceSize;return}
 try{prepare(new Uint8Array(await file.arrayBuffer()))}
 catch{image.value=undefined;issue.value=t.value.unavailable}
 finally{if(input.value)input.value.value=''}
}
watch([details,image,mode],(_,__,cleanup)=>{
  pathResult.value=undefined;busy.value=false
  const source=image.value
  if(!source||mode.value!=='trace')return
  const controller=new AbortController()
  busy.value=true
  issue.value=''
  const timer=setTimeout(async()=>{
    try{pathResult.value=await vectorize(source,details.value,controller.signal)}
    catch(err){if(!controller.signal.aborted)issue.value=err instanceof Error?err.message:t.value.unavailable}
    finally{if(!controller.signal.aborted)busy.value=false}
  },160)
  cleanup(()=>{clearTimeout(timer);controller.abort()})
},{deep:true,immediate:true})
function choose(name:Seed){seed.value=name;active.value=4;mesh.value=startMesh(name)}
function insert(copy=false){
 if(!canInsert.value||!slide)return
 const existing=updating.value&&!copy?target?.id:undefined
 try{
  if(mode.value==='mesh'){
    placeArt(store,slide.id,{type:'mesh',mesh:toRaw(mesh.value)},whole.value,existing)
  }else if(vector.value){
    const options=mode.value==='tex'?tex.value:mode.value==='qr'?qr.value:mode.value==='pattern'?pattern.value:null
    placeArt(store,slide.id,{type:'shape',source:vector.value,options},whole.value,existing)
  }
  open.value=false
 }catch(err){stageError(err)}
}
function save(){
 if(vector.value)void saveSVG(vector.value,name.value).catch(err=>{if(err?.name!=='AbortError')stageError(err)})
}
</script>
<template>
 <AppDialog v-model:open="open" :heading="name" size="xl" :ui="{content:'w-[min(55rem,94vw)]',body:'flex flex-col overflow-hidden p-0 text-xs text-surface'}">
   <div class="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-4 pb-3">
    <button v-for="tab in artTools" :key="tab" type="button" class="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-2xs text-muted hover:bg-hover aria-pressed:bg-hover aria-pressed:font-medium aria-pressed:text-surface"
      :aria-pressed="mode===tab" :data-art="tab" @click="mode=tab">
      <icon-lucide-qr-code v-if="tab==='qr'" class="size-3.5"/>
      <icon-lucide-sigma v-else-if="tab==='tex'" class="size-3.5"/>
      <icon-lucide-pen-tool v-else-if="tab==='trace'" class="size-3.5"/>
      <icon-lucide-blend v-else-if="tab==='mesh'" class="size-3.5"/>
      <icon-lucide-grip v-else class="size-3.5"/>{{t[tab]}}
    </button>
   </div>
   <TexEditor v-if="mode==='tex'" v-model="tex" v-model:result="texArt" class="h-[min(27rem,60vh)]" @submit="insert(false)" />
   <div v-else class="grid h-[min(27rem,60vh)] min-h-0 grid-cols-[minmax(0,1fr)_16.5rem]">
    <section class="relative flex min-h-0 min-w-0 flex-col items-center justify-center gap-2 overflow-hidden bg-hover p-6" :style="{backgroundImage:checkers}" @dragover.prevent @drop.stop.prevent="mode==='trace'&&load($event.dataTransfer?.files[0])">
      <MeshPreview v-if="mode==='mesh'" v-model="mesh" v-model:point="active" :ratio="aspect"/>
      <template v-else>
        <img v-if="mode==='trace'&&imageURL&&showOriginal" :src="imageURL" class="max-h-full max-w-full object-contain" :alt="t.original"/>
        <img v-else-if="preview" :src="preview" :alt="t.result" data-test-id="art-preview" class="size-full object-contain" :class="mode==='qr'?'max-h-80 max-w-80':''"/>
        <div v-else-if="busy" class="flex items-center gap-2 text-muted" role="status"><icon-lucide-loader-circle class="size-4 animate-spin"/>{{t.busy}}</div>
        <div v-else-if="mode==='trace'" class="flex max-w-72 flex-col items-center gap-3 text-center leading-5 text-muted">
          <icon-lucide-image class="size-7"/><p>{{issue||t.files}}</p>
          <button type="button" :class="action" class="bg-panel" @click="input?.click()">{{t.open}}</button>
        </div>
        <div v-else-if="mode==='qr'" class="flex max-w-60 flex-col items-center gap-3 text-center text-muted">
          <icon-lucide-qr-code class="size-12"/>{{qr.text?t.long:t.targetHint}}
        </div>
        <button v-if="mode==='trace'&&imageURL&&preview" type="button" class="absolute start-3 top-3 flex h-7 items-center gap-2 rounded-md bg-panel px-2 text-2xs shadow-sm"
          data-test-id="art-compare" :aria-pressed="showOriginal" @click="showOriginal=!showOriginal"><icon-lucide-eye class="size-3.5"/>{{showOriginal?t.result:t.original}}</button>
        <span v-if="mode==='trace'&&vector" class="absolute end-3 bottom-3 rounded bg-black/65 px-2 py-1 text-2xs text-white tabular-nums" data-test-id="trace-count">{{t.paths}} · {{vector.count}}</span>
      </template>
    </section>
    <aside class="flex min-h-0 flex-col gap-3 overflow-y-auto border-s border-border p-4 text-2xs [&>*]:shrink-0">
     <template v-if="mode==='qr'">
       <label class="flex flex-col gap-1">{{t.target}}
         <textarea v-model="qr.text" maxlength="1024" spellcheck="false" :placeholder="t.targetHint" data-test-id="art-url" class="h-20 resize-none rounded-md bg-hover p-2 text-xs leading-4" @keydown.meta.enter.prevent="insert(false)"/>
       </label>
       <div class="grid grid-cols-2 gap-2">
         <ArtColor v-model="qr.ink" code="ink" :label="t.ink"/>
         <ArtColor v-model="qr.paper" code="paper" :label="t.paper"/>
       </div>
       <label class="flex items-center justify-between">{{t.size}}<input v-model.number="qr.side" type="number" :class="field" class="w-24" min="128" max="1600"/></label>
       <label class="flex items-center justify-between">{{t.clearance}}<input v-model.number="qr.pad" type="number" :class="field" class="w-24" min="4" max="12"/></label>
       <label class="flex items-center justify-between">{{t.ecc}}<select v-model="qr.level" :class="field" class="w-24"><option v-for="l in levels" :key="l" :value="l">{{l}}</option></select></label>
       <p :class="weak?'text-[#ce4e23]':'text-muted'" class="leading-4">{{weak?t.readable:t.qrHint}}</p>
     </template>
     <template v-if="mode==='pattern'">
       <label class="flex items-center justify-between">{{t.motif}}<select v-model="pattern.motif" data-test-id="pattern-motif" :class="field">
         <option v-for="m in motifs" :key="m" :value="m">{{t[m]}}</option>
       </select></label>
       <div class="grid grid-cols-2 gap-2">
        <ArtColor v-model="pattern.ink" code="ink" :label="t.ink"/>
        <ArtColor v-if="!pattern.transparent" v-model="pattern.paper" code="paper" :label="t.paper"/>
       </div>
       <label class="flex items-center gap-2"><input v-model="pattern.transparent" type="checkbox" class="accent-[#ff5c16]"/>{{t.transparent}}</label>
       <label class="flex flex-col gap-2">{{t.density}} · {{pattern.density}}<input v-model.number="pattern.density" type="range" min="3" max="36" class="accent-[#ff5c16]"/></label>
       <label v-if="pattern.motif!=='squares'" class="flex flex-col gap-2">{{t.weight}} · {{pattern.weight}}<input v-model.number="pattern.weight" type="range" min="1" max="44" class="accent-[#ff5c16]"/></label>
     </template>
     <template v-if="mode==='trace'">
      <input ref="input" type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/gif" class="hidden" data-test-id="trace-file" @change="load(input?.files?.[0])"/>
      <button type="button" :class="action" @click="input?.click()"><icon-lucide-image-plus class="size-4"/>{{t.open}}</button>
      <label class="flex items-center justify-between">{{t.mode}}<select v-model="details.preset" :class="field" data-test-id="trace-mode"><option v-for="p in presets" :key="p" :value="p">{{t[p]}}</option></select></label>
      <label class="flex items-center justify-between">{{t.shape}}<select v-model="details.mode" :class="field"><option v-for="c in curves" :key="c" :value="c">{{t[c]}}</option></select></label>
      <label class="flex flex-col gap-1.5">{{t.detail}} · {{details.max}} px<input v-model.number="details.max" type="range" min="180" max="1280" step="20" class="accent-[#ff5c16]"/></label>
      <template v-if="details.preset==='bw'">
       <label class="flex items-center gap-2"><input v-model="details.adaptive" type="checkbox" class="accent-[#ff5c16]"/>{{t.adaptive}}</label>
       <label v-if="!details.adaptive" class="flex flex-col gap-1.5">{{t.threshold}} · {{details.threshold}}<input v-model.number="details.threshold" type="range" min="5" max="250" class="accent-[#ff5c16]"/></label>
      </template>
      <label v-else class="flex flex-col gap-1.5">{{t.count}} · {{details.colors}}<input v-model.number="details.colors" min="2" max="64" type="range" class="accent-[#ff5c16]"/></label>
      <label class="flex flex-col gap-1.5">{{t.grain}} · {{details.grain}}<input v-model.number="details.grain" min="1" max="24" type="range" class="accent-[#ff5c16]"/></label>
      <p class="leading-4 text-muted">{{t.local}}</p>
     </template>
     <template v-if="mode==='mesh'">
       <div class="grid grid-cols-4 gap-2" :aria-label="t.seed">
         <button v-for="s in seeds" :key="s" type="button" :data-mesh-seed="s" :title="t[s]" :aria-label="t[s]" :aria-pressed="s===seed"
           class="h-7 rounded-lg border border-black/10 ring-offset-1 ring-offset-panel aria-pressed:ring-2 aria-pressed:ring-[#0D99FF]"
           :style="{background:'linear-gradient(125deg,'+tones[s].join(',')+')'}" @click="choose(s)"/>
       </div>
       <MeshFillPicker :mesh="mesh" v-model:point="active" @update="mesh=$event"/>
       <p class="leading-4 text-muted">{{t.meshHint}}</p>
     </template>
     <label v-if="(mode==='mesh'||mode==='pattern')&&!updating" class="flex items-center gap-2">
       <input v-model="whole" type="checkbox" data-test-id="art-full" class="accent-[#ff5c16]"/>{{t.full}}
     </label>
     <p v-if="updating&&mode!=='mesh'" class="leading-4 text-muted">{{t.updateHint}}</p>
    </aside>
   </div>
   <div class="flex h-14 shrink-0 items-center gap-2 border-t border-border px-4">
     <button v-if="mode!=='mesh'" type="button" :class="action" data-test-id="art-save" :disabled="!vector" @click="save"><icon-lucide-download class="size-3.5"/>{{t.download}}</button>
     <button v-if="mode==='tex'" type="button" :class="action" data-test-id="tex-copy" :disabled="!vector" :aria-label="t.texCopy" :title="t.texCopy" @click="vector&&copySvg(vector.svg).catch(stageError)"><icon-lucide-check v-if="copied" class="size-3.5"/><icon-lucide-copy v-else class="size-3.5"/></button>
     <span class="grow"/>
     <button type="button" :class="action" @click="open=false">{{common.cancel}}</button>
     <button v-if="updating" type="button" :class="action" :disabled="!canInsert" @click="insert(true)">{{t.newCopy}}</button>
     <button type="button" class="h-8 rounded-lg bg-[#ff5c16] px-3 text-2xs font-medium text-white hover:bg-[#e65211] disabled:opacity-40" data-test-id="art-insert" :disabled="!canInsert" @click="insert(false)">{{updating?t.update:t.newLayer}}</button>
   </div>
 </AppDialog>
</template>

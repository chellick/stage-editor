<script setup lang="ts">
import {useClipboard,useObjectUrl} from '@vueuse/core'
import {computed,onMounted,onScopeDispose,ref,shallowRef} from 'vue'
import type {SceneNode} from '@open-pencil/scene-graph'
import {useLocale,useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {readLines,replaceSubject,insertReadings,type Reading} from '@/app/editor/slides/media/vision'
import {stageHost,type PhotoMode} from '@/app/stage/host'
import {AppDialog} from '@/components/ui/dialog'

const {node,hash,source,mode}=defineProps<{node:SceneNode;hash:string;source:string;mode:PhotoMode}>()
const open=defineModel<boolean>('open',{default:true})
const t=useMessages('photoTools'),common=useMessages('common')
const store=useEditorStore()
const {locale}=useLocale()
const {copy,copied}=useClipboard()
const task=ref('')
const problem=ref('')
const lines=ref<Reading[]>([])
const bytes=shallowRef<Uint8Array>()
const showOriginal=ref(false)
const area=ref<'transparent'|'light'|'dark'>('transparent')
const areas=['transparent','light','dark'] as const
const group=ref(false)
const focus=ref(-1)
const textMode=computed(()=>mode==='text')
const chosen=computed(()=>lines.value.filter(item=>item.selected&&item.text.trim()))
const valid=computed(()=>!task.value&&!problem.value&&(textMode.value?chosen.value.length>0:!!bytes.value))
const result=useObjectUrl(computed(()=>bytes.value?new Blob([new Uint8Array(bytes.value)],{type:'image/png'}):undefined))
const lighter='flex h-8 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-xs hover:bg-hover disabled:opacity-40'
const tab='flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-2xs hover:bg-hover aria-pressed:bg-[#0d99ff]/10 aria-pressed:text-[#007be5] aria-pressed:font-medium'
const previewColor=computed(()=>area.value==='light'?'#fff':area.value==='dark'?'#1f2022':'repeating-conic-gradient(#ddd 0% 25%, #f6f6f6 25% 50%) 0 0/24px 24px')
async function run(){
 if(!stageHost||task.value)return
 const input=store.graph.images.get(hash)
 if(!input||!input.length){problem.value=t.value.stale;return}
 if(input.length>64*1024*1024){problem.value=t.value.size;return}
 const id=crypto.randomUUID()
 task.value=id
 problem.value=''
 try{
   const output=await stageHost.visionRun({id,input,locale:locale.value,mode})
   if(id!==task.value)return
   if('error' in output){
     if(output.error!=='cancelled')problem.value=output.error==='empty'?(textMode.value?t.value.emptyText:t.value.emptyCut):t.value[output.error]
   }else if('png' in output)bytes.value=output.png
   else{
     lines.value=readLines(output.json)
     if(!lines.value.length)problem.value=t.value.emptyText
   }
 }catch{if(task.value===id)problem.value=t.value.unavailable}
 finally{if(task.value===id)task.value=''}
}
onMounted(run)
onScopeDispose(()=>{
 if(task.value)void stageHost?.visionStop(task.value)
 task.value=''
})
function accept(){
 if(!valid.value)return
 const changed=textMode.value?insertReadings(store,node,hash,lines.value,group.value):
   bytes.value&&replaceSubject(store,node,hash,bytes.value)
 if(changed)open.value=false
 else problem.value=t.value.stale
}
function all(value:boolean){for(const line of lines.value)line.selected=value}
</script>
<template>
  <AppDialog v-model:open="open" :heading="t[mode]" :description="textMode?t.introText:t.introCut" size="lg" :ui="{body:'flex flex-col gap-3 p-4 text-xs'}">
    <div v-if="task" class="flex h-64 flex-col items-center justify-center gap-3" role="status" data-test-id="photo-processing">
      <icon-lucide-loader-circle class="size-6 animate-spin text-muted"/>
      <strong class="font-medium">{{textMode?t.extracting:t.isolating}}</strong>
      <p class="text-2xs text-muted">{{t.firstRun}}</p>
    </div>
    <div v-else-if="problem" class="flex min-h-44 flex-col items-center justify-center gap-3">
      <p role="alert" data-test-id="photo-error">{{problem}}</p>
      <button type="button" :class="lighter" @click="run">{{t.retry}}</button>
    </div>
    <template v-else-if="textMode">
      <div class="grid h-[min(50vh,420px)] grid-cols-[minmax(0,0.96fr)_minmax(0,1.04fr)] gap-4">
        <div class="flex min-h-0 items-center justify-center rounded-lg bg-hover p-2">
          <div class="relative flex max-h-full max-w-full items-center overflow-hidden rounded-sm">
            <img class="block max-h-[min(calc(50vh-16px),404px)] max-w-full object-contain" :src="source" :alt="t.original"/>
            <button type="button" v-for="(line,index) in lines" :key="index" class="absolute border hover:border-[#007be5] hover:bg-[#0d99ff]/30"
              :style="{left:100*line.x+'%',width:100*line.width+'%',top:100*line.y+'%',height:line.height*100+'%'}"
              :class="index===focus?'border-[#0d99ff] bg-[#0d99ff]/25':line.selected?'border-[#0d99ff]/35 bg-[#0d99ff]/10':'border-transparent'"
              :title="line.text" :aria-pressed="line.selected" :aria-label="line.text" @click="line.selected=!line.selected"/>
          </div>
        </div>
        <div class="flex min-h-0 flex-col gap-2">
          <div class="flex h-6 items-center gap-2 text-2xs">
            <span class="me-auto truncate font-semibold tabular-nums">{{t.picked}} · {{chosen.length}} / {{lines.length}}</span>
            <button type="button" class="hover:underline" data-test-id="photo-all" @click="all(true)">{{t.all}}</button>
            <button type="button" class="hover:underline" data-test-id="photo-none" @click="all(false)">{{t.none}}</button>
          </div>
          <div class="min-h-0 grow overflow-y-auto overscroll-contain rounded-md border border-border p-1" @mouseleave="focus=-1">
            <div v-for="(item,i) in lines" :key="i" :data-photo-line="i" class="flex h-8 min-w-0 items-center gap-1 rounded-md px-1 hover:bg-hover" @mouseenter="focus=i">
              <input v-model="item.selected" type="checkbox" class="shrink-0 accent-[#0d99ff]" :aria-label="t.picked+' '+(i+1)"/>
              <input v-model="item.text" class="h-6 min-w-0 flex-1 rounded-sm bg-transparent px-1 focus:ring-1 focus:ring-accent" maxlength="4096"
                :aria-label="t.lines+' '+(i+1)" :title="item.text" :class="item.selected?'text-surface':'text-muted'" @focus="focus=i"/>
            </div>
          </div>
          <span class="text-2xs text-muted">{{t.check}}</span>
        </div>
      </div>
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1">
          <button type="button" :class="tab" data-test-id="photo-layout" :aria-pressed="!group" @click="group=false">{{t.preserve}}</button>
          <button type="button" :class="tab" data-test-id="photo-stack" :aria-pressed="group" @click="group=true">{{t.stack}}</button>
        </div>
        <button type="button" :class="lighter" :disabled="!chosen.length" data-test-id="photo-copy" @click="copy(chosen.map(l=>l.text).join('\n'))">
          <icon-lucide-copy class="size-3.5"/>{{copied?t.copied:t.copy}}
        </button>
      </div>
    </template>
    <template v-else>
      <div class="flex h-[min(56vh,480px)] items-center justify-center overflow-hidden rounded-lg" :style="{background:previewColor}">
        <img :src="showOriginal?source:result" class="block size-full object-contain" :alt="t.result" data-test-id="cutout-preview"/>
      </div>
      <div class="flex h-7 items-center gap-1">
        <button type="button" :class="tab" :aria-pressed="showOriginal" @click="showOriginal=true">{{t.original}}</button>
        <button type="button" :class="tab" :aria-pressed="!showOriginal" @click="showOriginal=false">{{t.result}}</button>
        <span class="me-auto"/>
        <button v-for="key in areas" :key="key" class="size-6 rounded-full border border-border aria-pressed:ring-2 aria-pressed:ring-accent aria-pressed:ring-offset-2"
           type="button" :aria-pressed="area===key" :data-background-preview="key" :title="t[key]" :aria-label="t[key]" @click="area=key"
           :style="{background:key==='light'?'#fff':key==='dark'?'#1f2022':'repeating-conic-gradient(#ddd 0% 25%, #fff 25% 50%) 0 0/12px 12px'}"/>
      </div>
      <small class="text-2xs text-muted">{{t.size}}</small>
    </template>
    <template #footer>
      <button type="button" :class="lighter" @click="open=false">{{common.cancel}}</button>
      <button type="button" class="h-8 rounded-md bg-[#ff5c16] px-4 text-xs font-medium text-white hover:bg-[#ea5111] disabled:opacity-40"
        :disabled="!valid" data-test-id="photo-apply" @click="accept">{{textMode?t.slide:t.replace}}</button>
    </template>
  </AppDialog>
</template>

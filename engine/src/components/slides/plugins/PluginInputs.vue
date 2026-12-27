<script setup lang="ts">
import {computed,nextTick,onScopeDispose,ref,shallowRef,useTemplateRef,watch} from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'
import {errorMessage} from '@open-pencil/std/errors'
import {useEditorStore} from '@/app/editor/active-store'
import {MEDIA_ACCEPT,type PreparedMedia} from '@/app/editor/slides/media/files'
import {importAsset,mediaProgress} from '@/app/editor/slides/media/ingest'
import type {Plugin} from '@/app/editor/slides/plugins/interface'
import {mediaInfo} from '@/app/editor/slides/plugins/media'
import {configOf,type InputResult,type Startup,type Suggestion} from '@/app/editor/slides/plugins/parameters'
import {AppDialog} from '@/components/ui/dialog'
import IconButton from '@/components/ui/button/IconButton.vue'
import {ownStageCommands} from '@/app/stage/session'

const {script}=defineProps<{script:Plugin}>()
const emit=defineEmits<{run:[value:Startup];close:[]}>()
const t=useMessages('plugins')
const common=useMessages('common')
const store=useEditorStore()
const config=configOf(script)
const fields=config.parameters??[]
const progress=mediaProgress(store)
const step=ref(0)
const key=computed(()=>fields[step.value])
const last=computed(()=>step.value===fields.length-1)
const query=ref('')
const focus=ref(-1)
const result=shallowRef<InputResult>({choices:[]})
const busy=ref(false)
const reading=ref(false)
const input=useTemplateRef<HTMLInputElement>('query')
const list=useTemplateRef<HTMLElement>('suggestions')
const file=useTemplateRef<HTMLInputElement>('file')
const answers=shallowRef<Record<string,unknown>>({})
const captions=ref<string[]>([])
const assets=new Map<string,PreparedMedia>()
const picked=shallowRef<PreparedMedia>()
let disposed=false
const selected=computed(()=>result.value.choices[focus.value])
const actionable=computed(()=>key.value.stageType?!!picked.value:!!selected.value||key.value.allowFreeform&&!!query.value.trim())
const canGo=computed(()=>!busy.value&&!reading.value&&!result.value.error&&actionable.value)
const accept=computed(()=>key.value.stageType==='media'?'image/*,'+MEDIA_ACCEPT:key.value.stageType+'/*')
const heading=computed(()=>script.commands?.find(item=>item.command===script.command)?.name??script.name)
const secondary='flex h-8 min-w-0 items-center justify-center gap-1 rounded-md border border-border px-3 text-xs hover:bg-hover disabled:opacity-40'
const main='flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md bg-[#ff5c16] px-4 text-xs font-medium text-white hover:bg-[#e65310] disabled:opacity-40'
function close(){if(reading.value)progress.value?.cancel();emit('close')}
onScopeDispose(()=>{disposed=true;if(reading.value)progress.value?.cancel()})
ownStageCommands(command=>{if(command==='close')close();return true})
watch([step,query],([index,q],_,cleanup)=>{
  focus.value=-1
  const p=fields[index]
  result.value={choices:[]}
  if(!p||p.stageType){busy.value=false;return}
  busy.value=true
  const stop=new AbortController()
  const timer=setTimeout(async()=>{
    try{
      const {suggestions}=await import('@/app/editor/slides/plugins/runtime')
      stop.signal.throwIfAborted()
      const response=await suggestions(store,script,{key:p.key,query:q,parameters:answers.value},stop.signal)
      if(!stop.signal.aborted){
        result.value=response
        if(!p.allowFreeform&&response.choices.length)focus.value=0
      }
    }catch(error){if(!stop.signal.aborted)result.value={choices:[],error:errorMessage(error)}}
    finally{if(!stop.signal.aborted)busy.value=false}
  },q?140:15)
  cleanup(()=>{clearTimeout(timer);stop.abort()})
},{immediate:true})
watch(step,()=>{void nextTick(()=>input.value?.focus())},{immediate:true})
function advance(value:unknown,label:string){
  const name=key.value.key
  const next={...answers.value}
  if(value!==undefined)next[name]=value
  else delete next[name]
  answers.value=next
  captions.value[step.value]=label
  if(last.value){emit('run',{parameters:next,media:new Map(assets)});return}
  query.value=''
  picked.value=undefined
  step.value++
}
function select(item:Suggestion){if(!reading.value&&!result.value.error)advance(item.data,item.name)}
function next(){
  if(!canGo.value)return
  if(picked.value){
    const id=crypto.randomUUID()
    assets.set(id,picked.value)
    advance(mediaInfo(id,picked.value),picked.value.name)
  }else if(selected.value)select(selected.value)
  else advance(query.value,query.value)
}
function back(index:number){
  if(reading.value||index<0||index>=step.value)return
  const earlier=fields.slice(0,index).map(p=>p.key)
  answers.value=Object.fromEntries(Object.entries(answers.value).filter(([k])=>earlier.includes(k)))
  const keep=new Set(Object.values(answers.value).flatMap(value=>value&&typeof value==='object'&&'id' in value?[value.id]:[]))
  for(const id of assets.keys())if(!keep.has(id))assets.delete(id)
  picked.value=undefined
  step.value=index
  query.value=key.value.stageType?'':captions.value[index]??''
  captions.value.length=index
}
function move(direction:number){
  const total=result.value.choices.length
  if(!total)return
  focus.value=focus.value<0?(direction<0?total-1:0):(total+focus.value+direction)%total
  list.value?.children[focus.value]?.scrollIntoView({block:'nearest'})
}
async function pick(){
  const el=file.value
  const source=el?.files?.[0]
  if(!el||!source||reading.value)return
  el.value=''
  reading.value=true
  result.value={choices:[]}
  picked.value=undefined
  try{
    const asset=await importAsset(store,source)
    if(!asset||disposed)return
    if(key.value.stageType!=='media'&&key.value.stageType!==(asset.clip?.settings.kind??'image'))throw Error(t.value.paramPick)
    picked.value=asset
  }catch(error){result.value={choices:[],error:errorMessage(error)}}
  finally{reading.value=false}
}
</script>
<template>
  <AppDialog open size="md" :heading="heading" :description="t.paramTitle" :ui="{body:'flex flex-col gap-3 p-4 text-xs text-surface'}" @update:open="visible=>{if(!visible)close()}">
    <div v-if="captions.length" class="flex flex-wrap gap-1.5">
      <button v-for="(label,i) in captions" :key="fields[i].key" type="button" class="max-w-42 truncate rounded-md bg-hover px-2 py-1 text-2xs hover:text-accent" @click="back(i)">
        {{fields[i].name}} · {{label||'—'}}
      </button>
    </div>
    <div class="flex items-center gap-1.5 font-medium">
      <IconButton v-if="step" class="size-6" :label="t.paramBack" @click="back(step-1)"><icon-lucide-arrow-left class="size-4"/></IconButton>
      <span class="min-w-0 truncate">{{key.name}}</span><span v-if="key.optional" class="text-2xs font-normal text-muted">{{t.paramOptional}}</span>
      <span class="ms-auto text-2xs font-normal tabular-nums text-muted">{{step+1}} / {{fields.length}}</span>
    </div>
    <p v-if="key.description" class="text-2xs leading-4 text-muted">{{key.description}}</p>
    <template v-if="key.stageType">
      <input ref="file" type="file" class="hidden" data-test-id="plugin-input-file" :accept="accept" @change="pick"/>
      <button type="button" class="flex min-h-26 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-3 hover:bg-hover"
        :disabled="reading" data-test-id="plugin-choose-file" @click="file?.click()">
        <icon-lucide-file-up class="size-5 text-muted"/>
        <strong class="max-w-full truncate text-xs">{{picked?.name??t.paramPick}}</strong>
        <span v-if="picked" class="text-2xs tabular-nums text-muted">{{picked.width}} × {{picked.height}} <template v-if="picked.clip">· {{picked.clip.settings.duration.toFixed(1)}}s</template></span>
        <progress v-if="reading" class="h-1 w-full accent-[#ff5c16]" :value="progress?.percent" max="100"/>
      </button>
      <p class="text-2xs leading-4 text-muted">{{t.paramPrivacy}}</p>
    </template>
    <template v-else>
      <input ref="query" v-model="query" class="h-9 rounded-md border border-border px-3 outline-none focus:border-accent" maxlength="12000"
        data-test-id="plugin-input-query" :data-key="key.key" :aria-label="key.name" :placeholder="t.paramPlaceholder"
        @keydown.enter.prevent="next" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)"/>
      <div v-if="result.choices.length" ref="suggestions" class="max-h-60 overflow-y-auto overscroll-contain">
        <button v-for="(item,i) in result.choices" :key="i" type="button" :data-suggestion="i" :aria-pressed="focus===i"
          class="flex w-full min-w-0 items-center gap-2 rounded-md p-2 text-start hover:bg-hover aria-pressed:bg-accent/10 aria-pressed:text-accent" @click="select(item)">
          <img v-if="item.icon" :src="item.icon" alt="" class="size-5 shrink-0 rounded-sm bg-white object-contain p-0.5"/>
          <span class="min-w-0 flex-1 truncate">{{item.name}}</span>
          <span class="max-w-48 truncate text-2xs text-muted">{{item.description}}</span>
          <icon-lucide-corner-down-left v-if="focus===i" class="size-3.5"/>
        </button>
      </div>
      <span v-else-if="!key.allowFreeform&&!busy&&!result.error" class="px-1 text-2xs text-muted">{{query?t.paramEmpty:t.paramRequired}}</span>
      <progress v-if="busy" class="h-0.5 w-full accent-accent"/>
    </template>
    <p v-if="result.error" role="alert" class="select-text text-2xs text-red-500">{{result.error}}</p>
    <template #footer-start>
      <button v-if="config.parameterOnly===false" type="button" :class="secondary" :disabled="reading" @click="emit('run',{})">{{t.paramNoArgs}}</button>
    </template>
    <template #footer>
      <button type="button" :class="secondary" @click="close">{{common.cancel}}</button>
      <button v-if="key.optional" type="button" :class="secondary" :disabled="reading" @click="advance(undefined,'')">{{t.paramSkip}}</button>
      <button type="button" :class="main" :disabled="!canGo" data-test-id="plugin-input-next" @click="next">
        {{last?t.run:t.paramNext}} <icon-lucide-corner-down-left class="size-3.5"/>
      </button>
    </template>
  </AppDialog>
</template>

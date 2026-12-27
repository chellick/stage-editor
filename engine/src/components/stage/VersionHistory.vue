<script setup lang="ts">
import { useObjectUrl } from '@vueuse/core'
import {computed,nextTick,onMounted,ref,shallowRef,useTemplateRef,watch} from 'vue'
import { isAbortError } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'
import type {EditorStore} from '@/app/editor/session'
import {stageError} from '@/app/stage/session'
import {historyScope,savedVersions,saveVersion,versionCover,copyVersion,downloadVersion,restoreVersion,renameVersion,deleteVersion,type StageVersion} from '@/app/stage/versions'
import {AppDialog} from '@/components/ui/dialog'
import IconButton from '@/components/ui/button/IconButton.vue'

const {store,initial='list'}=defineProps<{store?:EditorStore;initial?:'new'|'list'}>()
const emit=defineEmits<{close:[]}>()
const automatic=defineModel<boolean>('automatic',{default:false})
const t=useMessages('versions')
const common=useMessages('common')
const open=ref(true)
const all=ref(!store)
const query=ref('')
const scope=computed(()=>store?historyScope(store):'')
const loading=ref(true)
const busy=ref(false)
const entries=shallowRef<StageVersion[]>([])
const name=ref('')
const notes=ref('')
const nameInput=useTemplateRef<HTMLInputElement>('nameInput')
const currentId=ref('')
const preview=shallowRef<Blob>()
const cover=useObjectUrl(preview)
const mode=ref<'list'|'new'|'edit'|'delete'|'restore'>(initial)
const matching=computed(()=>{
  const text=query.value.toLocaleLowerCase().trim()
  return entries.value.filter(e=>(all.value||scope.value===e.scope)&&
    (!text||[e.name,e.description,e.document].some(value=>value.toLocaleLowerCase().includes(text))))
})
const current=computed(()=>matching.value.find(x=>x.id===currentId.value)??matching.value[0])
const writing=computed(()=>mode.value==='new'||mode.value==='edit')
const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
const small='flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border px-2.5 text-2xs font-medium hover:bg-hover disabled:opacity-40'
const main='flex h-8 items-center justify-center gap-1.5 rounded-md bg-[#ed5615] px-3 text-xs font-medium text-white hover:bg-[#d6490d] disabled:opacity-40'
const field='w-full rounded-md border border-border bg-hover/60 px-2.5 py-2 text-xs outline-none focus:border-accent'
function select(item:StageVersion){
  currentId.value=item.id
  mode.value='list'
}
function form(next:'new'|'edit'){
  mode.value=next
  name.value=next==='edit'?current.value?.name??'':''
  notes.value=next==='edit'?current.value?.description??'':''
  void nextTick(()=>{nameInput.value?.focus();nameInput.value?.select()})
}
function size(n:number){
  return n>1_048_576?(n/1_048_576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB'
}
async function load(){
  try{
    entries.value=await savedVersions()
    if(!matching.value.length&&entries.value.length&&mode.value==='list'&&!query.value)all.value=true
  }catch(error){stageError(error)}
  finally{loading.value=false}
}
watch(()=>current.value?.id,async id=>{
  preview.value=undefined
  if(!id)return
  try{
    const image=await versionCover(id)
    if(current.value?.id===id)preview.value=image
  }catch(error){stageError(error)}
})
async function run(action:'save'|'download'|'delete'|'copy'|'restore'){
  if(busy.value)return
  busy.value=true
  const entry=current.value
  try{
    if(action==='save'){
      const fields={name:name.value,description:notes.value}
      if(!fields.name.trim())return
      if(mode.value==='new'&&store){
        const version=await saveVersion(store,fields)
        all.value=false
        currentId.value=version.id
      }else if(entry)await renameVersion(entry.id,fields)
      query.value=''
    }else if(entry){
      if(action==='copy'){await copyVersion(entry);emit('close');return}
      if(action==='download'){await downloadVersion(entry);return}
      if(action==='delete')await deleteVersion(entry.id)
      if(action==='restore'&&store){
        await restoreVersion(store,entry)
        emit('close')
        return
      }
    }
    mode.value='list'
    await load()
  }catch(error){if(!isAbortError(error))stageError(error)}
  finally{busy.value=false}
}
onMounted(()=>{void load();if(initial==='new')form('new')})
watch(open,value=>{if(!value)emit('close')})
</script>
<template>
  <AppDialog :open="open" :heading="t.title" :description="t.storage" size="xl" height="tall" :show-close="!busy" :ui="{body:'flex overflow-hidden p-0 text-surface'}" @update:open="!busy&&(open=$event)">
    <div data-test-id="version-library" class="flex min-h-0 min-w-0 flex-1 text-xs">
      <aside class="flex w-[32%] min-w-[13rem] shrink-0 flex-col gap-2 border-e border-border p-3">
        <button v-if="store" type="button" data-test-id="create-version" :class="main" :disabled="busy" @click="form('new')"><icon-lucide-plus class="size-4"/>{{t.newVersion}}</button>
        <div v-if="store" class="flex gap-0.5 rounded-lg bg-hover p-0.5 text-2xs">
          <button v-for="group in [false,true]" :key="String(group)" type="button" :disabled="busy" :data-version-group="group?'all':'current'" :aria-pressed="group===all" class="h-7 min-w-0 flex-1 truncate rounded-md px-1 aria-pressed:bg-panel aria-pressed:shadow-xs" @click="all=group;mode='list'">{{group?t.all:t.current}}</button>
        </div>
        <input v-model="query" type="search" data-test-id="version-search" :class="field" :placeholder="t.search" :disabled="busy" @input="mode='list'"/>
        <div class="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-1">
          <button v-for="entry in matching" :key="entry.id" type="button" class="flex shrink-0 flex-col gap-1 rounded-lg px-3 py-2 text-start hover:bg-hover aria-pressed:bg-accent/15" :data-version="entry.id" :disabled="busy" :aria-pressed="entry===current&&mode!=='new'" @click="select(entry)">
            <span class="max-w-full truncate font-semibold">{{entry.name}}</span>
            <span v-if="all" class="max-w-full truncate text-2xs text-muted">{{entry.document}}</span>
            <span class="text-2xs tabular-nums text-muted">{{date.format(entry.saved)}}</span>
          </button>
          <p v-if="!matching.length" class="p-3 text-2xs text-muted">{{loading?t.loading:t.empty}}</p>
        </div>
        <label v-if="store" class="flex shrink-0 items-start gap-2 border-t border-border pt-3 text-2xs text-muted" :title="t.policy">
          <input v-model="automatic" type="checkbox" class="mt-0.5"/><span>{{t.keep}}<small v-if="automatic" class="mt-1 block text-3xs">{{t.policy}}</small></span>
        </label>
      </aside>
      <section v-if="writing" class="flex flex-1 flex-col gap-4 overflow-auto p-6">
        <h2 class="text-base font-semibold">{{mode==='new'?t.newVersion:t.rename}}</h2>
        <span class="max-w-xl text-xs leading-5 text-muted">{{mode==='new'?t.description:current?.document}}</span>
        <label class="flex flex-col gap-2 font-medium">{{t.name}}
          <input ref="nameInput" v-model="name" :class="field" data-test-id="version-name" type="text" maxlength="160" :placeholder="t.draft" :disabled="busy" @keydown.enter.prevent.stop="run('save')"/>
        </label>
        <label class="flex flex-col gap-2 font-medium">{{t.notes}}
          <textarea v-model="notes" data-test-id="version-notes" :class="field" class="min-h-24 resize-y font-normal" maxlength="2400" rows="4" :placeholder="t.hint" :disabled="busy"/>
        </label>
        <div class="mt-auto flex items-center justify-end gap-2">
          <button type="button" :class="small" :disabled="busy" @click="mode='list'">{{common.cancel}}</button>
          <button type="button" data-test-id="save-version" :class="main" :disabled="busy||!name.trim()" @click="run('save')">{{busy?t.busy:mode==='new'?t.save:common.save}}</button>
        </div>
      </section>
      <section v-else-if="current" class="flex min-w-0 flex-1 flex-col gap-4 overflow-auto p-6">
        <div class="flex items-center gap-2"><h2 class="min-w-0 flex-1 truncate text-base font-semibold" data-test-id="version-heading">{{current.name}}</h2>
          <IconButton data-test-id="rename-version" :label="t.rename" :disabled="busy" @click="form('edit')"><icon-lucide-pencil class="size-4"/></IconButton>
          <IconButton data-test-id="remove-version" :label="t.delete" :disabled="busy" @click="mode='delete'"><icon-lucide-trash-2 class="size-4"/></IconButton>
        </div>
        <div class="flex min-h-32 flex-1 items-center justify-center overflow-hidden rounded-xl border border-border bg-hover p-4">
          <img v-if="cover" data-test-id="version-cover" :src="cover" alt="" class="h-full w-full object-contain drop-shadow-sm"/>
          <icon-lucide-gallery-horizontal-end v-else class="size-12 text-muted"/>
        </div>
        <div class="flex flex-wrap gap-2 text-2xs text-muted"><strong class="truncate text-surface">{{current.document}}</strong><span>·</span><span>{{t.slides}} {{current.slides}}</span><span>·</span><span>{{size(current.size)}}</span><span class="ms-auto">{{date.format(current.saved)}}</span></div>
        <p v-if="current.description" class="max-h-24 overflow-y-auto leading-5 whitespace-pre-wrap">{{current.description}}</p>
        <div v-if="mode==='restore'||mode==='delete'" class="flex flex-col gap-3 rounded-lg bg-hover p-3 leading-5">
          <span>{{mode==='restore'?t.restoreConfirm:t.deleteConfirm}}</span>
          <div class="flex justify-end gap-2"><button type="button" :class="small" :disabled="busy" @click="mode='list'">{{common.cancel}}</button>
            <button type="button" :class="main" data-test-id="version-confirm" :disabled="busy" @click="run(mode==='restore'?'restore':'delete')">{{busy?t.loading:mode==='restore'?t.restore:t.delete}}</button></div>
        </div>
        <div v-else class="flex flex-wrap items-center justify-end gap-2">
          <button type="button" :class="small" data-test-id="download-version" :disabled="busy" @click="run('download')">{{t.download}}</button>
          <button type="button" :class="small" data-test-id="copy-version" :disabled="busy" @click="run('copy')">{{t.copy}}</button>
          <button v-if="store&&current.scope===scope&&!store.state.roomKeepsEdits" type="button" :class="main" data-test-id="restore-version" :disabled="busy" @click="mode='restore'">{{t.restore}}</button>
        </div>
      </section>
      <div v-else class="m-auto flex flex-col items-center gap-3 p-4 text-muted"><icon-lucide-history class="size-8"/><p>{{loading?t.loading:t.empty}}</p></div>
    </div>
  </AppDialog>
</template>

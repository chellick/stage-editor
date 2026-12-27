<script setup lang="ts">
import {computed,ref,shallowRef,useTemplateRef,watch} from 'vue'
import {resolveEditorProfile} from '@open-pencil/core'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {errorMessage,isAbortError} from '@open-pencil/std/errors'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {applyTheme,slideTheme,readTheme} from '@/app/editor/slides/themes'
import {freeTheme,palette,swatches,textWith} from '@/app/editor/slides/themes/presets'
import {
  savedStyles,loadStyles,publishStyle,styleVersions,styleChanges,exportStyle,importStyle,
  removeStyle,useSavedStyle,type ThemeRevision
} from '@/app/editor/slides/themes/library'
import {AppDialog} from '@/components/ui/dialog'
import IconButton from '@/components/ui/button/IconButton.vue'
import FontSample from '@/components/font-picker/FontSample.vue'

const open=defineModel<boolean>('open',{required:true})
const {slideId}=defineProps<{slideId:string}>()
const store=useEditorStore()
const t=useMessages('slideLibrary')
const common=useMessages('common')
const search=ref('')
const pick=ref('')
const name=ref('')
const input=useTemplateRef<HTMLInputElement>('input')
const fault=ref('')
const deleting=ref(false)
const pending=ref(false)
const versions=shallowRef<ThemeRevision[]>([])
const revision=ref(0)
const slide=useSceneComputed(()=>store.graph.getNode(slideId))
const editable=useSceneComputed(()=>{
  const profile=resolveEditorProfile(store.state)
  return slide.value?.type==='SLIDE'&&!slide.value.locked&&profile.edits&&profile.layerEdits==='all'&&!store.state.presentation
})
const current=useSceneComputed(()=>slideTheme(store.graph,slide.value))
const inFile=useSceneComputed(()=>{
  const found=new Map<string,string[]>()
  if(!open.value)return found
  for(const s of slideRows(store.graph,store.state.currentPageId).flat()){
    const item=readTheme(s)
    if(!item?.library||s.locked)continue
    if(!found.has(item.library))found.set(item.library,[])
    found.get(item.library)?.push(s.id)
  }
  return found
})
const source=computed(()=>savedStyles.value.find(s=>s.id===current.value.library))
const available=computed(()=>{
  const q=search.value.toLocaleLowerCase().trim()
  if(!q)return savedStyles.value
  return savedStyles.value.filter(s=>[s.theme.name,...s.theme.styles.map(a=>a.family)].some(x=>x.toLocaleLowerCase().includes(q)))
})
const selected=computed(()=>savedStyles.value.find(s=>s.id===pick.value))
const shown=computed(()=>versions.value.find(row=>row.number===revision.value)??selected.value)
const theme=computed(()=>shown.value?.theme??current.value)
const heading=computed(()=>textWith(theme.value,'title'))
const primary='inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#ff5c16] px-3 text-2xs font-medium text-white hover:bg-[#e65211] disabled:opacity-40'
const button='inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-2xs font-medium hover:bg-hover disabled:opacity-40'
const linked=computed(()=>selected.value?inFile.value.get(selected.value.id)??[]:[])
const held=useSceneComputed(()=>{
  const node=linked.value[0]?store.graph.getNode(linked.value[0]):undefined
  return node&&slideTheme(store.graph,node)
})
const changes=computed(()=>held.value&&shown.value?styleChanges(held.value,shown.value.theme):[])
const update=computed(()=>!!selected.value&&!!held.value&&(held.value.revision??0)<selected.value.number)
const dirty=computed(()=>!!source.value&&source.value.number===current.value.revision&&styleChanges(current.value,source.value.theme).length>0)
const divergence=computed(()=>held.value&&versions.value.find(v=>v.number===held.value?.revision))
const altered=computed(()=>held.value&&divergence.value&&styleChanges(held.value,divergence.value.theme).length>0)
const old=computed(()=>!!shown.value&&shown.value.number!==selected.value?.number)
const target=computed(()=>current.value.library&&source.value?.number===current.value.revision?source.value:undefined)

watch(open,visible=>{
  if(!visible){pick.value='';versions.value=[];return}
  name.value=current.value.name
  search.value=''
  fault.value=''
  deleting.value=false
  void run(async()=>{
    await loadStyles(true)
    if(open.value)pick.value=source.value?.id??''
  })
},{immediate:true})
watch(selected,async row=>{
  deleting.value=false
  versions.value=[]
  revision.value=0
  if(!row)return
  try{
    const list=await styleVersions(row.id)
    if(selected.value===row)versions.value=list
  }catch(error){fault.value=errorMessage(error)}
})
async function run(action:()=>Promise<void>){
  if(pending.value)return
  fault.value=''
  pending.value=true
  try{await action()}catch(error){if(!isAbortError(error))fault.value=errorMessage(error)}
  finally{pending.value=false}
}
function save(replace=false){
  if(!editable.value||!name.value.trim())return
  const id=slideId
  const graph=store.graph
  const original=current.value
  void run(async()=>{
    const row=await publishStyle({...original,name:name.value.trim()},replace?target.value:undefined)
    if(!open.value||id!==slideId||graph!==store.graph)return
    await useSavedStyle(store,id,row,'linked',true)
    pick.value=row.id
    search.value=''
  })
}
function apply(scope:'linked'|'selection'|'all'){
  if(!editable.value||!selected.value)return
  const id=scope==='linked'?linked.value[0]:slideId
  if(!id)return
  const row=selected.value
  void run(async()=>{
    await useSavedStyle(store,id,row,scope)
    open.value=false
  })
}
function detach(){
  if(!editable.value)return
  applyTheme(store,slideId,freeTheme(current.value),'current')
  open.value=false
}
function importFile(){
  const file=input.value?.files?.[0]
  if(input.value)input.value.value=''
  if(!file)return
  void run(async()=>{
    const row=await importStyle(file)
    search.value=''
    pick.value=row.id
  })
}
function restore(){
  const latest=selected.value,version=shown.value
  if(!latest||!version||!old.value)return
  void run(async()=>{await publishStyle(version.theme,latest);revision.value=0})
}
function forget(){
  const row=selected.value
  if(!row)return
  void run(async()=>{
    await removeStyle(row)
    deleting.value=false
    pick.value=''
  })
}
function status(row:ThemeRevision){
  const first=inFile.value.get(row.id)?.at(0)
  const node=first&&store.graph.getNode(first)
  if(!node)return ''
  return (readTheme(node)?.revision??0)<row.number?t.value.newVersion:t.value.ready
}
</script>
<template>
  <AppDialog v-model:open="open" data-test-id="style-library" :heading="t.styles" :description="t.stylesHint"
    size="lg" :show-close="!pending"
    :ui="{content:'h-[min(85vh,36rem)] w-[min(94vw,48rem)]',body:'flex overflow-hidden p-0 text-2xs text-surface'}">
    <aside class="flex w-[31%] min-w-40 shrink-0 flex-col gap-2 border-e border-border p-2">
      <label class="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-hover px-2">
        <icon-lucide-search class="size-3.5 shrink-0 text-muted"/>
        <input v-model="search" data-test-id="style-search" class="min-w-0 flex-1 bg-transparent" type="search" :placeholder="t.search"/>
      </label>
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <button type="button" class="flex h-12 w-full items-center gap-2 rounded-md px-2 text-start hover:bg-hover aria-pressed:bg-hover"
          :aria-pressed="!selected" data-test-id="style-current" @click="pick=''">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-panel"><icon-lucide-presentation class="size-4"/></span>
          <span class="truncate font-medium">{{t.current}}<span class="block truncate text-3xs font-normal text-muted">{{current.name}}</span></span>
        </button>
        <h4 class="mt-1 border-t border-border px-2 pt-3 pb-1.5 font-medium text-muted">{{t.local}}</h4>
        <button v-for="row in available" :key="row.id" type="button" class="flex h-12 w-full items-center gap-2 rounded-md px-2 text-start hover:bg-hover aria-pressed:bg-hover"
          :data-style-card="row.id" :aria-pressed="selected?.id===row.id" @click="pick=row.id">
          <span class="flex h-8 w-9 shrink-0 overflow-hidden rounded border border-border">
            <span v-for="(hex,i) in swatches(row.theme)" :key="i" class="min-w-0 flex-1" :style="{backgroundColor:hex}"/>
          </span>
          <span class="min-w-0 grow truncate font-medium">{{row.theme.name}}
            <span class="block truncate text-3xs font-normal" :class="status(row)===t.newVersion?'text-[#f65d1c]':'text-muted'">
              v{{row.number}} · {{status(row)||row.theme.styles[0].family}}
            </span>
          </span>
          <icon-lucide-check v-if="row.id===current.library" class="size-3.5 shrink-0"/>
        </button>
        <p v-if="!available.length" class="px-2 py-4 text-muted">{{search?t.empty:t.none}}</p>
      </div>
      <input ref="input" type="file" accept=".json,application/json" class="hidden" data-test-id="style-file" @change="importFile"/>
      <button type="button" :class="button" :disabled="pending" data-test-id="style-import" @click="input?.click()"><icon-lucide-upload class="size-3.5"/>{{t.import}}</button>
    </aside>
    <div class="flex min-w-0 grow flex-col">
      <div class="flex h-12 shrink-0 items-center gap-2 px-4">
        <template v-if="selected&&shown">
          <h3 class="min-w-0 grow truncate text-xs font-semibold">{{theme.name}}</h3>
          <select v-if="versions.length>1" v-model="revision" :aria-label="t.history" data-test-id="style-history" class="max-w-[46%] truncate rounded-md bg-hover p-1.5">
            <option v-for="row in versions" :key="row.number" :value="row.number===selected.number?0:row.number">v{{row.number}} · {{new Date(row.saved).toLocaleDateString()}}</option>
          </select>
          <span v-else class="text-muted">v{{shown.number}}</span>
          <IconButton :label="t.export" class="size-7" data-test-id="style-export" :disabled="pending" @click="run(()=>exportStyle(shown as ThemeRevision))"><icon-lucide-download class="size-3.5"/></IconButton>
          <IconButton :label="t.delete" class="size-7" data-test-id="style-delete" :disabled="pending" @click="deleting=!deleting"><icon-lucide-trash-2 class="size-3.5"/></IconButton>
        </template>
        <label v-else class="flex min-w-0 flex-1 items-center gap-3">
          <span class="shrink-0 font-medium">{{t.name}}</span>
          <input v-model="name" class="h-7 min-w-0 flex-1 rounded-md border border-border px-2 focus:border-accent" maxlength="80" data-test-id="style-name" @keydown.enter.prevent="save(!!target)"/>
        </label>
      </div>
      <div class="flex min-h-0 grow flex-col gap-3 overflow-y-auto px-4 pb-4">
        <div class="relative flex h-36 shrink-0 flex-col justify-center overflow-hidden rounded-lg border border-black/10 px-[6%]" :style="{backgroundColor:palette(theme,'paper'),color:palette(theme,'ink')}">
          <div class="absolute end-[-3%] top-[-33%] aspect-square w-[39%] rounded-full" :style="{backgroundColor:palette(theme,'subtle')}"/>
          <div class="absolute end-[11%] bottom-[-18%] aspect-square w-[30%] rounded-full" :style="{backgroundColor:palette(theme,'accent')}"/>
          <div class="relative w-[65%] truncate text-3xl leading-tight" :style="{fontWeight:heading.weight,letterSpacing:heading.tracking/100+'em',fontStyle:heading.italic?'italic':'normal'}">
            <FontSample :family="heading.family" :text="selected?theme.name:name||theme.name"/>
          </div>
          <div class="relative mt-2 w-[60%] truncate text-xs"><FontSample :family="textWith(theme,'body').family" :text="textWith(theme,'body').family+' · Aa Бб 0123'"/></div>
        </div>
        <div v-if="selected&&held" class="flex flex-col gap-1.5 rounded-md bg-hover p-2.5">
          <div class="flex flex-wrap justify-between gap-1 font-medium">
            <strong>{{update?t.newVersion:altered?t.locally:t.ready}}</strong>
            <span class="font-normal text-muted">{{t.using}} · {{linked.length}}</span>
          </div>
          <p v-if="altered" class="text-muted">{{t.diffLocal}}</p>
          <div v-if="changes.length" data-test-id="style-diff" class="flex flex-col gap-1 border-t border-border pt-2">
            <div v-for="(change,i) in changes" :key="i" class="grid grid-cols-[21%_1fr_auto_1fr] items-center gap-1.5 text-3xs">
              <strong class="truncate">{{change.name}}</strong>
              <span class="truncate text-muted" :title="change.prev">{{change.prev}}</span>
              <icon-lucide-arrow-right class="size-3 text-muted"/>
              <span class="truncate" :title="change.next">{{change.next}}</span>
            </div>
          </div>
        </div>
        <p v-else-if="!selected&&dirty" class="text-muted">{{t.change}}</p>
        <h4 class="font-semibold">{{t.colors}} · {{theme.paints.length}}</h4>
        <div class="flex flex-wrap gap-1.5">
          <span v-for="paint in theme.paints" :key="paint.id" class="size-5 rounded-[0.3rem] border border-black/10" :style="{backgroundColor:paint.hex,opacity:paint.alpha??1}" :title="paint.name+' · '+paint.hex"/>
        </div>
        <section>
          <h4 class="py-1 font-semibold">{{t.type}} · {{theme.styles.length}}</h4>
          <div v-for="level in theme.styles" :key="level.id" class="flex h-7 items-center gap-2">
            <div class="w-6 shrink-0 text-sm" :style="{fontWeight:level.weight,fontStyle:level.italic?'italic':'normal'}"><FontSample :family="level.family" text="Ag"/></div>
            <span class="min-w-0 grow truncate">{{level.name}}</span>
            <span class="max-w-[45%] truncate text-muted">{{level.family}}</span>
            <span class="w-7 text-end tabular-nums">{{Number(level.size.toFixed(1))}}</span>
          </div>
        </section>
      </div>
      <p v-if="fault" role="alert" class="m-2 text-error">{{fault}}</p>
      <div v-if="deleting" class="flex shrink-0 flex-col gap-2 border-t border-border p-3">
        {{t.confirm}}
        <div class="flex justify-end gap-2">
          <button type="button" :class="button" @click="deleting=false">{{common.cancel}}</button>
          <button type="button" class="text-error" :class="button" :disabled="pending" data-test-id="style-delete-confirm" @click="forget">{{t.delete}}</button>
        </div>
      </div>
      <div v-else class="flex min-h-14 shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-2">
        <template v-if="!selected">
          <button v-if="current.library" type="button" class="me-auto text-muted hover:text-surface" :disabled="pending||!editable" data-test-id="style-unlink" @click="detach">{{t.discard}}</button>
          <button type="button" :class="target?button:primary" :disabled="pending||!editable||!name.trim()" data-test-id="style-save" @click="save(false)">{{target?t.new:t.save}}</button>
          <button v-if="target" type="button" :class="primary" data-test-id="style-replace" :disabled="pending||!editable||!name.trim()||(!dirty&&name===current.name)" @click="save(true)">{{t.replace}}</button>
        </template>
        <button v-else-if="old" type="button" :class="primary" data-test-id="style-revert" :disabled="pending" @click="restore">{{t.restore}} · v{{shown?.number}}</button>
        <button v-else-if="update||altered" type="button" :class="primary" data-test-id="style-update" :disabled="pending||!editable" @click="apply('linked')">{{update?t.update:t.refresh}} · {{linked.length}}</button>
        <template v-else>
          <button v-if="current.library===selected.id" type="button" class="me-auto text-muted hover:text-surface" :disabled="pending||!editable" data-test-id="style-unlink" @click="detach">{{t.discard}}</button>
          <button type="button" :class="button" data-test-id="style-all" :disabled="pending||!editable" @click="apply('all')">{{t.all}}</button>
          <button type="button" :class="primary" data-test-id="style-apply" :disabled="pending||!editable" @click="apply('selection')">{{t.apply}}</button>
        </template>
      </div>
    </div>
  </AppDialog>
</template>

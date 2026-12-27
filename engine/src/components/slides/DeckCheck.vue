<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,shallowRef,useTemplateRef} from 'vue'
import {errorMessage,isAbortError} from '@open-pencil/std/errors'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {BACKGROUND_MEDIA_ACCEPT,MEDIA_ACCEPT} from '@/app/editor/slides/media/files'
import {inspectSlides,type Issue,type Report,type Severity} from '@/app/editor/slides/preflight/scan'
import {goToIssue,repairIssue,saveReport} from '@/app/editor/slides/preflight/repair'
import {stageAction} from '@/app/stage/session'
import {AppDialog} from '@/components/ui/dialog'
import IconButton from '@/components/ui/button/IconButton.vue'

const open=defineModel<boolean>('open',{default:false})
const t=useMessages('preflight')
const fonts=useMessages('replaceFonts')
const messages=useMessages('slides')
const store=useEditorStore()
const report=shallowRef<Report>()
const failure=ref('')
const busy=ref(false)
const fraction=ref(0)
const revision=ref(0)
const page=ref('')
const fixed=ref(false)
const uploading=useTemplateRef<HTMLInputElement>('input')
const uploadTarget=shallowRef<Issue>()
const edit=shallowRef<Issue>()
const destination=ref('')
const list=useTemplateRef<HTMLElement>('list')
const filters=['all','errors','warnings','notes'] as const
const filter=ref<'all'|Severity>('all')
const stale=computed(()=>!!report.value&&(revision.value!==store.state.sceneVersion||page.value!==store.state.currentPageId))
const selected=computed(()=>report.value?.issues.filter(i=>filter.value==='all'||i.level===filter.value)??[])
const limit=ref(80)
const visible=computed(()=>selected.value.slice(0,limit.value))
const count=computed(()=>{
  const counts={all:0,errors:0,warnings:0,notes:0}
  for(const item of report.value?.issues??[]){counts[item.level]++;counts.all++}
  return counts
})
const stats=computed(()=>{
  const r=report.value
  if(!r)return []
  const mb=r.bytes/1048576
  return [
    {key:'slides',title:t.value.slides,n:r.slides.length+' / '+r.total},
    {key:'media',title:t.value.media,n:r.media},
    {key:'links',title:t.value.links,n:r.links},
    {key:'fonts',title:t.value.fonts,n:r.fonts},
    {key:'size',title:t.value.size,n:mb>1024?(mb/1024).toFixed(2)+' GB':mb>=1?mb.toFixed(1)+' MB':Math.ceil(r.bytes/1024)+' KB'},
    {key:'notes',title:t.value.noNotes,n:r.withNotes}
  ]
})
const button='inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2.5 font-medium text-surface hover:bg-hover disabled:opacity-40'
const main='inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-accent px-3 font-medium text-white hover:brightness-95 disabled:opacity-40'
const abort=new AbortController()
function reset(){
  if(list.value)list.value.scrollTop=0
  limit.value=80
  edit.value=undefined
}
function more(){
  const el=list.value
  if(el&&el.scrollHeight-el.scrollTop<el.clientHeight+240)limit.value+=80
}
async function scan(changed=false){
  busy.value=true
  failure.value=''
  fixed.value=changed
  fraction.value=0
  edit.value=undefined
  if(!changed)reset()
  const generation=store.state.sceneVersion
  const current=store.state.currentPageId
  try{
    report.value=await inspectSlides(store,abort.signal,value=>{fraction.value=value})
    revision.value=generation
    page.value=current
  }catch(error){if(!isAbortError(error))failure.value=errorMessage(error)}
  finally{busy.value=false}
}
onBeforeUnmount(()=>abort.abort())
onMounted(()=>scan())

function visit(item:Issue,command?:string){
  if(!goToIssue(store,item)){failure.value=t.value.alreadyFixed;return}
  open.value=false
  if(command)void nextTick(()=>stageAction(command))
}
function choose(issue:Issue){
  edit.value=edit.value===issue?undefined:issue
  destination.value=''
}
async function repair(issue:Issue,link='',file?:File){
  if(stale.value||busy.value)return
  if(issue.fix==='replaceClip'&&!file){
    uploadTarget.value=issue
    await nextTick()
    uploading.value?.click()
    return
  }
  busy.value=true
  failure.value=''
  try{
    const success=await repairIssue(store,issue,link,file)
    if(!success){failure.value=t.value.alreadyFixed;return}
    await nextTick()
    await scan(true)
  }catch(error){if(!isAbortError(error))failure.value=errorMessage(error)}
  finally{busy.value=false}
}
function replace(){
  const file=uploading.value?.files?.item(0)
  const target=uploadTarget.value
  if(uploading.value)uploading.value.value=''
  uploadTarget.value=undefined
  if(target&&file)void repair(target,'',file)
}
async function save(){
  if(!report.value||busy.value)return
  failure.value=''
  try{await saveReport(report.value)}
  catch(error){if(!isAbortError(error))failure.value=errorMessage(error)}
}
</script>
<template>
  <AppDialog v-model:open="open" :heading="t.title" :description="t.hint" data-test-id="deck-check"
    :ui="{content:'h-[min(85vh,39rem)] w-[min(94vw,48rem)]',body:'flex flex-col overflow-hidden p-0 text-2xs text-surface'}">
    <input ref="input" type="file" data-test-id="check-media-file" class="hidden"
      :accept="uploadTarget?.nodeId===uploadTarget?.slideId?BACKGROUND_MEDIA_ACCEPT:BACKGROUND_MEDIA_ACCEPT+','+MEDIA_ACCEPT" @change="replace"/>
    <section v-if="report" class="grid shrink-0 grid-cols-3 gap-y-3 border-b border-border bg-hover/40 px-2 py-4 sm:grid-cols-6" data-test-id="check-stats">
      <div v-for="stat in stats" :key="stat.key" class="flex flex-col gap-1 border-s border-border px-3 first:border-s-0">
        <strong class="text-sm font-semibold tabular-nums" :data-check-stat="stat.key">{{stat.n}}</strong>
        <span class="text-3xs leading-tight text-muted">{{stat.title}}</span>
      </div>
    </section>
    <div v-if="report" class="flex shrink-0 items-center gap-1 px-4 py-2">
      <button v-for="key in filters" :key="key" type="button" class="flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-hover aria-pressed:bg-hover aria-pressed:font-semibold"
        :aria-pressed="filter===key" :data-check-filter="key" @click="filter=key;reset()">
        {{t[key]}} <span class="font-normal text-muted tabular-nums">{{count[key]}}</span>
      </button>
      <span class="ms-auto flex items-center gap-1 text-[10px] text-muted">
        <icon-lucide-shield-check class="size-3.5"/>{{t.scanNotes}}
      </span>
    </div>
    <div v-if="busy" class="h-0.5 shrink-0 bg-hover" role="progressbar" :aria-label="t.scanning" :aria-valuenow="fraction*100">
      <div class="h-full bg-accent" :style="{width:fraction*100+'%'}"/>
    </div>
    <div v-if="failure" role="alert" class="px-5 py-2 text-error">{{failure}}</div>
    <div v-else-if="stale&&!busy" role="alert" data-test-id="check-stale" class="px-5 py-2 font-medium text-amber-600">{{t.updated}}</div>
    <div v-else-if="fixed&&!busy" role="status" class="flex items-center gap-2 px-5 py-1 text-emerald-600"><icon-lucide-check class="size-3.5"/>{{t.fixed}}</div>
    <div ref="list" class="min-h-0 flex-1 overflow-y-auto px-3" @scroll.passive="more">
      <div v-if="!report&&!failure" class="flex h-full flex-col items-center justify-center gap-3 text-muted">
        <icon-lucide-loader-circle class="size-5 animate-spin"/>{{t.scanning}}
      </div>
      <div v-else-if="report&&!visible.length" class="flex h-full flex-col items-center justify-center gap-3" data-test-id="check-empty">
        <icon-lucide-circle-check class="size-8 text-emerald-600"/>
        <strong class="text-xs font-medium">{{count.all?t.listEmpty:t.clean}}</strong>
        <span v-if="report.media" class="text-muted">{{t.exportHint}}</span>
      </div>
      <article v-for="(item,i) in visible" :key="i+'-'+item.nodeId+'-'+item.code" :data-check-issue="item.code"
        class="flex flex-col rounded-md border-b border-border/70 last:border-0 hover:bg-hover/50">
        <div class="flex min-h-[3.55rem] items-center gap-2 px-2 py-2">
          <icon-lucide-circle-alert v-if="item.level==='errors'" class="size-4 shrink-0 text-error"/>
          <icon-lucide-triangle-alert v-else-if="item.level==='warnings'" class="size-4 shrink-0 text-amber-600"/>
          <icon-lucide-info v-else class="size-4 shrink-0 text-muted"/>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <strong class="truncate font-medium" :title="t[item.code]">{{t[item.code]}}</strong>
            <span v-if="item.slideId" class="truncate text-muted">
              {{item.number?messages.slideNumber({number:item.number}):t.skippedLabel+' #'+item.index}}
              <span v-if="item.label"> · {{item.label}}</span>
              <span v-if="item.detail"> · {{item.detail}}</span>
            </span>
          </div>
          <button v-if="item.code==='oldStyle'" :class="button" type="button" @click="visit(item,'style-library')">{{t.library}}</button>
          <button v-if="item.code==='missingFont'||item.code==='savedText'" :class="button" type="button" @click="visit(item,'replace-fonts')">{{fonts.heading}}</button>
          <button v-if="item.code==='missingFont'||item.code==='savedText'" :class="button" type="button" @click="visit(item,'fonts')">{{t.openFonts}}</button>
          <button v-if="item.fix==='remove'" :class="button" type="button" data-check-link :disabled="busy||stale" @click="choose(item)">{{t.linkTo}}</button>
          <button v-if="item.fix" type="button" :class="button" :data-check-fix="item.fix" :disabled="busy||stale" @click="repair(item)">
            {{t[item.fix]}}
          </button>
          <IconButton v-if="item.slideId" :label="item.slideId===item.nodeId?t.goSlide:t.current" class="size-7 shrink-0" data-check-go @click="visit(item)">
            <icon-lucide-scan-search class="size-4"/>
          </IconButton>
          <IconButton v-if="item.number" :label="t.show" class="size-7 shrink-0" data-check-play @click="visit(item,'present')">
            <icon-lucide-play class="size-3.5"/>
          </IconButton>
        </div>
        <div v-if="edit===item" class="flex items-center gap-2 pb-3 ps-8 pe-3">
          <select v-model="destination" class="h-7 min-w-0 flex-1 truncate rounded bg-hover px-2" :aria-label="t.destination" data-test-id="check-slide">
            <option disabled value="">{{t.destination}}</option>
            <option v-for="s in report?.slides" :key="s.id" :value="s.id">{{messages.slideNumber({number:s.number})}} {{s.title}}</option>
          </select>
          <button type="button" :class="main" data-test-id="check-relink" :disabled="!destination||busy||stale" @click="repair(item,destination)">{{t.linkTo}}</button>
        </div>
      </article>
    </div>
    <footer class="flex shrink-0 items-center gap-2 border-t border-border px-5 py-3">
      <div class="me-auto max-w-[58%] text-3xs leading-4 text-muted"><div>{{t.caption}}</div><div>{{t.private}}</div></div>
      <button type="button" :class="button" :disabled="busy||stale||!report" data-test-id="check-save" @click="save">
        <icon-lucide-download class="size-3.5"/>{{t.copy}}
      </button>
      <button type="button" :class="main" :disabled="busy" data-test-id="check-refresh" @click="scan()">
        <icon-lucide-refresh-cw class="size-3.5"/>{{t.scan}}
      </button>
    </footer>
  </AppDialog>
</template>

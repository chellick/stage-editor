<script setup lang="ts">
import {computed,nextTick,onScopeDispose,ref,useTemplateRef,watch} from 'vue'
import {useClipboard} from '@vueuse/core'
import {slideSettings} from '@open-pencil/scene-graph/slides'
import {useMessages,useLocale} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {canEditMedia,mediaSlide} from '@/app/editor/slides/media/actions'
import {applyText,insertPlan,readText,subdivide,textTarget,textTooLong,type SourceKind,type TextTarget} from '@/app/editor/slides/outline/content'
import {readSource} from '@/app/editor/slides/outline/files'
import {card,maxCards,parsePlan,serializePlan,unverifiedFigures,type PlanSlide} from '@/app/editor/slides/outline/parse'
import {deckThemes,slideTheme} from '@/app/editor/slides/themes'
import {palette,themes,themeLabel} from '@/app/editor/slides/themes/presets'
import {stageHost as host} from '@/app/stage/host'
import {stageError} from '@/app/stage/session'
import {AppDialog} from '@/components/ui/dialog'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import OutlineCard from './OutlineCard.vue'

type Mode='new'|'plan'|'edit'
const modes:Mode[]=['new','plan','edit']
const imports:SourceKind[]=['selection','slide','deck']
const actions=['shorten','speak','translate','rewrite','summary','feedback'] as const
const {initial,speaker=false}=defineProps<{initial:Mode;speaker?:boolean}>()
const open=defineModel<boolean>('open',{default:true})
const store=useEditorStore()
const t=useMessages('outline')
const common=useMessages('common')
const {locale}=useLocale()
const lang=ref(locale.value==='ru'?'ru':'en')
const mode=ref(initial)
const {copy,copied}=useClipboard()
const task=ref('')
const source=ref('')
const planSource=ref<string>()
const writtenSource=ref<string>()
const extraFigures=computed(()=>{
  if(pending.value)return []
  const edit=mode.value==='edit'
  const original=edit?writtenSource.value:planSource.value
  if(original===undefined)return []
  return unverifiedFigures(original,edit?answer.value:serializePlan(cards.value))
})
const answer=ref('')
const streamed=ref('')
const pending=ref('')
const count=ref(5)
const notes=ref(true)
const cards=ref<PlanSlide[]>([])
const current=mediaSlide(store)
const target=ref<TextTarget>()
const idForNotes=ref('')
const priorNotes=ref('')
const activeTheme=slideTheme(store.graph,current)
const family=ref(activeTheme.id==='local'?'white':activeTheme.id)
const custom=deckThemes(store)
const styles=[...new Map([...themes,...custom.values()].map(theme=>[theme.id,theme])).values()].filter(theme=>theme.id!=='local')
const style=computed(()=>styles.find(theme=>theme.id===family.value)??styles[0])
const error=ref('')
const loading=ref(false)
const preparing=ref(false)
const installed=ref(false)
const picker=useTemplateRef<HTMLInputElement>('picker')
const preview=useTemplateRef<HTMLDivElement>('preview')
const draft=useTemplateRef<HTMLPreElement>('draft')
const blocked=computed(()=>!!pending.value||loading.value||preparing.value)
const tooMany=computed(()=>cards.value.length>maxCards)
const tooLong=computed(()=>cards.value.some(textTooLong))
const canInsert=computed(()=>cards.value.length>0&&cards.value.every(c=>c.title.trim()||c.body.trim())&&!tooLong.value&&!tooMany.value)
const overBudget=computed(()=>mode.value!=='plan'&&source.value.length>24000)
const canGenerate=computed(()=>mode.value==='plan'?!!source.value.trim():installed.value&&!overBudget.value&&
 (mode.value==='new'?!!(task.value.trim()||source.value.trim()):!!task.value.trim()))
const languageOptions=[{label:'Русский',value:'ru'},{label:'English',value:'en'}]
const styleNames=useMessages('slideTheme')
const styleOptions=computed(()=>styles.map(value=>({value:value.id,label:themeLabel(value,styleNames.value)})))
const hasResult=computed(()=>mode.value==='edit'?!!answer.value:!!cards.value.length)
const status=computed(()=>pending.value?t.value.running:mode.value==='edit'?t.value.result:t.value.ready)
const secondary='inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border px-2.5 text-2xs font-medium hover:bg-hover disabled:cursor-default disabled:opacity-40'
const main='inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#ff5c16] px-4 text-xs font-medium text-white hover:bg-[#e65310] disabled:cursor-default disabled:opacity-50'
const field='w-full resize-none rounded-lg border border-border bg-panel p-2.5 text-xs leading-[1.55] text-surface outline-none focus:border-accent'
const small='rounded-md bg-hover px-2 py-1 text-2xs text-surface hover:bg-black/10 dark:hover:bg-white/10'
const stopProgress=host?.onAssistant(data=>{
  if(pending.value!==data.id)return
  streamed.value=data.text
  void nextTick(()=>{if(draft.value)draft.value.scrollTop=draft.value.scrollHeight})
})
async function cancel(){
  const id=pending.value
  pending.value=''
  if(id)await host?.assistantStop(id)
}
onScopeDispose(()=>{stopProgress?.();void cancel()})
function sourceFrom(from:SourceKind|'outline'){
  const value=from==='outline'?serializePlan(cards.value):readText(store,from)
  if(!value.trim()){error.value=t.value.nothing;return}
  error.value=''
  if(target.value?.id!==textTarget(store)?.id||value!==source.value||from!=='selection')answer.value=''
  source.value=value
  if(/[а-яё]/i.test(value))lang.value='ru'
  target.value=from==='selection'?textTarget(store):undefined
}
function change(next:Mode){
  if(blocked.value)return
  mode.value=next
  error.value=''
  if(next==='edit'){
    const selected=textTarget(store)
    if(selected&&(selected.id!==target.value?.id||selected.value!==target.value?.value)){
      sourceFrom('selection')
      task.value=t.value.shortenTask
    }else if(!source.value&&readText(store,'slide'))sourceFrom('slide')
    if(!task.value)task.value=t.value.shortenTask
  }else if(actions.some(action=>t.value[`${action}Task` as const]===task.value)){
    task.value=''
  }
}
watch(open,visible=>{
  if(!visible){void cancel();return}
  error.value=''
  idForNotes.value=mediaSlide(store)?.id??''
  const slide=store.graph.getNode(idForNotes.value)
  priorNotes.value=slide?slideSettings(slide)?.notes??'':''
  change(initial)
  if(speaker){
    target.value=undefined
    source.value=readText(store,'slide')
    if(/[а-яё]/i.test(source.value))lang.value='ru'
    if(source.value.trim())setWritingAction('speak')
    else task.value=''
  }
  if(host)void host.assistantInstalled().then(ready=>{
    installed.value=ready
    if(!ready&&mode.value==='new')mode.value='plan'
  }).catch(()=>{installed.value=false;mode.value='plan'})
  else mode.value='plan'
},{immediate:true})
function example(){
  source.value=lang.value==='ru'?
    '# Город на рассвете\n- Полевой дневник фотографа\n> Начну с маршрута съёмки.\n\n# Выбор точки\n- Проверьте направление солнца накануне.\n- Найдите место с открытым горизонтом.\n> Важно прийти до первого света.\n\n# Работа со светом\n- Снимите общий план.\n- Сравните экспозиции.\n- Оставьте время на детали.':
    '# City at dawn\n- A photographer’s field notes\n> Start with the route.\n\n# Picking a location\n- Check the direction of sunrise.\n- Look for an open horizon.\n> Arrive before the first light.\n\n# Working with light\n- Start with a wide shot.\n- Compare exposures.\n- Save time for details.'
  target.value=undefined
}
async function attach(){
  const input=picker.value
  const file=input?.files?.[0]
  if(!input||!file)return
  input.value=''
  loading.value=true
  error.value=''
  try{
    source.value=await readSource(file)
    answer.value=''
    target.value=undefined
    if(/[а-яё]/i.test(source.value))lang.value='ru'
  }catch{error.value=t.value.fileError}
  finally{loading.value=false}
}
function setWritingAction(action:typeof actions[number]){
  const field=`${action}Task` as const
  task.value=t.value[field]
  if(action==='translate')lang.value=/[а-яё]/i.test(source.value)?'en':'ru'
}
async function run(){
  if(!canGenerate.value||blocked.value)return
  error.value=''
  if(mode.value==='plan'){
    const plan=parsePlan(source.value)
    if(plan.length>maxCards){error.value=t.value.max;return}
    if(!plan.length){error.value=t.value.noResult;return}
    cards.value=plan
    planSource.value=undefined
    preview.value?.scrollTo({top:0})
    return
  }
  if(!host||!installed.value)return
  const requestId=pending.value=crypto.randomUUID()
  const original=task.value+'\n'+source.value
  streamed.value=''
  try{
    const result=await host.assistantRun({
      id:requestId,mode:mode.value==='edit'?'write':'outline',locale:lang.value,
      task:task.value.trim()||t.value.template,source:source.value,
      count:Math.min(12,Math.max(1,Math.trunc(count.value||5))),notes:notes.value
    })
    if(pending.value!==requestId)return
    if(result.error)error.value=t.value[result.error]
    if(!result.text)return
    if(mode.value==='edit'){
      answer.value=result.text.trim()
      writtenSource.value=original
    }
    else{
      const plan=parsePlan(result.text)
      if(!plan.length||plan.length>maxCards){error.value=t.value.noResult;return}
      cards.value=plan
      planSource.value=original
    }
    preview.value?.scrollTo({top:0})
  }catch{error.value=t.value.runtime}
  finally{if(pending.value===requestId)pending.value=''}
}
async function insert(){
  if(!canInsert.value||blocked.value)return
  preparing.value=true
  error.value=''
  try{
    if(!await insertPlan(store,cards.value,style.value)){error.value=t.value.stale;return}
    open.value=false
    clear()
  }catch(e){stageError(e)}
  finally{preparing.value=false}
}
function replace(){
  const original=target.value
  if(!original||textTarget(store)?.id!==original.id){error.value=t.value.many;return}
  if(!applyText(store,original,answer.value)){error.value=t.value.stale;return}
  clear()
  open.value=false
}
function setNotes(){
  const node=mediaSlide(store)
  if(!node||!canEditMedia(store,node)||node.id!==idForNotes.value||(slideSettings(node)?.notes??'')!==priorNotes.value){error.value=t.value.stale;return}
  store.setSlideNotes(node.id,answer.value)
  clear()
  open.value=false
}
function move(i:number,to:number){
  if(to<0||to>=cards.value.length||i===to||i<0)return
  const [picked]=cards.value.splice(i,1)
  cards.value.splice(to,0,picked)
}
function drop(event:DragEvent,to:number){
  const id=event.dataTransfer?.getData('application/x-stage-plan')
  if(id)move(cards.value.findIndex(card=>card.id===id),to)
}
function duplicate(index:number,item:PlanSlide){cards.value.splice(index+1,0,{...item,id:crypto.randomUUID()})}
function add(){
  cards.value.push(card())
  void nextTick(()=>preview.value?.querySelectorAll<HTMLTextAreaElement>('[data-test-id=plan-title]')[cards.value.length-1]?.focus())
}
function clear(){
  source.value=''
  task.value=''
  answer.value=''
  writtenSource.value=planSource.value=undefined
  error.value=''
  cards.value=[]
  target.value=undefined
}
</script>

<template>
  <AppDialog v-model:open="open" :heading="t.heading" size="xl" height="tall" :ui="{body:'flex h-full min-h-0 overflow-hidden p-0 text-xs text-surface'}">
    <div class="flex min-h-0 w-[34%] min-w-[18.25rem] shrink-0 flex-col overflow-y-auto border-e border-border p-4">
      <div class="mb-4 flex shrink-0 rounded-lg bg-hover p-0.5">
        <button v-for="name in modes" :key="name" type="button" class="h-7 min-w-0 flex-1 truncate rounded-md px-1 text-[0.6875rem] font-medium text-muted aria-pressed:bg-panel aria-pressed:text-surface aria-pressed:shadow-xs"
          :aria-pressed="mode===name" :data-assistant-mode="name" :disabled="blocked" @click="change(name)">{{t[name]}}</button>
      </div>
      <fieldset :disabled="blocked" class="flex min-h-fit min-w-0 flex-1 flex-col gap-3">
        <template v-if="mode!=='plan'">
          <div v-if="mode==='edit'" class="flex flex-wrap gap-1">
            <button v-for="action in actions" :key="action" :class="small" type="button" :data-writer-action="action" @click="setWritingAction(action)">{{t[action]}}</button>
          </div>
          <label class="flex flex-col gap-1.5 font-medium">
            {{mode==='new'?t.request:t.editPrompt}}
            <textarea v-model="task" data-test-id="assistant-task" :class="[field,'min-h-24 font-normal']" rows="3" maxlength="3200" :placeholder="mode==='new'?t.prompt:t.editPrompt" @keydown.meta.enter.prevent="run"/>
          </label>
        </template>
        <div class="flex min-h-0 flex-1 flex-col gap-1.5">
          <div class="flex h-6 items-center justify-between">
            <span class="font-medium">{{t.source}}</span>
            <div class="flex items-center gap-2">
              <button v-if="mode==='plan'" type="button" data-test-id="outline-sample" class="text-2xs text-accent hover:underline" @click="example">{{t.sample}}</button>
              <IconButton :label="t.choose" data-test-id="assistant-attach" class="size-6" @click="picker?.click()"><icon-lucide-paperclip class="size-3.5"/></IconButton>
              <input ref="picker" class="hidden" type="file" data-test-id="assistant-file" accept=".txt,.md,.markdown,.csv,.tsv,.pdf,.docx,.pptx" @change="attach"/>
            </div>
          </div>
          <textarea v-model="source" data-test-id="assistant-source" :class="[field,'flex-1',mode==='plan'?'min-h-42':'min-h-20']" :rows="mode==='plan'?10:3"
            :placeholder="mode==='plan'?t.planHint:t.sourceHint" :aria-label="t.source" @keydown.meta.enter.prevent="run"/>
          <div class="flex flex-wrap items-center gap-1">
            <button v-for="name in imports" :key="name" type="button" :class="small" :data-source="name" @click="sourceFrom(name)">{{t[name]}}</button>
            <button v-if="cards.length" type="button" :class="small" @click="sourceFrom('outline')">{{t.outline}}</button>
          </div>
        </div>
        <div v-if="mode!=='plan'" class="flex items-center gap-3">
          <div class="min-w-0 flex-1"><AppSelect v-model="lang" :label="t.lang" :options="languageOptions" :ui="{trigger:'w-full'}"/></div>
          <label v-if="mode==='new'" class="flex h-7 shrink-0 items-center gap-2 text-2xs">
            {{t.count}} <input v-model.number="count" data-test-id="assistant-count" class="h-7 w-14 rounded-md bg-hover px-2 tabular-nums" type="number" min="1" max="12"/>
          </label>
          <span v-else class="text-2xs text-muted">{{source.length.toLocaleString()}} / 24 000</span>
        </div>
        <label v-if="mode==='new'" class="flex items-center gap-2 text-2xs"><input v-model="notes" type="checkbox" class="accent-[#ff5c16]"/>{{t.notes}}</label>
      </fieldset>
      <p v-if="!installed||overBudget" class="mt-2 text-2xs text-muted">{{overBudget?t.length:t.missing}}</p>
      <button v-if="pending" type="button" :class="[secondary,'mt-4 h-8']" data-test-id="assistant-cancel" @click="cancel"><icon-lucide-square class="size-3"/>{{t.stop}}</button>
      <button v-else type="button" :class="[main,'mt-4']" :disabled="!canGenerate||blocked" data-test-id="assistant-generate" @click="run">
        <icon-lucide-list-plus v-if="mode==='plan'" class="size-4"/><icon-lucide-sparkles v-else class="size-4"/>
        {{mode==='plan'?t.prepare:mode==='new'?t.create:t.generate}}
      </button>
    </div>
    <div class="flex min-h-0 min-w-0 flex-1 flex-col bg-hover/60">
      <div class="flex min-h-12 shrink-0 items-center gap-2 border-b border-border bg-panel px-4">
        <span class="truncate font-medium">{{status}}</span>
        <span v-if="cards.length&&mode!=='edit'" class="rounded-md bg-hover px-1.5 text-2xs tabular-nums">{{cards.length}}</span>
        <div v-if="mode!=='edit'" class="ms-auto flex min-w-0 items-center gap-2">
          <span class="inline-flex shrink-0 -space-x-1.5"><span v-for="id in ['paper','accent','ink']" :key="id" class="size-4 rounded-full border border-border" :style="{background:palette(style,id)}"/></span>
          <div class="min-w-0"><AppSelect v-model="family" :options="styleOptions" :label="t.theme"/></div>
        </div>
        <IconButton :label="t.startOver" :disabled="blocked" :class="['size-6 shrink-0 text-muted',{'ms-auto':mode==='edit'}]" data-test-id="assistant-clear" @click="clear"><icon-lucide-rotate-ccw class="size-3.5"/></IconButton>
      </div>
      <div ref="preview" class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4" data-test-id="assistant-preview">
        <div v-if="pending" class="flex h-full flex-col gap-3" aria-live="polite">
          <progress class="h-1 w-full accent-[#ff5c16]"/>
          <pre ref="draft" data-test-id="assistant-stream" class="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap rounded-lg bg-panel p-4 font-sans text-xs leading-5">{{streamed}}</pre>
        </div>
        <textarea v-else-if="mode==='edit'&&answer" v-model="answer" :class="[field,'min-h-44 flex-1 p-4 text-[13px] leading-5']" data-test-id="assistant-answer" :aria-label="t.result"/>
        <template v-else-if="mode!=='edit'&&cards.length">
          <OutlineCard v-for="(item,i) in cards" :key="item.id" v-model="cards[i]" :index="i" :total="cards.length" :theme="style"
            @move="move(i,i+$event)" @remove="cards.splice(i,1)" @duplicate="duplicate(i,item)"
            @split="cards.splice(i,1,...subdivide(item))" @drag="$event.dataTransfer?.setData('application/x-stage-plan',item.id)" @dragover.prevent @drop.prevent="drop($event,i)"/>
        </template>
        <div v-else class="flex min-h-36 flex-1 flex-col items-center justify-center gap-3 text-center">
          <div class="relative mb-2 flex h-24 w-40 items-center justify-center">
            <div class="absolute h-19 w-32 -translate-x-3 -rotate-12 rounded-lg border border-border bg-panel shadow-sm"/>
            <div class="absolute flex h-20 w-34 translate-x-2 rotate-6 flex-col justify-center gap-2 rounded-lg border border-border bg-panel p-4 shadow-sm">
              <span class="h-2 w-15 rounded-sm" :style="{background:palette(style,'accent')}"/><span class="h-1 w-20 rounded bg-muted/25"/><span class="h-1 w-17 rounded bg-muted/25"/>
            </div>
          </div>
          <strong class="text-[13px]">{{t.start}}</strong>
          <span class="max-w-66 text-xs leading-5 text-muted">{{mode==='edit'?t.editPrompt:t.empty}}</span>
        </div>
        <button v-if="mode!=='edit'&&!pending" type="button" :disabled="cards.length>=maxCards" :class="[secondary,'h-9 border-dashed']" data-test-id="outline-add" @click="add"><icon-lucide-plus class="size-3.5"/>{{t.newCard}}</button>
      </div>
      <p v-if="extraFigures.length" data-test-id="assistant-figures" class="flex flex-wrap items-center gap-1.5 px-4 pb-2 text-2xs leading-4 text-amber-700 dark:text-amber-300">
        <icon-lucide-triangle-alert class="size-3.5"/>{{t.extraFigures}}<strong v-for="value in extraFigures" :key="value" class="rounded bg-amber-500/15 px-1.5 py-0.5 tabular-nums">{{value}}</strong>
      </p>
      <div v-if="error||tooLong||tooMany" role="alert" class="px-4 pb-2 text-2xs text-red-500">{{error||(tooMany?t.max:t.overflow)}}</div>
      <div class="flex min-h-14 shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-panel px-4 py-2">
        <span v-if="mode!=='plan'&&hasResult" class="me-auto max-w-56 flex-1 text-2xs leading-4 text-muted">{{t.review}}</span>
        <IconButton v-if="hasResult" class="size-7" :disabled="blocked" :label="copied?t.copied:t.copy" @click="copy(mode==='edit'?answer:serializePlan(cards))">
          <icon-lucide-check v-if="copied" class="size-3.5"/><icon-lucide-copy v-else class="size-3.5"/>
        </IconButton>
        <button v-if="!hasResult" type="button" :class="secondary" @click="open=false">{{common.close}}</button>
        <template v-if="mode==='edit'&&hasResult">
          <button type="button" :class="secondary" :disabled="blocked" data-test-id="assistant-note" @click="setNotes">{{t.applyNotes}}</button>
          <button v-if="target" type="button" :class="main" :disabled="blocked" data-test-id="assistant-replace" @click="replace">{{t.apply}}</button>
        </template>
        <button v-if="mode!=='edit'" type="button" :class="main" :disabled="blocked||!canInsert" data-test-id="assistant-insert" @click="insert">{{preparing?t.preparing:t.insert}}</button>
      </div>
    </div>
  </AppDialog>
</template>

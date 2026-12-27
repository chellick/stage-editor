<script setup lang="ts">
import {computed,ref,shallowRef,watch} from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {fontUsage,changeFonts,planFonts,scopes,type FontScope,type FontPlan} from '@/app/editor/slides/themes/replace-fonts'
import {stageAction} from '@/app/stage/session'
import FontPicker from '@/components/font-picker/SlideFontPicker.vue'
import FontSample from '@/components/font-picker/FontSample.vue'
import {AppDialog} from '@/components/ui/dialog'

const open=defineModel<boolean>('open',{default:true})
const store=useEditorStore()
const t=useMessages('replaceFonts'),common=useMessages('common')
const scope=ref<FontScope>('every')
const hasSelection=store.state.selectedIds.size>0
const query=ref('')
const unavailable=ref(false)
const source=ref('')
const target=ref('')
const error=ref('')
const pending=ref(false)
const plan=shallowRef<FontPlan>()
const all=computed(()=>fontUsage(store,scope.value))
const list=computed(()=>all.value.filter(row=>(!unavailable.value||row.missing)&&row.family.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())))
const current=computed(()=>list.value.find(row=>row.family===source.value)??list.value[0])
const sample=computed(()=>current.value?.editable[0]?.text??current.value?.spots[0]?.text??'')
const slideIds=computed(()=>current.value?[...current.value.slides].sort((a,b)=>a-b):[])
const disabled=computed(()=>!plan.value?.changes.length||pending.value||!!error.value)
const button='flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-2xs font-medium hover:bg-hover'
watch(scope,()=>{source.value='';query.value='';target.value=''})
watch([current,target],([from,to],_,cleanup)=>{
 plan.value=undefined
 error.value=''
 pending.value=false
 if(!from?.editable.length||!to||from.family===to)return
 const abort=new AbortController()
 cleanup(()=>abort.abort())
 pending.value=true
 void planFonts(store,from,to,abort.signal).then(result=>{
  if(!abort.signal.aborted)plan.value=result
 }).catch(reason=>{if(!abort.signal.aborted)error.value=reason instanceof Error?reason.message:t.value.loadError})
 .finally(()=>{if(!abort.signal.aborted)pending.value=false})
})
function go(){
 const first=current.value?.editable[0]??current.value?.spots[0]
 if(!first)return
 open.value=false
 store.focusSlide(first.slide)
 if(!first.locked)store.select([first.id])
 store.requestRender()
}
function submit(){
 if(!plan.value||disabled.value)return
 try{changeFonts(store,plan.value);open.value=false}
 catch{error.value=t.value.stale}
}
</script>
<template>
 <AppDialog v-model:open="open" :heading="t.heading" size="xl" :ui="{content:'w-[min(48rem,92vw)]',body:'flex flex-col overflow-hidden p-0 text-2xs text-surface'}">
   <nav class="flex shrink-0 gap-1 border-b border-border px-4 pb-3">
    <button v-for="name in scopes" :key="name" type="button" class="h-7 rounded-md px-2.5 hover:bg-hover disabled:opacity-40 aria-pressed:bg-hover aria-pressed:font-medium"
      :aria-pressed="scope===name" :data-font-scope="name" :disabled="name==='selection'&&!hasSelection" @click="scope=name">{{t[name]}}</button>
   </nav>
   <div class="grid h-[min(26rem,58vh)] min-h-0 grid-cols-[17.25rem_minmax(0,1fr)]">
    <section class="flex min-h-0 flex-col gap-2 border-e border-border p-3">
      <label class="flex h-8 shrink-0 items-center gap-2 rounded-md bg-hover px-2 focus-within:ring-1 focus-within:ring-accent">
       <icon-lucide-search class="size-3.5 text-muted"/>
       <input v-model="query" :placeholder="t.find" :aria-label="t.find" class="h-full min-w-0 flex-1 outline-none"/>
      </label>
      <div class="flex shrink-0 items-center gap-1">
       <button v-for="flag in [false,true]" :key="String(flag)" type="button" :aria-pressed="unavailable===flag" class="h-6 rounded-md px-2 text-muted hover:bg-hover aria-pressed:bg-hover aria-pressed:text-surface" @click="unavailable=flag">
        {{flag?t.problem:t.all}} · {{flag?all.filter(row=>row.missing).length:all.length}}
       </button>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
       <button v-for="row in list" :key="row.family" :data-font-source="row.family" :aria-pressed="current?.family===row.family" type="button"
        class="flex h-12 w-full items-center gap-2 rounded-md px-2 text-start hover:bg-hover aria-pressed:bg-[#0D99FF]/10" @click="source=row.family">
        <icon-lucide-triangle-alert v-if="row.missing" class="size-4 shrink-0 text-[#ce6120]" :aria-label="t.missing"/>
        <icon-lucide-type v-else class="size-4 shrink-0 text-muted"/>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="truncate font-medium">{{row.family}}</span>
          <span class="truncate text-muted">{{[...row.names].join(', ')}}</span>
        </span>
        <span class="text-muted tabular-nums" :title="t.layers">{{row.spots.length}}</span>
       </button>
       <p v-if="!list.length" class="p-4 text-center text-muted">{{unavailable?t.none:t.noFonts}}</p>
      </div>
    </section>
    <section v-if="current" class="flex min-h-0 flex-col gap-3 overflow-y-auto p-4 [&>*]:shrink-0">
     <header class="flex items-center justify-between gap-2">
       <div class="min-w-0 flex-1">
         <h3 class="truncate text-sm font-semibold">{{current.family}}</h3>
         <p class="mt-1 text-muted">{{t.layers}} · {{current.editable.length}}　{{t.slides}} · {{current.slides.size}}</p>
       </div>
       <button type="button" :class="button" @click="go">{{t.select}}</button>
     </header>
     <p class="truncate text-muted" :title="slideIds.join(', ')">{{t.slideCount}}　{{slideIds.slice(0,18).join(', ')}}{{slideIds.length>18?'…':''}}</p>
     <div v-if="current.editable.length" class="flex flex-col gap-1">
       <span class="font-medium">{{t.replaceWith}}</span>
       <div data-test-id="font-target" class="h-8 rounded-md bg-hover">
         <FontPicker v-model="target" :label="t.replaceWith" :placeholder="t.typeface" class="h-full w-full" @select="target=$event"/>
       </div>
     </div>
     <div v-if="target&&current.editable.length" class="flex flex-col gap-1 rounded-xl bg-hover p-3" data-test-id="font-compare">
       <FontSample :family="current.family" :text="sample" class="text-base leading-7 text-muted"/>
       <FontSample :family="target" :text="sample" class="text-2xl leading-9"/>
     </div>
     <p v-if="pending" role="status" class="text-muted">{{t.loading}}</p>
     <p v-else-if="error" role="alert" class="text-red-500">{{error}}</p>
     <p v-else-if="target===current.family" class="text-muted">{{t.noChange}}</p>
     <div v-if="plan" class="flex flex-wrap gap-1" data-test-id="font-mapping">
       <span v-for="p in plan.pairs" :key="p.from" class="rounded-md bg-hover px-2 py-1">{{p.from}} → {{p.to}}</span>
     </div>
     <p v-if="plan?.absent.length" role="alert" class="text-[#d15d20]" data-test-id="font-missing-glyphs">{{t.issue}}　{{plan.absent.join(' ')}}</p>
     <p v-if="current.spots.length>current.editable.length" class="text-muted">{{t.inaccessible}} · {{current.spots.length-current.editable.length}}</p>
     <p class="leading-4 text-muted">{{t.help}}</p>
    </section>
   </div>
   <footer class="flex h-14 shrink-0 items-center justify-between gap-2 border-t border-border px-4">
     <button type="button" :class="button" @click="open=false;stageAction('fonts')"><icon-lucide-folder-open class="size-3.5"/>{{t.install}}</button>
     <span class="grow"/>
     <button type="button" :class="button" @click="open=false">{{common.cancel}}</button>
     <button type="button" data-test-id="font-replace" class="h-8 rounded-lg bg-[#ff5c16] px-3 font-medium text-white hover:bg-[#e65211] disabled:opacity-40" :disabled="disabled" @click="submit">{{t.apply}}{{plan?' · '+plan.changes.length:''}}</button>
   </footer>
 </AppDialog>
</template>

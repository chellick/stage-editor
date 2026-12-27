<script setup lang="ts">
import {computed,nextTick,ref} from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'
import {stageAction} from '@/app/stage/session'
import {showsDocument,activeTab} from '@/app/tabs'
import {AppDialog} from '@/components/ui/dialog'

const open=defineModel<boolean>('open',{default:true})
const guide=useMessages('guide')
const more=useMessages('slideCommands')
const query=ref('')
const names=['first','layout','media','type','files','motion','collab','extensions','assistant','export'] as const
const actions=['example','templates','media','fonts','import-pdf','rehearse','share','plugins','assistant','preflight']
const focus=ref(0)
const list=computed(()=>names.map((id,i)=>{
  const t=guide.value
  return {id,i,title:t[id],topic:t[`${id}Title`],
    steps:[t[`${id}A`],t[`${id}B`],t[`${id}C`]],
    action:actions[i],verb:id==='first'?more.value.openSample:t[`${id}Do`]}
}))
const results=computed(()=>list.value.filter(row=>{
 const q=query.value.toLocaleLowerCase().trim()
 return !q||[row.topic,row.title,row.verb,...row.steps].some(text=>text.toLocaleLowerCase().includes(q))
}))
const current=computed(()=>results.value.find(r=>r.i===focus.value)??results.value.at(0))
const next=computed(()=>current.value&&list.value.at((current.value.i+1)%list.value.length))
const editor=computed(()=>showsDocument()&&activeTab.value?.store.state.documentKind==='slides')
const available=computed(()=>editor.value||['example','fonts','import-pdf','assistant'].includes(current.value?.action??''))
function choose(i:number){
 focus.value=i
 query.value=''
}
async function run(){
 const row=current.value
 if(!row)return
 open.value=false
 await nextTick()
 await stageAction(row.action)
}
</script>
<template>
  <AppDialog v-model:open="open" :heading="guide.heading" size="xl" :ui="{content:'max-w-[52rem]',body:'flex h-[min(74vh,34rem)] min-h-0 overflow-hidden p-0 text-xs text-surface'}">
    <nav class="flex w-[28%] shrink-0 flex-col gap-1 overflow-y-auto border-e border-border p-3">
      <label class="mb-2 flex h-8 shrink-0 items-center gap-2 rounded-md bg-hover px-2 focus-within:ring-1 focus-within:ring-accent">
        <icon-lucide-search class="size-3.5 shrink-0 text-muted"/>
        <input v-model="query" data-test-id="guide-search" class="min-w-0 flex-1 outline-none" :placeholder="guide.search" :aria-label="guide.search"/>
        <button v-if="query" type="button" :aria-label="guide.clear" @click="query=''"><icon-lucide-x class="size-3.5"/></button>
      </label>
      <button v-for="row in results" :key="row.id" type="button" :data-guide="row.id" :aria-pressed="current?.id===row.id"
        class="flex min-h-8 shrink-0 items-center gap-2.5 rounded-md px-2 py-1 text-start hover:bg-hover aria-pressed:bg-hover aria-pressed:font-medium"
        @click="focus=row.i">
        <span class="text-2xs tabular-nums text-muted">{{String(row.i+1).padStart(2,'0')}}</span>{{row.title}}
      </button>
    </nav>
    <section v-if="current" :key="current.id" class="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-7 py-6" data-test-id="guide-article">
      <img v-if="current.id==='first'" class="h-28 w-full shrink-0 rounded-lg object-cover" src="/orbit-cover.jpg" alt=""/>
      <h2 class="text-lg leading-6 font-semibold tracking-tight text-balance">{{current.topic}}</h2>
      <ol class="flex flex-col gap-4">
        <li v-for="(step,i) in current.steps" :key="i" class="flex items-start gap-3 text-[0.8125rem] leading-5">
          <span class="grid size-5 shrink-0 place-items-center rounded-full bg-hover text-2xs font-medium tabular-nums">{{i+1}}</span>
          <span class="select-text">{{step}}</span>
        </li>
      </ol>
      <div class="mt-auto flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <button v-if="available" type="button" data-test-id="guide-open" class="flex h-8 items-center gap-2 rounded-md bg-[#e95311] px-3 font-medium text-white hover:bg-[#cd470d]" @click="run">{{current.verb}}<icon-lucide-arrow-up-right class="size-3.5"/></button>
        <button v-if="next" type="button" data-test-id="guide-next" class="ms-auto flex items-center gap-1.5 rounded-md px-2 py-1.5 text-muted hover:bg-hover hover:text-surface"
          :title="guide.next" @click="choose(next.i)">{{next.title}}<icon-lucide-arrow-right class="size-3.5"/></button>
      </div>
    </section>
    <div v-else class="grid flex-1 place-content-center gap-3 p-6 text-center text-muted">
      {{guide.empty}}
      <button type="button" class="mx-auto rounded-md bg-hover px-3 py-2 font-medium text-surface" @click="query=''">{{guide.clear}}</button>
    </div>
  </AppDialog>
</template>

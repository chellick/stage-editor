<script setup lang="ts">
import {computed} from 'vue'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'

import {useEditorStore} from '@/app/editor/active-store'
import {selectedInteraction, setInteraction, interactions, resetInteraction,LIVE_COLORS,type LiveData} from '@/app/editor/slides/live'
import {mediaSlide} from '@/app/editor/slides/media/actions'
import {stageAction} from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'

const store=useEditorStore()
const labels=useMessages('live')
const current=useSceneComputed(()=>selectedInteraction(store))
const data=computed(()=>current.value?.data)
const slides=useSceneComputed(()=>{
  if(data.value?.kind!=='prototype')return []
  const parent=mediaSlide(store)?.id
  return slideRows(store.graph,store.state.currentPageId).flat()
    .map((node,i)=>({name:(i+1)+' · '+node.name,id:node.id})).filter(s=>s.id!==parent)
})
const results=computed(()=>current.value?interactions(store.graph).get(current.value.node.id):null)
const count=computed(()=>results.value?.counts.reduce((sum,n)=>sum+n,0)??0)
function change(patch:Partial<LiveData>){
  const selection=current.value
  if(selection)setInteraction(store,{...selection.data,...patch},selection.node.id)
}
function update(event:Event,index?:number){
  const target=event.target
  if(!(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement)||!data.value)return
  const next=target.value.trim()
  const previous=index===undefined?data.value.question:data.value.choices[index]
  if(!next||next===previous){target.value=previous;return}
  if(index===undefined)change({question:next})
  else change({choices:data.value.choices.map((v,i)=>i===index?next:v)})
}
function toggle(id:string){
  const choices=data.value?.choices
  if(!choices)return
  const next=choices.includes(id)?choices.filter(s=>s!==id):[...choices,id]
  if(next.length&&next.length<=24)change({choices:next})
}
function add(){
  const item=data.value
  if(!item)return
  const label=item.kind==='stamps'?'+':labels.value.option+' '+(item.choices.length+1)
  change({choices:[...item.choices,label]})
}
</script>
<template>
  <div v-if="data&&current" :key="current.node.id" data-test-id="live-inspector"
    class="flex flex-col gap-2 border-b border-border px-4 py-3 text-2xs">
    <div class="flex items-center justify-between font-semibold">
      {{labels[data.kind]}}
      <button type="button" class="flex h-6 items-center gap-1 rounded-md bg-hover px-2 font-medium hover:bg-active"
        data-test-id="live-try" @click="stageAction('present')">
        <icon-lucide-play class="size-3"/> {{labels.play}}
      </button>
    </div>
    <textarea data-test-id="live-question" class="min-h-12 w-full resize-y rounded-md border border-transparent bg-hover px-2 py-1.5 leading-4 focus:border-accent"
      :aria-label="labels.question" rows="2" maxlength="160" :value="data.question" @change="update($event)" />
    <template v-if="data.kind==='prototype'">
      <div class="text-muted">{{labels.choose}}</div>
      <div class="max-h-60 overflow-y-auto">
        <label v-for="s in slides" :key="s.id" class="flex h-6 items-center gap-2">
          <input type="checkbox" class="accent-[#ff5c16]" :checked="data.choices.includes(s.id)"
            :disabled="data.choices.includes(s.id)?data.choices.length<=1:data.choices.length>=24" @change="toggle(s.id)"/>
          <span class="truncate">{{s.name}}</span>
        </label>
      </div>
    </template>
    <template v-else>
      <template v-if="data.kind!=='alignment'">
        <div class="flex items-center justify-between text-muted">
          {{labels.answers}}
          <IconButton v-if="data.choices.length<8" data-test-id="live-add" :label="labels.addChoice" class="size-6" @click="add"><icon-lucide-plus class="size-3.5"/></IconButton>
        </div>
        <div v-for="(choice,i) in data.choices" :key="i" class="flex items-center gap-1.5">
          <span class="size-2.5 shrink-0 rounded-full" :style="{background:LIVE_COLORS[i%8]}"/>
          <input :value="choice" :aria-label="labels.option+' '+(i+1)" :data-choice-input="i" class="h-6 min-w-0 flex-1 rounded-md bg-hover px-2"
            :maxlength="data.kind==='poll'?100:4" @change="update($event,i)"/>
          <span v-if="count" class="tabular-nums text-muted">{{results?.counts[i]??0}}</span>
          <IconButton v-if="data.choices.length>2" :label="labels.remove" class="size-5"
            @click="change({choices:data.choices.filter((_,k)=>k!==i)})"><icon-lucide-minus class="size-3.5"/></IconButton>
        </div>
      </template>
      <label class="flex h-6 items-center gap-2">
        <input type="checkbox" :checked="data.visible" class="accent-[#ff5c16]" @change="change({visible:!data.visible})"/>
        {{labels.showResults}}
      </label>
      <div v-if="count" class="flex h-6 items-center justify-between">
        {{labels.votes}} · {{count}}
        <button type="button" class="text-accent hover:underline" @click="resetInteraction(store.graph,current.node.id)">{{labels.reset}}</button>
      </div>
    </template>
  </div>
</template>

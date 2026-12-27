<script setup lang="ts">
import {computed,nextTick,onMounted,ref,shallowRef,useTemplateRef} from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {deleteTemplate,insertSavedTemplate,listTemplates,renameTemplate,saveTemplate,type TemplateCard} from '@/app/editor/slides/templates/library'
import {stageError} from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import SavedTemplatePreview from './SavedTemplatePreview.vue'

const {query,gridStyle,blankId,disabled}=defineProps<{
  query:string;gridStyle:{gridTemplateColumns:string};blankId?:string;disabled:boolean
}>()
const emit=defineEmits<{inserted:[];editing:[]}>()
const t=useMessages('gallery')
const common=useMessages('common')
const store=useEditorStore()
const cards=shallowRef<TemplateCard[]>([])
const matches=computed(()=>cards.value.filter(c=>c.name.toLocaleLowerCase().includes(query)))
const edit=ref<{kind:'save'|'rename'|'remove';id:string}|null>(null)
const busy=ref(false)
const name=ref('')
const formField=useTemplateRef<HTMLInputElement>('field')
async function refresh(){
  cards.value=await listTemplates()
}
onMounted(()=>{void refresh().catch(stageError)})
function start(kind:'save'|'rename'|'remove',id:string,title:string){
  emit('editing')
  edit.value={kind,id}
  name.value=title.slice(0,120)
  void nextTick(()=>{formField.value?.focus();formField.value?.select()})
}
function save(slide:SceneNode,label:string){
  const first=store.graph.flattenTree(slide.id).find(({node})=>node.type==='TEXT'&&node.text.trim())?.node
  start('save',slide.id,first?.text.split('\n')[0]?.trim()||label)
}
defineExpose({save,count:computed(()=>matches.value.length)})
async function submit(){
  const target=edit.value
  if(busy.value||!target||!name.value.trim())return
  busy.value=true
  try{
    if(target.kind==='save')await saveTemplate(store,target.id,name.value)
    if(target.kind==='rename')await renameTemplate(target.id,name.value)
    if(target.kind==='remove')await deleteTemplate(target.id)
    edit.value=null
    await refresh()
  }catch(error){stageError(error)}
  finally{busy.value=false}
}
async function add(id:string){
  if(disabled||busy.value)return
  busy.value=true
  try{if(await insertSavedTemplate(store,id,blankId))emit('inserted')}
  catch(error){stageError(error)}
  finally{busy.value=false}
}
</script>
<template>
  <section v-if="edit||matches.length" class="mb-1.5" data-test-id="saved-templates">
    <form v-if="edit" class="mt-3 rounded-lg bg-hover p-3" @submit.prevent="submit" @keydown.esc.stop.prevent="edit=null">
      <div class="flex flex-wrap items-center gap-2">
        <h4 class="font-semibold">{{edit.kind==='save'?t.new:edit.kind==='rename'?t.rename:t.removeNow}}</h4>
        <span v-if="edit.kind==='remove'" class="min-w-0 flex-1 truncate">{{name}}</span>
        <input v-else ref="field" v-model="name" class="h-7 min-w-32 flex-1 rounded-md bg-panel px-2 text-2xs ring-1 ring-border focus:ring-accent"
          data-test-id="template-name" :aria-label="t.namePrompt" maxlength="120"/>
        <div class="ms-auto flex items-center gap-1">
          <button type="button" class="h-7 rounded-md px-2.5 hover:bg-panel" @click="edit=null">{{common.cancel}}</button>
          <button type="submit" data-test-id="confirm-template" class="h-7 rounded-md px-2.5 font-medium text-white hover:brightness-90 disabled:opacity-50"
            :disabled="busy||!name.trim()" :class="edit.kind==='remove'?'bg-red-600':'bg-[#ff5c16]'">{{edit.kind==='remove'?t.confirm:common.save}}</button>
        </div>
      </div>
      <p v-if="edit.kind==='save'" class="mt-2 text-muted">{{t.reuse}}</p>
    </form>
    <template v-if="matches.length">
      <h4 class="flex h-11 items-center gap-2 font-semibold">{{t.my}}<span class="truncate font-normal text-muted">{{t.savedHere}}</span></h4>
      <div class="grid gap-4" :style="gridStyle">
        <div v-for="card in matches" :key="card.id" class="group relative min-w-0">
          <button type="button" class="flex w-full flex-col gap-1.5 rounded-md text-start focus-visible:ring-2 focus-visible:ring-accent"
            :disabled="busy||disabled" :data-saved-slide="card.id" :title="card.name" @click="add(card.id)">
            <SavedTemplatePreview :image="card.preview"/>
            <span class="max-w-full truncate text-2xs font-medium">{{card.name}}</span>
          </button>
          <div class="absolute end-1.5 top-1.5 flex gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
            <IconButton data-test-id="rename-template" :label="t.rename" class="size-6 bg-panel shadow-sm" @click="start('rename',card.id,card.name)"><icon-lucide-pencil class="size-3.5"/></IconButton>
            <IconButton data-test-id="delete-template" :label="t.remove" class="size-6 bg-panel shadow-sm" @click="start('remove',card.id,card.name)"><icon-lucide-trash-2 class="size-3.5"/></IconButton>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

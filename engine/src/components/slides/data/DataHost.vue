<script setup lang="ts">
import {defineAsyncComponent,onDeactivated,onScopeDispose,shallowRef} from 'vue'
import {useEditorStore} from '@/app/editor/active-store'
import {draft,selectedData,type GridDraft} from '@/app/editor/slides/data/model'
import {syncDataSizes} from '@/app/editor/slides/data/resize'
import {canEditMedia,mediaSlide} from '@/app/editor/slides/media/actions'
import {onStageCommand} from '@/app/stage/session'

const DataDialog=defineAsyncComponent(()=>import('./DataDialog.vue'))
const {tabId}=defineProps<{tabId:string}>()
const store=useEditorStore()
onScopeDispose(syncDataSizes(store))
const session=shallowRef<{initial:GridDraft;target?:string}>()
onStageCommand(({command,tab})=>{
  if(tab!==tabId||session.value||!['chart','table','edit-data'].includes(command))return
  const editing=command==='edit-data'?selectedData(store):null
  if(command==='edit-data'&&!editing)return
  if(!canEditMedia(store,editing?.node??mediaSlide(store)))return
  const kind=editing?(editing.block.type==='table'?'table':editing.block.values.kind):command==='table'?'table':'column'
  session.value={initial:draft(store,kind,editing?.block),target:editing?.node.id}
})
onDeactivated(()=>{session.value=undefined})
</script>
<template>
  <DataDialog v-if="session" :target="session.target" :initial="session.initial" @close="session=undefined"/>
</template>

<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import { defineAsyncComponent,onDeactivated,ref,watch } from 'vue'
import { useMessages } from '@open-pencil/vue/i18n'
import { useEditorStore } from '@/app/editor/active-store'
import { onStageCommand,stageError } from '@/app/stage/session'
import {historyScope,bindDraftVersions,saveVersion} from '@/app/stage/versions'
import { getActiveTabId } from '@/app/tabs'

const VersionHistory=defineAsyncComponent(()=>import('./VersionHistory.vue'))
const {tabId}=defineProps<{tabId:string}>()
const store=useEditorStore()
const t=useMessages('versions')
const mode=ref<'new'|'list'>()
const automatic=useLocalStorage('stage:keep-automatic-versions',false)
const interval=10*60*1000
let lastSaved=Date.now()
let savedEdit=store.lastEditedAt()
watch(()=>historyScope(store),(scope,previous)=>{
  if(scope!==previous&&previous.startsWith('draft:'))void bindDraftVersions(previous,scope).catch(stageError)
})
watch(automatic,(enabled,_,cleanup)=>{
  if(!enabled)return
  let pending=false
  const periodically=async ()=>{
    if(getActiveTabId()!==tabId||pending||mode.value||store.state.presentation||store.state.editingTextId)return
    const edit=store.lastEditedAt()
    if(!edit||edit===savedEdit||Date.now()-lastSaved<interval||Date.now()-edit<5000)return
    pending=true
    try{
      await saveVersion(store,{name:t.value.auto,description:''},true)
      savedEdit=edit
      lastSaved=Date.now()
    }catch(error){stageError(error);lastSaved=Date.now()}
    finally{pending=false}
  }
  const timer=setInterval(()=>void periodically(),30000)
  cleanup(()=>clearInterval(timer))
},{immediate:true})
onStageCommand(({command,tab})=>{
  if(tabId!==tab||store.state.presentation||mode.value)return
  if(command==='versions'||command==='version-new')mode.value=command==='version-new'?'new':'list'
})
onDeactivated(()=>{mode.value=undefined})
</script>
<template>
  <VersionHistory v-if="mode" :store="store" :initial="mode" v-model:automatic="automatic" @close="mode=undefined"/>
</template>

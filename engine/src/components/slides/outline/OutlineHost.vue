<script setup lang="ts">
import {defineAsyncComponent,onDeactivated,ref} from 'vue'
import {useEditorStore} from '@/app/editor/active-store'
import {canEditMedia,mediaSlide} from '@/app/editor/slides/media/actions'
import {onStageCommand} from '@/app/stage/session'

const AssistantDialog=defineAsyncComponent(()=>import('./AssistantDialog.vue'))
const PDFImport=defineAsyncComponent(()=>import('./PDFImport.vue'))
const {tabId}=defineProps<{tabId:string}>()
const store=useEditorStore()
const loaded=ref(false)
const assistant=ref(false)
const pdf=ref(false)
const script=ref(false)
const mode=ref<'new'|'plan'|'edit'>('new')
onDeactivated(()=>{pdf.value=false;assistant.value=false;script.value=false})
onStageCommand(({command,tab})=>{
  if(tabId!==tab||!['assistant','outline','writer','import-pdf','speaker-draft'].includes(command)||!canEditMedia(store,mediaSlide(store)))return
  if(command==='speaker-draft'){script.value=true;return}
  if(command==='import-pdf'){pdf.value=true;return}
  loaded.value=true
  mode.value=command==='outline'?'plan':command==='writer'?'edit':'new'
  assistant.value=true
})
</script>
<template>
  <AssistantDialog v-if="loaded" v-model:open="assistant" :initial="mode"/>
  <AssistantDialog v-if="script" v-model:open="script" initial="edit" speaker/>
  <PDFImport v-if="pdf" v-model:open="pdf"/>
</template>

<script setup lang="ts">
import type {PDFDocumentProxy} from 'pdfjs-dist'
import {computed,onScopeDispose,ref,shallowRef,useTemplateRef,watch} from 'vue'
import {useObjectUrl} from '@vueuse/core'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {parsePages} from '@/app/editor/slides/outline/files'
import {readPDF,picture,importPDF} from '@/app/editor/slides/outline/pdf'
import {AppDialog} from '@/components/ui/dialog'

const open=defineModel<boolean>('open',{default:true})
const store=useEditorStore()
const t=useMessages('outline')
const common=useMessages('common')
const input=useTemplateRef<HTMLInputElement>('picker')
const doc=shallowRef<PDFDocumentProxy>()
const preview=shallowRef<Blob>()
const url=useObjectUrl(preview)
const name=ref('')
const range=ref('')
const busy=ref(false)
const failed=ref(false)
const progress=ref(0)
const editable=ref(false)
const pages=computed(()=>parsePages(range.value,doc.value?.numPages??0))
let cancelled=false
let controller:AbortController|undefined
function reset(){
  const old=doc.value
  doc.value=undefined
  preview.value=undefined
  controller?.abort()
  controller=undefined
  if(old)void old.loadingTask.destroy().catch(()=>{})
}
onScopeDispose(()=>{cancelled=true;reset()})
watch(()=>pages.value[0],async (page,_,cleanup)=>{
  if(!page||!doc.value)return
  const stop=new AbortController()
  cleanup(()=>stop.abort())
  try{
    const result=await picture(doc.value,page,650,stop.signal)
    if(!stop.signal.aborted)preview.value=result.blob
  }catch{if(!stop.signal.aborted)failed.value=true}
})
async function choose(){
  const el=input.value
  const file=el?.files?.[0]
  if(!el||!file)return
  el.value=''
  reset()
  busy.value=true
  failed.value=false
  try{
    const pdf=await readPDF(file)
    if(cancelled){await pdf.loadingTask.destroy();return}
    doc.value=pdf
    name.value=file.name
    range.value=pdf.numPages===1?'1':'1–'+Math.min(120,pdf.numPages)
  }catch{failed.value=true}
  finally{busy.value=false}
}
async function place(){
  const pdf=doc.value
  if(!pdf||busy.value||!pages.value.length)return
  failed.value=false
  busy.value=true
  progress.value=0
  controller=new AbortController()
  try{
    if(await importPDF(store,pdf,pages.value,name.value,n=>{progress.value=n},controller.signal,editable.value))open.value=false
    else failed.value=true
  }catch{if(!controller?.signal.aborted)failed.value=true}
  finally{controller=undefined;busy.value=false}
}
const secondary='flex h-8 items-center justify-center gap-2 rounded-md border border-border px-3 text-xs hover:bg-hover disabled:opacity-40'
</script>
<template>
  <AppDialog v-model:open="open" :heading="t.pdf" size="md" :ui="{body:'flex flex-col gap-3 p-5 text-xs'}">
    <input ref="picker" type="file" class="hidden" data-test-id="pdf-picker" accept=".pdf,application/pdf" @change="choose"/>
    <div class="grid min-h-44 place-items-center rounded-lg border border-border bg-hover p-3">
      <img v-if="url" :src="url" :alt="t.preview" class="max-h-60 max-w-full object-contain shadow"/>
      <button v-else type="button" :class="secondary" :disabled="busy" data-test-id="pdf-choose" @click="input?.click()"><icon-lucide-file-up class="size-4"/>{{t.pdfFile}}</button>
    </div>
    <div v-if="doc" class="flex items-center gap-3">
      <span class="min-w-0 flex-1 truncate font-medium">{{name}}</span>
      <span class="text-muted">{{doc.numPages}} {{t.pages}}</span>
      <button type="button" :class="secondary" :disabled="busy" @click="input?.click()">{{t.pdfFile}}</button>
    </div>
    <label v-if="doc" class="flex flex-col gap-1">
      {{t.pdfPages}}
      <input v-model="range" class="h-8 rounded-md bg-input px-3 ring-accent focus:ring-1" :aria-invalid="!pages.length" data-test-id="pdf-pages" :disabled="busy"/>
      <span class="text-2xs" :class="pages.length?'text-muted':'text-danger'">{{t.pdfRange}} {{t.max}}</span>
    </label>
    <label v-if="doc" class="flex cursor-pointer items-start gap-2 rounded-lg bg-hover p-3">
      <input v-model="editable" type="checkbox" class="mt-0.5 accent-[#ff5c16]" data-test-id="pdf-editable" :disabled="busy"/>
      <span class="flex flex-col gap-1"><span class="font-medium">{{t.pdfEditable}}</span>
      <span class="sr-only">{{t.pdfEditableInfo}}</span></span>
    </label>
    <span v-if="failed" role="alert" class="text-red-500">{{t.pdfFailed}}</span>
    <progress v-if="busy" :max="pages.length||1" :value="progress||undefined" class="h-1 w-full accent-[#ff5c16]"/>
    <template #footer>
      <button type="button" :class="secondary" @click="open=false">{{busy?t.stop:common.cancel}}</button>
      <button type="button" data-test-id="pdf-insert" class="h-8 rounded-md bg-[#ff5c16] px-4 text-xs font-medium text-white hover:bg-[#ea5111] disabled:opacity-50" :disabled="!doc||busy||!pages.length" @click="place">{{t.insert}} · {{pages.length}}</button>
    </template>
  </AppDialog>
</template>

<script setup lang="ts">
import {computed,nextTick,ref,useTemplateRef,watch} from 'vue'
import {linkFromInput} from '@open-pencil/core/text'
import {slideNumbers,slideRows,readLayerLink,withLayerLink} from '@open-pencil/scene-graph/slides'
import type {HyperlinkTarget,SceneNode} from '@open-pencil/scene-graph'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {textLinkRequests} from '@/app/editor/text-link'
import IconButton from '@/components/ui/button/IconButton.vue'

const {node}=defineProps<{node:SceneNode}>()
const store=useEditorStore()
const t=useMessages('slideLayer')
const typography=useMessages('panels/typography')
const field=useTemplateRef<HTMLInputElement>('field')
const link=useSceneComputed(()=>{
  void store.state.textSelectionVersion
  return node.type==='TEXT'?store.getTextLink(node.id):readLayerLink(node)
})
const slides=useSceneComputed(()=>{
  const numbers=slideNumbers(store.graph,store.state.currentPageId)
  return slideRows(store.graph,store.state.currentPageId).flat().map(slide=>({id:slide.id,number:numbers.get(slide.id),name:slide.name}))
})
const shown=computed(()=>{
  const target=link.value
  if(!target)return ''
  if(target.type==='URL')return target.value
  const to=slides.value.find(item=>item.id===target.value)
  return String(to?.number??to?.name??store.getNode(target.value)?.name??target.value)
})
const value=ref(shown.value)
const invalid=ref(false)
const revert=()=>{value.value=shown.value;invalid.value=false}
watch(shown,revert)
async function focus(){
  await nextTick()
  field.value?.focus()
  field.value?.select()
}
watch(textLinkRequests,focus)
function setLink(link:HyperlinkTarget|null){
  if(node.type==='TEXT')store.setTextLink(node.id,link)
  else{
    const target=store.getNode(node.id)
    if(!target||target.locked)return
    store.updateNodeWithUndo(node.id,{pluginData:withLayerLink(target,link)},t.value.link)
  }
}
function save(){
  const raw=value.value.trim()
  if(raw===shown.value){revert();return}
  if(/^#?\d+$/.test(raw)){
    const index=Number(raw.replace(/^#/,''))
    const slide=slides.value.find(s=>Number(s.number)===index)
    invalid.value=!slide
    if(slide)setLink({type:'NODE',value:slide.id})
    return
  }
  const link=linkFromInput(raw)
  invalid.value=link===undefined
  if(link!==undefined)setLink(link)
}
function remove(){
  setLink(null)
  revert()
}
</script>
<template>
  <div class="flex flex-col gap-3 border-b border-border px-4 py-4 text-2xs">
    <div class="flex h-6 items-center justify-between font-semibold">{{t.link}}
      <IconButton v-if="link" class="size-6" :label="typography.removeLink" data-property="remove-text-link" @click="remove"><icon-lucide-unlink class="size-3.5"/></IconButton>
      <IconButton v-else class="size-6" :label="t.addLink" @click="focus"><icon-lucide-link class="size-3.5"/></IconButton>
    </div>
    <input ref="field" v-model="value" class="h-6 w-full rounded-md border border-transparent bg-hover px-2 focus:border-accent aria-invalid:border-red-500"
       :aria-label="t.link" :placeholder="t.linkTo" :aria-invalid="invalid" :title="invalid?t.badLink:shown"
       type="text" data-property="text-link" autocomplete="off" spellcheck="false"
       @keydown.enter.prevent.stop="field?.blur()" @blur="save" @input="invalid=false" @keydown.esc.stop="revert();field?.blur()"/>
    <span v-if="invalid" class="text-red-500" role="alert">{{t.badLink}}</span>
  </div>
</template>

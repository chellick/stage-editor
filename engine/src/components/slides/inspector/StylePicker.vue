<script setup lang="ts">
import {computed,ref} from 'vue'
import type {SceneNode,SharedStyleKind} from '@open-pencil/scene-graph'
import {colorToSRGBHex,colorToFill} from '@open-pencil/scene-graph/color'
import {withSlideMedia} from '@open-pencil/scene-graph/slides'
import {getSharedStyles,sharedStyleRefKey,sharedStylePatch,sharedStyleDetachPatch,sharedStyleTypeForKind} from '@open-pencil/scene-graph/shared-styles'
import {standardStyleName} from '@open-pencil/scene-graph/font-style'
import {useLibraryAssetSource} from '@open-pencil/vue/controls/library-assets'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {loadFont} from '@/app/editor/fonts'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import {stageAction,stageError} from '@/app/stage/session'
import AppPicker from '@/components/ui/select/AppPicker.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

const {kind,node}=defineProps<{kind:Exclude<SharedStyleKind,'grid'>;node:SceneNode}>()
const store=useEditorStore()
const common=useMessages('common')
const t=useMessages('panels')
const lib=useMessages('slideLibrary')
const source=useLibraryAssetSource()
const open=ref(false)
const label=computed(()=>t.value[({fill:'fillStyle',text:'textStyle',stroke:'strokeStyle',effect:'effectStyle'} as const)[kind]])
const paint=computed(()=>kind==='fill'||kind==='stroke')
const path=computed(()=>kind==='stroke'?'strokes/0/color':'fills/0/color')
const field=computed(()=>kind==='stroke'?'strokes':'fills')
const original=useSceneComputed(()=>store.graph.getNode(node.id))
const active=computed(()=>original.value?.[sharedStyleRefKey(kind)])
const binding=computed(()=>paint.value?node.boundVariables[path.value]:undefined)
const selected=computed(()=>active.value?'style/'+active.value:binding.value?'variable/'+binding.value:undefined)

type Row={value:string;label:string;group?:string;hex?:string;description?:string}
const items=useSceneComputed(()=>{
  if(!open.value)return []
  const graph=store.graph
  const rows:Row[]=[]
  if(active.value||binding.value)rows.push({value:'detach',label:t.value.none})
  for(const style of getSharedStyles(graph,kind)){
    const layer=graph.getNode(style.nodeId)
    const color=paint.value&&layer?.fills[0]?.type==='SOLID'?layer.fills[0].color:null
    rows.push({value:'style/'+style.id,label:style.name,group:label.value,hex:color?colorToSRGBHex(color,graph.documentColorSpace):undefined})
  }
  for(const s of source?.styles(kind)??[])rows.push({value:'add-style/'+s.id,label:s.name,group:s.libraryName+' · '+label.value})
  if(paint.value){
    for(const variable of graph.variables.values()){
      const collection=graph.variableCollections.get(variable.collectionId)
      if(!collection||collection.deleted||variable.type!=='COLOR'||variable.deleted)continue
      const color=graph.resolveColorVariableForNode(node.id,variable.id)
      if(!color)continue
      rows.push({value:'variable/'+variable.id,label:variable.name,hex:colorToSRGBHex(color,graph.documentColorSpace),group:collection.name})
    }
    for(const s of source?.variables(['COLOR'])??[]){
      rows.push({value:'add-variable/'+s.id,label:s.name,group:s.libraryName+' · '+s.collection,hex:s.color?colorToSRGBHex(s.color,graph.documentColorSpace):undefined})
    }
  }
  rows.push({value:'manage',group:lib.value.title,label:lib.value.edit})
  return rows
})
const colors=computed(()=>new Map(items.value.map(item=>[item.value,item.hex])))
async function update(key:string){
  const graph=store.graph
  const id=node.id
  const target=graph.getNode(id)
  if(key==='manage'){void stageAction('libraries');return}
  if(!canEditMedia(store,target))return
  const option=key.slice(key.indexOf('/')+1)
  try{
    if(key==='detach'){
      if(active.value)store.updateNodeWithUndo(id,sharedStyleDetachPatch(kind),label.value)
      else if(binding.value)store.unbindVariable(id,path.value)
    }else if(key.startsWith('style/')||key.startsWith('add-style/')){
      const ref=key.startsWith('add-')?source?.importStyle(option):option
      const style=ref&&graph.getSharedStyleNode(ref,sharedStyleTypeForKind(kind))
      if(!ref||!style)return
      if(kind==='text')await loadFont(style.fontFamily,standardStyleName(style.fontWeight,style.italic))
      if(store.graph!==graph||!canEditMedia(store,graph.getNode(id)))return
      const patch=sharedStylePatch(graph,kind,target,ref,style)
      if(paint.value){
        patch.boundVariables=Object.fromEntries(Object.entries(target.boundVariables).filter(([k])=>!k.startsWith(field.value+'/')))
        if(kind==='fill')patch.pluginData=withSlideMedia(target,null)
      }
      store.updateNodeWithUndo(id,patch,label.value)
    }else{
      const ref=key.startsWith('add-')?source?.importVariable(option):option
      const token=ref&&graph.variables.get(ref)
      if(!ref||!token)return
      const color=graph.resolveColorVariableForNode(id,ref)
      if(!color)return
      const fill={...colorToFill('#000000',graph.documentColorSpace),color}
      store.undo.runBatch(label.value,()=>{
        if(kind==='fill'&&(target.fills[0]?.type!=='SOLID'||!target.fills[0].visible||target.fillStyleId)){
          store.updateNodeWithUndo(id,{fills:[fill,...target.fills.slice(1)],fillStyleId:null,pluginData:withSlideMedia(target,null)},label.value)
        }
        if(kind==='stroke'&&(target.strokes[0]?.type!=='SOLID'||!target.strokes[0].visible||target.strokeStyleId)){
          store.updateNodeWithUndo(id,{strokes:[{...fill,weight:target.strokes[0]?.weight??4,align:'CENTER'},...target.strokes.slice(1)],strokeStyleId:null},label.value)
        }
        store.bindVariable(id,path.value,ref)
      })
    }
    store.requestRender()
  }catch(error){stageError(error)}
}
</script>
<template>
  <AppPicker v-model:open="open" :heading="label" :items="items" :selected="selected" :tooltip="label" side="left" align="start"
    :search-placeholder="t.searchStyles" :empty-label="t.noStylesFound" :close-label="common.close" @select="update">
    <template #trigger>
      <IconButton :label="label" class="size-6" :data-slide-style-picker="kind" :disabled="!canEditMedia(store,original)">
        <icon-lucide-layout-grid class="size-3.5"/>
      </IconButton>
    </template>
    <template #leading="{item}">
      <span v-if="colors.get(item.value)" class="size-4 rounded-sm border border-black/10" :style="{backgroundColor:colors.get(item.value)}"/>
      <icon-lucide-library v-else-if="item.value==='manage'" class="size-3.5"/>
      <icon-lucide-unlink v-else-if="item.value==='detach'" class="size-3.5"/>
      <icon-lucide-type v-else-if="kind==='text'" class="size-3.5"/>
      <icon-lucide-layout-grid v-else class="size-3.5"/>
    </template>
  </AppPicker>
</template>

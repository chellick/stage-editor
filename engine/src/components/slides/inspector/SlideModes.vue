<script setup lang="ts">
import type {SceneNode} from '@open-pencil/scene-graph'
import {setVariableMode,variableModeChoices} from '@open-pencil/vue/controls/variable-modes'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import VariableModeMenu from '@/components/properties/variable-modes/VariableModeMenu.vue'
import VariableModeRows from '@/components/properties/variable-modes/VariableModeRows.vue'

const {node}=defineProps<{node:SceneNode}>()
const store=useEditorStore()
const t=useMessages('panels')
const messages=useMessages('variables/panel')
const targets=useSceneComputed(()=>{
  const actual=store.graph.getNode(node.id)
  if(!canEditMedia(store,actual))return []
  const selected=Array.from(store.state.selectedIds).flatMap(id=>{
    const item=store.graph.getNode(id)
    return canEditMedia(store,item)&&item.type===actual.type?[item]:[]
  })
  return selected.some(item=>item.id===actual.id)?selected:[actual]
})
const choices=useSceneComputed(()=>variableModeChoices(store,targets.value,messages.value.numberedCollection))
const applied=useSceneComputed(()=>choices.value.filter(item=>item.value!==null))
function choose(collection:string,mode:string|null){
  setVariableMode(store,targets.value,collection,mode)
  store.requestRender()
}
</script>
<template>
  <section v-if="choices.length" data-test-id="slide-modes" class="border-b border-border px-4 py-2 text-2xs">
    <div class="flex h-7 items-center justify-between font-medium">
      {{t.variableModeHeading}}<VariableModeMenu :choices="choices" @set="choose"/>
    </div>
    <VariableModeRows :choices="applied" @set="choose"/>
  </section>
</template>

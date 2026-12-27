<script setup lang="ts">
import {computed} from 'vue'
import {CHART_KINDS} from '@open-pencil/scene-graph/slides'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {detachData,selectedData,setData} from '@/app/editor/slides/data/model'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import {stageAction} from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
const store=useEditorStore()
const t=useMessages('slideData')
const target=useSceneComputed(()=>selectedData(store))
const active=computed(()=>target.value?.block)
const disabled=useSceneComputed(()=>!canEditMedia(store,target.value?.node))
function reflow(){
  const item=target.value
  if(item)setData(store,item.block,item.node.id)
}
function change(event:Event){
  const item=target.value
  const element=event.target
  if(!item||item.block.type!=='chart'||!(element instanceof HTMLSelectElement))return
  const kind=CHART_KINDS.find(key=>key===element.value)
  if(kind)setData(store,{type:'chart',values:{...item.block.values,kind}},item.node.id)
}
</script>
<template>
  <section v-if="target&&active" data-test-id="data-section" class="flex shrink-0 flex-col gap-2.5 border-b border-border px-4 py-3 text-2xs">
    <div class="flex h-6 items-center gap-1">
      <h3 class="me-auto font-semibold">{{active.type==='table'?t.table:t.chart}}</h3>
      <IconButton :label="t.fit" :disabled="disabled" class="size-6" @click="reflow"><icon-lucide-scan class="size-3.5"/></IconButton>
      <IconButton :label="t.detach" :disabled="disabled" class="size-6" data-test-id="data-detach" @click="detachData(store,target.node.id)"><icon-lucide-ungroup class="size-3.5"/></IconButton>
    </div>
    <select v-if="active.type==='chart'" class="h-7 w-full min-w-0 rounded-md bg-hover px-1.5" data-test-id="data-select-kind" :aria-label="t.chart" :disabled="disabled"
      :value="active.values.kind" @change="change">
      <option v-for="kind in CHART_KINDS" :key="kind" :value="kind">{{t[kind]}}</option>
    </select>
    <p v-else class="text-muted">{{t.rows}} {{active.values.rows.length}} · {{t.columns}} {{active.values.rows[0].length}}</p>
    <button type="button" class="flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-border font-medium hover:bg-hover"
      :disabled="disabled" data-test-id="edit-data" @click="stageAction('edit-data')">
      <icon-lucide-table-2 class="size-3.5"/>{{t.edit}}
    </button>
  </section>
</template>

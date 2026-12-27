<script setup lang="ts">
import {PopoverTrigger,PopoverPortal,PopoverContent} from 'reka-ui'
import {computed,ref} from 'vue'

import type {Tool} from '@open-pencil/core'
import type { ShapeWithTextType } from '@open-pencil/scene-graph/shape-with-text'
import { useShapeWithText } from '@open-pencil/vue/controls/shape-with-text'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import {stageAction} from '@/app/stage/session'
import { toolIcons } from '@/components/icons'
import {SHAPE_KIND_ICONS} from '@/components/icons/shapes'
import {useShapeKindLabels} from '@/components/shapes/labels'
import {useToolLabels} from '@/components/toolbar/labels'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'

const store=useEditorStore()
const stage=useMessages('stage')
const data=useMessages('slideData')
const labels=useToolLabels()
const kindLabel=useShapeKindLabels()
const {drawKind}=useShapeWithText()
const shapeTools: Tool[]=['RECTANGLE','ELLIPSE','STAR','LINE','POLYGON','CONNECTOR','SHAPE_WITH_TEXT']
const active=computed(()=>shapeTools.includes(store.state.activeTool))
const open=ref(false)
const more=ref(false)
const popover=usePopoverUI({content:'w-auto rounded-xl p-2'})
function tool(value: Tool){
  return {id:value,label:labels.value[value],icon:toolIcons[value],choose:()=>store.setTool(value)}
}
function shape(value:ShapeWithTextType,alias?:Tool){
  return {id:alias??value,label:kindLabel.value(value),icon:SHAPE_KIND_ICONS[value],choose:()=>drawKind(value)}
}
const items=computed(()=>[
  shape('SQUARE','RECTANGLE'),shape('ELLIPSE'),shape('DIAMOND'),shape('TRIANGLE_UP'),
  shape('STAR'),shape('PLUS'),shape('ARROW_LEFT'),shape('ARROW_RIGHT'),
  shape('SPEECH_BUBBLE'),tool('LINE'),tool('CONNECTOR')
])
const extras=computed(()=>[
  tool('POLYGON'),shape('TRIANGLE_DOWN'),shape('ROUNDED_RECTANGLE'),shape('PENTAGON'),
  shape('HEXAGON'),shape('CHEVRON'),shape('ENG_DATABASE'),shape('PARALLELOGRAM_RIGHT'),
  shape('DOCUMENT_SINGLE'),shape('TRAPEZOID'),shape('SHIELD'),shape('OR')
])
</script>
<template>
  <AppPopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <IconButton :label="stage.shapes" :active="active||open" toggle data-test-id="deck-shapes" class="size-8 shrink-0 rounded-[0.3125rem] text-surface aria-pressed:border-transparent aria-pressed:bg-[#ff5c16] aria-pressed:text-white">
        <icon-lucide-shapes class="size-4.5"/>
      </IconButton>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent :class="popover.content" :side-offset="12" side="top" :aria-label="stage.shapes">
        <div class="grid grid-cols-4">
          <IconButton v-for="item in items" :key="item.id" class="size-10 rounded-md text-surface" :label="item.label"
            :data-shape="item.id" @click="item.choose();open=false"><component :is="item.icon" class="size-5"/></IconButton>
          <IconButton class="size-10 rounded-md text-surface" :label="stage.more" :active="more" toggle @click="more=!more">
            <icon-lucide-ellipsis class="size-5"/>
          </IconButton>
        </div>
        <div v-if="more" class="mt-1 grid grid-cols-4 border-t border-border pt-1">
          <IconButton v-for="item in extras" :key="item.id" class="size-10 rounded-md text-surface" :label="item.label" :data-shape="item.id"
            @click="item.choose();open=false"><component :is="item.icon" class="size-5"/></IconButton>
        </div>
        <div class="mt-1 flex gap-1 border-t border-border pt-1.5 text-2xs">
          <button type="button" data-test-id="insert-chart" class="flex h-7 items-center justify-center gap-1 rounded-md px-1.5 hover:bg-hover" @click="open=false;stageAction('chart')"><icon-lucide-chart-column class="size-3.5"/>{{data.chart}}</button>
          <button type="button" data-test-id="insert-table" class="flex h-7 items-center justify-center gap-1 rounded-md px-1.5 hover:bg-hover" @click="open=false;stageAction('table')"><icon-lucide-table-2 class="size-3.5"/>{{data.table}}</button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </AppPopoverRoot>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import InsertIconButton from '@/components/icon-picker/InsertIconButton.vue'
import { toolIcons } from '@/components/icons'
import { useToolLabels } from '@/components/toolbar/labels'
import IconButton from '@/components/ui/button/IconButton.vue'

import MediaButton from './media/MediaButton.vue'
import SlidesActions from './SlidesActions.vue'
import SlidesShapes from './SlidesShapes.vue'
import SlidesToolGroup from './SlidesToolGroup.vue'

const {tabId, advanced=false} = defineProps<{tabId:string;advanced?:boolean}>()
const emit = defineEmits<{ design: [] }>()
const store = useEditorStore()
const labels = useToolLabels()
const slides = useMessages('slides')
const stage = useMessages('stage')
const editable = computed(() => {
  const profile=resolveEditorProfile(store.state)
  return profile.edits && profile.layerEdits === 'all'
})
const button =
  'size-8 shrink-0 rounded-[0.3125rem] text-surface hover:bg-hover aria-pressed:border-transparent aria-pressed:bg-[#ff5c16] aria-pressed:text-white aria-pressed:hover:bg-[#e65211]'
const mainTools = ['TEXT'] as const
const designTools = ['RECTANGLE','LINE','ELLIPSE','POLYGON','STAR','SECTION','CONNECTOR'] as const
</script>
<template>
  <div data-canvas-obstacle data-test-id="deck-tools"
    class="absolute bottom-3 left-1/2 z-20 flex h-12 max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-2 overflow-x-auto rounded-[0.8125rem] bg-panel p-2 text-surface shadow-[0_0_0_1px_#00000012,0_2px_6px_#00000014,0_6px_20px_#0000000d] scrollbar-none">
    <SlidesToolGroup :label="stage.moveTools" :list="editable?['SELECT','HAND','SCALE','ZOOM']:['SELECT','HAND','ZOOM']"/>
    <template v-if="editable">
      <template v-if="!advanced">
        <IconButton v-for="tool in mainTools" :key="tool" :label="labels[tool]" :class="button" :data-deck-tool="tool"
          toggle :active="store.state.activeTool===tool" @click="store.setTool(tool)">
          <component :is="toolIcons[tool]" class="size-4.5"/>
        </IconButton>
        <MediaButton :class="button"/>
        <SlidesShapes/>
      </template>
      <template v-else>
        <IconButton :label="labels.FRAME" :class="button" data-deck-tool="FRAME" toggle :active="store.state.activeTool==='FRAME'"
          @click="store.setTool('FRAME')"><icon-lucide-frame class="size-4.5"/></IconButton>
        <SlidesToolGroup :label="stage.shapeTools" :list="[...designTools]"/>
        <SlidesToolGroup :label="stage.creationTools" :list="['PEN','PENCIL']"/>
        <SlidesToolGroup :label="stage.typeTools" :list="['TEXT','STICKY','SPEC']"/>
      </template>
      <IconButton :label="labels.COMMENT" :class="button" data-deck-tool="COMMENT" toggle :active="store.state.activeTool==='COMMENT'"
        @click="store.setTool(store.state.activeTool==='COMMENT'?'SELECT':'COMMENT')">
        <icon-lucide-message-circle class="size-4.5"/>
      </IconButton>
      <SlidesActions :tab-id="tabId"/>
      <InsertIconButton anchored/>
    </template>
    <span class="h-6 w-px shrink-0 bg-border"/>
    <IconButton :label="(advanced?stage.slidesMode:slides.designMode)+' ('+formatShortcut('Shift+D')+')'" :active="advanced" toggle
      :data-test-id="advanced?'deck-return':'deck-design-mode'"
      class="flex h-7 w-[3.875rem] shrink-0 items-center justify-between gap-0 rounded-full bg-hover p-0.5 text-surface hover:bg-black/10 aria-pressed:border-transparent aria-pressed:bg-hover aria-pressed:text-surface dark:hover:bg-white/10"
      @click="emit('design')">
      <span class="flex h-6 w-7 items-center justify-center rounded-full" :class="{'bg-panel shadow-sm':!advanced}">
        <icon-lucide-presentation class="size-3.5" />
      </span>
      <span class="flex h-6 w-7 items-center justify-center rounded-full" :class="{'bg-panel shadow-sm':advanced}">
        <icon-lucide-pen-tool class="size-3.5" />
      </span>
    </IconButton>
  </div>
</template>

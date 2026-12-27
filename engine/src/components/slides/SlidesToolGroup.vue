<script setup lang="ts">
import { DropdownMenuContent,DropdownMenuItem,DropdownMenuPortal,DropdownMenuTrigger } from 'reka-ui'
import {computed,ref} from 'vue'

import type {Tool} from '@open-pencil/core'

import {useEditorStore} from '@/app/editor/active-store'
import {toolIcons} from '@/components/icons'
import {useToolLabels} from '@/components/toolbar/labels'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import {useMenuUI} from '@/components/ui/menu/menu'

const {list,label} = defineProps<{list:[Tool,...Tool[]];label:string}>()
const store = useEditorStore()
const labels=useToolLabels()
const last=ref<Tool>(list[0])
const selected = computed(()=>list.includes(store.state.activeTool))
const current=computed(()=> selected.value ? store.state.activeTool : list.includes(last.value)?last.value:list[0])
const ui=useMenuUI({content:'min-w-42',item:'justify-start gap-2.5'})
function choose(tool:Tool){last.value=tool;store.setTool(tool)}
</script>
<template>
  <div class="group flex h-8 shrink-0 items-center rounded-[0.3125rem] hover:bg-hover">
    <IconButton :label="labels[current]" :data-deck-tool="current" :active="selected" toggle
      class="size-8 shrink-0 rounded-[0.3125rem] text-surface aria-pressed:border-transparent aria-pressed:bg-[#ff5c16] aria-pressed:text-white aria-pressed:hover:bg-[#e65211]"
      @click="choose(current)"><component :is="toolIcons[current]" class="size-4.5"/></IconButton>
    <AppDropdownMenuRoot>
      <DropdownMenuTrigger as-child>
        <IconButton :label="label" :data-deck-group="list[0]" class="ms-px h-8 w-4 shrink-0 rounded-[0.3125rem] px-0 text-surface hover:bg-black/10 data-[state=open]:bg-hover dark:hover:bg-white/10">
          <icon-lucide-chevron-down class="size-3"/>
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent side="top" align="start" :align-offset="-33" :side-offset="12" :class="ui.content">
          <DropdownMenuItem v-for="tool in list" :key="tool" :class="ui.item" :data-tool-option="tool" @select="choose(tool)">
            <component :is="toolIcons[tool]" class="size-4"/>
            {{labels[tool]}}<icon-lucide-check v-if="tool===store.state.activeTool" class="ms-auto size-3.5"/>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
  </div>
</template>

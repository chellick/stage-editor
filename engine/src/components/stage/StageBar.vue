<script setup lang="ts">
import { defineAsyncComponent,useTemplateRef, watch } from 'vue'
import {useMessages} from '@open-pencil/vue/i18n'

import {activeEditing,editingDialog,editingPeople,showEditors} from '@/app/stage/editing'
import {loadingLocalFile} from '@/app/stage/host'
import {macFullscreen,guideVisible} from '@/app/stage/session'
import {activeTab, allTabs, closeTab, createDocumentTab, switchTab} from '@/app/tabs'
import IconButton from '@/components/ui/button/IconButton.vue'

const StageGuide=defineAsyncComponent(()=>import('./StageGuide.vue'))
const EditingDialog=defineAsyncComponent(()=>import('./EditingDialog.vue'))
const lan=useMessages('lanEditing')
const menu = useMessages('menu')
const files = useMessages('files')
const slides = useMessages('slides')
const stage = useMessages('stage')
const strip=useTemplateRef<HTMLElement>('strip')
watch(activeTab,()=>strip.value?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest',inline:'nearest'}),{flush:'post'})
</script>

<template>
  <div data-test-id="stage-bar" class="relative flex h-[2.375rem] min-h-[2.375rem] items-end overflow-hidden border-b border-border bg-[#e6e6e6] text-surface select-none [-webkit-app-region:drag] dark:bg-[#181818]">
    <div class="w-21 shrink-0" :class="{'!w-2':macFullscreen}" />
    <div ref="strip" role="tablist" class="flex max-w-[calc(100%-12rem)] items-end overflow-x-auto scrollbar-none [-webkit-app-region:no-drag]">
      <div v-for="tab in allTabs" :key="tab.id" class="group relative flex h-8 shrink-0 items-center gap-2 rounded-t-lg text-2xs hover:bg-panel/50 data-[current=true]:bg-panel" :data-current="tab.isActive">
        <button type="button" class="flex h-full items-center gap-2 rounded-t-lg px-3 text-start" :class="{'!pe-8':!tab.isHome}" role="tab" :aria-selected="tab.isActive" :aria-label="tab.isHome ? files.home : tab.name" @click="switchTab(tab.id)" @auxclick.middle="!tab.isHome && closeTab(tab.id)">
          <icon-lucide-house v-if="tab.isHome" class="size-4" />
          <template v-else>
            <icon-lucide-gallery-horizontal-end v-if="tab.fileKind==='slides'" class="size-3.5 text-[#ed672f]" />
            <icon-lucide-pen-tool v-else-if="tab.fileKind==='design'" class="size-3.5 text-[#549eff]" />
            <icon-lucide-file v-else class="size-3.5" />
            <span class="max-w-42 truncate font-medium">{{ tab.name }}</span>
          </template>
        </button>
        <button v-if="!tab.isHome" type="button" :aria-label="menu.closeTab" class="absolute end-1.5 flex size-5 items-center justify-center rounded hover:bg-hover" @click.stop="closeTab(tab.id)">
          <span v-if="tab.isDirty" class="size-1.5 rounded-full bg-muted group-hover:hidden" />
          <icon-lucide-x class="size-3 group-hover:block" :class="{'hidden':tab.isDirty,'opacity-0 group-hover:opacity-100':!tab.isActive}" />
        </button>
      </div>
    </div>
    <IconButton class="mx-1 mb-0.5 size-7 [-webkit-app-region:no-drag]" :label="slides.newPresentation" data-test-id="stage-new-tab" @click="createDocumentTab('slides')"><icon-lucide-plus class="size-4" /></IconButton>
    <IconButton class="mb-0.5 size-7 shrink-0 [-webkit-app-region:no-drag]" :label="stage.newDesign" data-test-id="stage-new-design" @click="createDocumentTab('design')"><icon-lucide-pen-tool class="size-3.5" /></IconButton>
    <div v-if="loadingLocalFile" data-test-id="loading-file" class="ms-auto flex h-9 min-w-0 items-center gap-2 pe-4 text-2xs text-muted">
      <span class="max-w-40 truncate">{{loadingLocalFile.name}}</span>
      <progress class="h-1 w-20 accent-[#ff5c16]" :max="loadingLocalFile.size" :value="loadingLocalFile.loaded"/>
      <span>{{Math.round(100*loadingLocalFile.loaded/loadingLocalFile.size)}}%</span>
    </div>
    <button v-else-if="activeEditing" type="button" class="ms-auto me-3 mb-1 flex h-7 shrink-0 items-center gap-2 rounded-full bg-panel px-3 text-2xs font-medium hover:bg-hover [-webkit-app-region:no-drag]" data-test-id="editing-status" @click="showEditors('people')">
      <span class="size-1.5 rounded-full" :class="activeEditing.connected.value?'bg-emerald-500':'bg-amber-500'"/>
      <icon-lucide-users class="size-3.5"/>
      {{activeEditing.connected.value?lan.count+' · '+(editingPeople.length+1):lan.retry}}
    </button>
  </div>
  <StageGuide v-if="guideVisible" v-model:open="guideVisible"/>
  <EditingDialog v-if="editingDialog"/>
</template>

<script setup lang="ts">
import {computed} from 'vue'
import {getNodeEditCapability} from '@open-pencil/core'
import type {SceneNode} from '@open-pencil/scene-graph'
import {readIcon} from '@open-pencil/scene-graph/icons'
import {shapeWithTextLabel} from '@open-pencil/scene-graph/generated'
import {useShapeWithText} from '@open-pencil/vue/controls/shape-with-text'
import {slideNumbers,readSlideMedia} from '@open-pencil/scene-graph/slides'
import {useSelectionState} from '@open-pencil/vue/editor/selection-state'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {selectedData} from '@/app/editor/slides/data/model'
import {selectedInteraction} from '@/app/editor/slides/live'
import {mediaSlide} from '@/app/editor/slides/media/actions'
import {stageAction} from '@/app/stage/session'
import DesignPanel from '@/components/DesignPanel.vue'
import ShapeKindPicker from '@/components/shapes/ShapeKindPicker.vue'
import {useShapeKindLabels} from '@/components/shapes/labels'
import {readGenerated} from '@/app/editor/slides/graphics/art'
import {matchInSlide} from '@/app/editor/slides/commands/selections'
import SlideColors from './inspector/SlideColors.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import ThemeSection from './themes/ThemeSection.vue'
import SlideBackground from './themes/SlideBackground.vue'
import SlideText from './inspector/SlideText.vue'
import SlideAlignment from './inspector/SlideAlignment.vue'
import SlideModes from './inspector/SlideModes.vue'
import SlideLink from './inspector/SlideLink.vue'
import SlideAppearance from './inspector/SlideAppearance.vue'
import MediaSlot from './templates/MediaSlot.vue'

const store=useEditorStore()
const art=useMessages('graphics')
const labels=useMessages('slideCommands')
const messages=useMessages('slides')
const t=useMessages('slideLayer')
const {selectedNode:node}=useSelectionState()
const generated=computed(()=>readGenerated(node.value??undefined))
const shapeLabels=useShapeKindLabels()
const {setKind,kind}=useShapeWithText()
const slide=useSceneComputed(()=>mediaSlide(store))
const selectedLayer=useSceneComputed(()=>[...store.state.selectedIds].some(id=>{
  const node=store.graph.getNode(id)
  return node&&!['SLIDE','SLIDE_ROW','SLIDE_GRID'].includes(node.type)
}))
const editingShapeText=useSceneComputed(()=>{
  if(!node.value||node.value.type!=='SHAPE_WITH_TEXT')return
  const label=shapeWithTextLabel(store.graph,node.value)
  if(!label||store.state.editingTextId!==label.id)return
  void store.state.textSelectionVersion
  return {...label,...store.getTextSelectionStyle(label)}
})
function editLabel(){
  const target=node.value&&shapeWithTextLabel(store.graph,node.value)
  if(!target||target.locked||node.value?.locked)return
  store.startTextEditing(target.id)
  store.textEditor?.selectAll()
  store.requestRender()
}
const names:Partial<Record<SceneNode['type'],'text'|'frame'|'square'|'ellipse'|'star'|'polygon'|'vector'|'line'>>={
  TEXT:'text',FRAME:'frame',RECTANGLE:'square',ELLIPSE:'ellipse',STAR:'star',POLYGON:'polygon',VECTOR:'vector',LINE:'line'
}
const layerName=computed(()=>t.value[names[node.value?.type??'RECTANGLE']??'shape'])
const compact=useSceneComputed(()=>{
  const item=node.value
  return !!item&&(item.type==='SHAPE_WITH_TEXT'||!!names[item.type])&&getNodeEditCapability(store.graph,item.id).editable&&
    !readIcon(item)&&!readSlideMedia(item)&&!selectedData(store)&&!selectedInteraction(store)&&!item.fills.some(p=>p.visible&&p.type==='IMAGE')&&
    !store.state.nodeEditState&&store.state.activeTool!=='SCALE'
})
const title=useSceneComputed(()=>{
  if(!slide.value)return messages.value.currentSlide
  const number=slideNumbers(store.graph,store.state.currentPageId).get(slide.value.id)
  return number?messages.value.slideNumber({number}):messages.value.skippedSlide
})
</script>
<template>
  <div v-if="selectedLayer&&compact&&node&&slide" :key="node.id" class="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto text-2xs text-surface [&>*]:shrink-0" data-test-id="slide-layer">
    <SlideAlignment/>
    <SlideText v-if="editingShapeText" :node="editingShapeText" :slide="slide"/>
    <SlideText v-else-if="node.type==='TEXT'" :node="node" :slide="slide"/>
    <template v-else>
      <div class="flex h-12 items-center justify-between gap-1 border-b border-border px-4">
        <ShapeKindPicker v-if="kind" :heading="t.shape" :selected="kind" side="left" align="start" @select="setKind">
          <template #trigger>
            <button type="button" class="flex h-7 min-w-0 grow items-center gap-1 rounded px-1 text-[0.8125rem] font-semibold hover:bg-hover" data-test-id="shape-kind">
              <span class="truncate">{{shapeLabels(kind)}}</span><icon-lucide-chevron-down class="size-3"/>
            </button>
          </template>
        </ShapeKindPicker>
        <h3 v-else class="min-w-0 grow truncate text-[0.8125rem] font-semibold" :title="node.name">{{layerName}}</h3>
        <IconButton v-if="kind" data-test-id="shape-type" :label="t.text" class="size-6" @click="editLabel"><icon-lucide-type class="size-4"/></IconButton>
        <IconButton class="size-6" :label="labels.selectMatching" data-test-id="selection-similar" @click="matchInSlide(store,node,'selectMatching')"><icon-lucide-scan class="size-3.5"/></IconButton>
        <IconButton class="size-6" :label="t.more" @click="stageAction('design')"><icon-lucide-settings-2 class="size-3.5"/></IconButton>
      </div>
      <button v-if="generated" type="button" class="mx-4 mt-2 flex h-7 items-center justify-center gap-1.5 rounded-md bg-hover hover:bg-active" data-test-id="graphic-edit" @click="stageAction(generated.type)">
        <template v-if="generated.type==='tex'"><icon-lucide-sigma class="size-3.5"/>{{art.texEdit}}</template>
        <template v-else><icon-lucide-settings-2 class="size-3.5"/>{{art[generated.type]}} · {{art.edit}}</template>
      </button>
      <MediaSlot :node="node"/>
    </template>
    <SlideBackground v-if="node.type!=='LINE'" :slide="editingShapeText??node"/>
    <SlideModes :node="node"/>
    <SlideAppearance :node="editingShapeText??node" :slide="slide"/>
    <SlideColors v-if="node.childIds.length" :node="node"/>
    <SlideLink v-if="node.type!=='TEXT'&&!editingShapeText" :node="node"/>
  </div>
  <DesignPanel v-else-if="selectedLayer"/>
  <div v-else data-test-id="slide-inspector" class="flex min-h-0 flex-1 flex-col overflow-y-auto text-surface [&>*]:shrink-0">
    <h2 class="flex h-11 shrink-0 items-center border-b border-border px-4 text-[0.8125rem] font-semibold">{{title}}</h2>
    <template v-if="slide">
      <ThemeSection :key="slide.id" :slide="slide"/>
      <SlideModes :node="slide"/>
      <SlideBackground :key="'bg'+slide.id" :slide="slide"/>
      <SlideColors :key="slide.id" :node="slide"/>
    </template>
  </div>
</template>

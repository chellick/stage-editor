<script setup lang="ts">
import {PopoverTrigger,PopoverPortal,PopoverContent} from 'reka-ui'
import {computed,onDeactivated,ref,watch} from 'vue'

import type {SceneNode,TextListType} from '@open-pencil/scene-graph'
import {standardStyleName} from '@open-pencil/scene-graph/font-style'
import {MIXED,type MixedValue} from '@open-pencil/vue/controls/node-props'
import {createTypographyPreview} from '@open-pencil/vue/controls/typography'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {TypographyControlsRoot} from '@open-pencil/vue/primitives/TypographyControls'

import {useEditorStore} from '@/app/editor/active-store'
import {loadFont} from '@/app/editor/fonts'
import {applyTextPreset,applyTheme,matchesPreset,prepareTheme,readPart,slideTheme,textPresetChanges} from '@/app/editor/slides/themes'
import {freeTheme,preset,type DeckTheme,type TextPreset} from '@/app/editor/slides/themes/presets'
import {stageAction,stageError} from '@/app/stage/session'
import FontPicker from '@/components/font-picker/SlideFontPicker.vue'
import VariableNumberField from '@/components/properties/VariableNumberField.vue'
import LetterSpacingField from '@/components/properties/typography/LetterSpacingField.vue'
import LineHeightField from '@/components/properties/typography/LineHeightField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import {usePopoverUI} from '@/components/ui/overlay/popover'
import {useInlineSide} from '@/components/ui/direction/inline-side'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import ThemeEditor from '@/components/slides/themes/ThemeEditor.vue'
import StylePicker from './StylePicker.vue'
import SlideLink from './SlideLink.vue'

const {node,slide}=defineProps<{node:SceneNode;slide:SceneNode}>()
const store=useEditorStore()
const p=useMessages('panels')
const t=useMessages('slideTheme')
const labels=useMessages('slideLayer')
const menu=useMessages('menu')
const stage=useMessages('stage')
const active=useSceneComputed(()=>slideTheme(store.graph,slide))
const open=ref(false)
const edit=ref(false)
const side=useInlineSide('start')
const ui=usePopoverUI({content:'w-52 rounded-xl bg-panel p-2 text-2xs text-surface'})
const editorUI=usePopoverUI({content:'w-70 rounded-xl bg-panel p-0 text-2xs text-surface'})
const fontLoader={load:loadFont}
const style=useSceneComputed(()=>{
  const part=readPart(node)
  const rows=active.value.styles
  return rows.find(s=>node.textStyleId&&node.textStyleId===s.ref)??rows.find(s=>s.id===part?.text&&matchesPreset(node,s,part.scale))??rows.find(s=>matchesPreset(node,s))
})
function pick<T>(value:MixedValue<T>):T|''{return value===MIXED?'':value}
const align=computed(()=>[{value:'LEFT',label:p.value.alignLeft},{value:'CENTER',label:p.value.alignCenterHorizontally},{value:'RIGHT',label:p.value.alignRight}])
const lists=computed(()=>[{value:'NONE',label:p.value.listNone},{value:'UNORDERED',label:p.value.listBulleted},{value:'ORDERED',label:p.value.listNumbered}])
const buttons={root:'w-full rounded-md bg-hover',item:'min-w-0 flex-1 rounded-[0.24rem] px-0 data-[state=on]:bg-panel data-[state=on]:shadow-xs'}
let revision=0
async function update(theme:DeckTheme,duplicate=false) {
  const stamp=++revision
  const graph=store.graph
  const id=slide.id
  try{
    await prepareTheme(theme)
    if(revision!==stamp||store.graph!==graph||slide.id!==id)return
    applyTheme(store,id,theme,duplicate?'current':'linked')
  }catch(error){stageError(error)}
}
const preview = createTypographyPreview(store)
onDeactivated(preview.cancel)
watch(open, (shown) => { if (!shown) preview.cancel() }, { flush: 'sync' })
function previewPreset(row:TextPreset,event:PointerEvent) {
  if (!open.value || event.pointerType === 'touch' || node.locked || slide.locked) return
  void preview.show([node], async target => {
    const changes = textPresetChanges(store.graph, target, row)
    await loadFont(row.family, standardStyleName(row.weight, row.italic))
    return changes
  })
}
function apply(key:string){
  preview.cancel()
  applyTextPreset(store,node.id,key)
  open.value=false
}
function reset(){
  const source=active.value
  const original=preset(source.id)
  void update({...original,id:source.id,collection:source.collection,
    styles:original.styles.map(s=>({...s,ref:source.styles.find(row=>row.id===s.id)?.ref})),
    paints:original.paints.map(s=>({...s,ref:source.paints.find(row=>row.id===s.id)?.ref}))})
}
</script>
<template>
  <div data-test-id="slide-type" class="border-b border-border px-4 pb-4">
    <div class="flex h-[46px] items-center justify-between">
      <h3 class="text-[0.8125rem] font-semibold">{{labels.text}}</h3>
      <div class="flex gap-0.5">
        <StylePicker :node="node" kind="text"/>
        <IconButton :label="stage.fonts" class="size-6" @click="stageAction('fonts')"><icon-lucide-type class="size-3.5"/></IconButton>
        <AppPopoverRoot v-model:open="edit">
          <PopoverTrigger as-child>
            <IconButton class="size-6" :label="t.editText" data-test-id="edit-type-styles"><icon-lucide-settings-2 class="size-3.5"/></IconButton>
          </PopoverTrigger>
          <PopoverPortal>
            <PopoverContent :class="editorUI.content" :side="side" :side-offset="14" align="start" :aria-label="t.editText" @open-auto-focus.prevent @close-auto-focus.prevent>
              <ThemeEditor :theme="active" @save="update" @copy="update({...freeTheme(active),name:active.name+' · '+t.copy},true)" @reset="reset" @close="edit=false"/>
            </PopoverContent>
          </PopoverPortal>
        </AppPopoverRoot>
      </div>
    </div>
    <AppPopoverRoot v-model:open="open">
      <PopoverTrigger as-child>
        <button type="button" class="mb-1.5 flex h-8 w-full items-center gap-2 rounded-md border border-border px-2 text-xs font-medium hover:bg-hover" data-test-id="choose-type-style" :aria-label="labels.styleLabel">
          <span class="min-w-0 grow truncate text-start">{{style?.name??t.custom}}</span><icon-lucide-chevron-down class="size-3 text-muted"/>
        </button>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent :class="ui.content" side="bottom" align="start" :side-offset="6" :aria-label="t.text" @close-auto-focus.prevent>
          <div class="mb-1 flex h-7 items-center justify-between px-1 font-semibold">{{t.text}}
            <IconButton :label="t.editText" class="size-6" @click="open=false;edit=true"><icon-lucide-settings-2 class="size-3.5"/></IconButton>
          </div>
          <div class="max-h-80 overflow-y-auto">
            <button type="button" v-for="row in active.styles" :key="row.id" :data-type-style="row.id" :aria-pressed="style?.id===row.id"
              class="flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-xs hover:bg-hover aria-pressed:bg-hover"
              @pointerenter="previewPreset(row,$event)" @pointerleave="preview.cancel" @click="apply(row.id)">
              <icon-lucide-check class="size-3 shrink-0" :class="style?.id===row.id?'':'invisible'"/>
              <span class="min-w-0 grow truncate text-start">{{row.name}}</span>
              <span class="text-2xs text-muted tabular-nums">{{row.size}}</span>
            </button>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
    <TypographyControlsRoot v-slot="ctx" :font-loader="fontLoader">
      <div v-if="ctx.node.value" class="flex min-w-0 flex-col gap-2">
        <div class="flex h-8 min-w-0 items-center [&_button]:h-8">
          <FontPicker :model-value="pick(ctx.merged('fontFamily'))" :label="p.fontFamily" :placeholder="p.mixed" class="w-full min-w-0 flex-1" @select="ctx.actions.setFamily"/>
        </div>
        <div class="grid min-w-0 grid-cols-2 gap-2">
          <div class="flex min-w-0 flex-col gap-0.5">
            <span class="truncate text-muted">{{t.weight}}</span>
            <AppSelect
              data-test-id="font-face"
              :label="p.fontWeight"
              :model-value="pick(ctx.faceName.value)"
              :options="ctx.faces.value"
              :placeholder="p.mixed"
              @preview="ctx.actions.previewFace"
              @update:model-value="ctx.actions.setFace(String($event))"
            />
          </div>
          <div class="flex min-w-0 flex-col gap-0.5" data-test-id="type-size">
            <span class="truncate text-muted">{{t.size}}</span>
            <VariableNumberField :bindable="false" :model-value="ctx.merged('fontSize')" :aria-label="p.fontSize" :min="1" :max="2048"
              :node-id="node.id" :node-ids="[node.id]" binding-path="fontSize"
              @update:model-value="ctx.actions.updateProp('fontSize',$event)" @commit="(v:number,before:number)=>ctx.actions.commitProp('fontSize',v,before)"/>
          </div>
          <div :title="p.lineHeight"><LineHeightField :bindable="false" :nodes="ctx.nodes.value" @update="ctx.actions.updateProp('lineHeight',$event)"
            @commit="(v,before)=>ctx.actions.commitProp('lineHeight',v,before)" @cancel="ctx.actions.cancelProp('lineHeight')"/></div>
          <div :title="p.letterSpacing"><LetterSpacingField :bindable="false" :nodes="ctx.nodes.value" @update="ctx.actions.updateProp('letterSpacing',$event)"
            @commit="(v,before)=>ctx.actions.commitProp('letterSpacing',v,before)" @cancel="ctx.actions.cancelProp('letterSpacing')"/></div>
        </div>
        <div class="grid h-6 grid-cols-4 gap-1" dir="ltr">
          <IconButton :label="menu.bold" toggle data-format="bold" class="h-6 w-full rounded-md bg-hover aria-pressed:bg-accent/15" :active="ctx.activeFormatting.value.includes('bold')" @click="ctx.actions.toggleBold"><icon-lucide-bold class="size-3.5"/></IconButton>
          <IconButton :label="menu.italic" toggle data-format="italic" class="h-6 w-full rounded-md bg-hover aria-pressed:bg-accent/15" :active="ctx.activeFormatting.value.includes('italic')" @click="ctx.actions.toggleItalic"><icon-lucide-italic class="size-3.5"/></IconButton>
          <IconButton :label="menu.underline" toggle data-format="underline" class="h-6 w-full rounded-md bg-hover aria-pressed:bg-accent/15" :active="ctx.activeFormatting.value.includes('underline')" @click="ctx.actions.toggleDecoration('UNDERLINE')"><icon-lucide-underline class="size-3.5"/></IconButton>
          <IconButton :label="menu.strikethrough" toggle data-format="strike" class="h-6 w-full rounded-md bg-hover aria-pressed:bg-accent/15" :active="ctx.activeFormatting.value.includes('strikethrough')" @click="ctx.actions.toggleDecoration('STRIKETHROUGH')"><icon-lucide-strikethrough class="size-3.5"/></IconButton>
        </div>
        <div class="grid min-w-0 grid-cols-2 gap-2" dir="ltr">
          <SegmentedControl :model-value="pick(ctx.merged('textAlignHorizontal'))" :options="align" :ui="buttons" :label="p.textAlignment" tooltips @change="ctx.actions.align($event)">
            <template #option="{option}">
              <icon-lucide-align-left v-if="option.value==='LEFT'" class="size-3.5"/>
              <icon-lucide-align-center v-else-if="option.value==='CENTER'" class="size-3.5"/>
              <icon-lucide-align-right v-else class="size-3.5"/>
            </template>
          </SegmentedControl>
          <SegmentedControl :model-value="ctx.listType.value??''" :options="lists" :ui="buttons" :label="p.listBulleted" tooltips @change="ctx.actions.setListType($event as TextListType)">
            <template #option="{option}">
              <icon-lucide-ban v-if="option.value==='NONE'" class="size-3.5"/>
              <icon-lucide-list v-else-if="option.value==='UNORDERED'" class="size-3.5"/>
              <icon-lucide-list-ordered v-else class="size-3.5"/>
            </template>
          </SegmentedControl>
        </div>
      </div>
    </TypographyControlsRoot>
  </div>
  <SlideLink :node="node"/>
</template>

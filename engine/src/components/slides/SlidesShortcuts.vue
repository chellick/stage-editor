<script setup lang="ts">
import type { HotkeyChord } from '@tanstack/hotkeys'
import {computed,ref,watch} from 'vue'
import {formatShortcut} from '@open-pencil/vue/editor/commands'
import type {MenuEntry} from '@open-pencil/vue/editor/menu-model'
import {useMessages} from '@open-pencil/vue/i18n'
import {leaves,useSlideCommands} from '@/app/editor/slides/commands/model'
import {stageHost} from '@/app/stage/host'
import {stageAction} from '@/app/stage/session'
import {useToolLabels} from '@/components/toolbar/labels'
import {AppDialog} from '@/components/ui/dialog'

const open=defineModel<boolean>('open',{default:false})
const menu=useMessages('menu')
const stage=useMessages('stage')
const guide=useMessages('guide')
const slides=useMessages('slides')
const commands=useMessages('commands')
const extra=useSlideCommands()
const t=useMessages('slideCommands')
const tools=useToolLabels()
const query=ref('')
const active=ref('')
type Row=[string,HotkeyChord]
function bindings(items:MenuEntry[]=[]):Row[]{
  return leaves(items).flatMap<Row>(item=>item.paletteShortcut?[[item.label,item.paletteShortcut]]:[])
}
const groups=computed<{name:string;items:Row[]}[]>(()=>{
  const m=menu.value,l=t.value,app=stage.value,d=slides.value,c=commands.value,ext=extra?.value
  return [
    {name:l.basics,items:[
      [app.actions,'Mod+K'],[d.blankSlide,'Shift+S'],[d.designMode,'Shift+D'],[app.presenterNotes,'Enter'],
      [d.present,'Mod+Alt+Enter'],[d.presentWithNotes,'Mod+Alt+Shift+Enter'],[d.presentFromStart,'Mod+Shift+Enter'],[app.picture,'Mod+Shift+K'],
      [l.replay,'Mod+Alt+P'],[d.newPresentation,'Mod+N'],[m.open,'Mod+O'],
      [m.save,'Mod+S'],[m.saveAs,'Mod+Shift+S'],[m.saveToVersionHistory,'Mod+Alt+S'],[m.closeTab,'Mod+W']
    ]},
    {name:l.tools,items:[
      [tools.value.SELECT,'V'],[tools.value.HAND,'H'],[tools.value.TEXT,'T'],[tools.value.RECTANGLE,'R'],
      [tools.value.ELLIPSE,'O'],[tools.value.LINE,'L'],[tools.value.PEN,'P'],[tools.value.FRAME,'F']
    ]},
    {name:m.view,items:[
      [l.minimize,'Mod+Shift+\\'],[m.toggleUI,'Mod+\\'],[l.outlines,'Mod+Y'],
      [c.zoomToFit,'Shift+1'],[c.zoomToSelection,'Shift+2'],[c.zoomTo100,'Mod+0'],
      [m.zoomIn,'Mod+='],[m.zoomOut,'Mod+-'],[m.rulers,'Shift+R'],[c.layoutGuides,'Shift+G'],
      [m.comments,'Shift+C'],[m.pixelGrid,"Shift+'"],[m.snapToPixelGrid,"Mod+Shift+'"]
    ]},
    {name:m.edit,items:[
      [c.undo,'Mod+Z'],[c.redo,'Mod+Shift+Z'],[m.cut,'Mod+X'],[m.copy,'Mod+C'],[m.paste,'Mod+V'],
      [m.copyProperties,'Mod+Alt+C'],[m.pasteProperties,'Mod+Alt+V'],[c.duplicate,'Mod+D'],
      [m.renameSelection,'Mod+R'],[m.find,'Mod+F'],[m.findNext,'Mod+Shift+F'],[m.findPrevious,'Mod+Shift+D'],
      [c.selectAll,'Mod+A'],[c.selectInverse,'Mod+Shift+A'],...bindings(ext?.edit)
    ]},
    {name:m.object,items:[
      [c.groupSelection,'Mod+G'],[c.ungroup,'Mod+Shift+G'],[c.frameSelection,'Mod+Alt+G'],
      [c.createComponent,'Mod+Alt+K'],[c.detachInstance,'Mod+Alt+B'],[c.addAutoLayout,'Shift+A'],
      [c.useAsMask,'Mod+Alt+M'],[c.bringForward,'Mod+]'],[c.sendBackward,'Mod+['],
      [c.bringToFront,']'],[c.sendToBack,'['],[c.showHide,'Mod+Shift+H'],[c.lockUnlock,'Mod+Shift+L'],
      [c.flipHorizontal,'Shift+H'],[c.flipVertical,'Shift+V'],[c.flattenSelection,'Alt+Shift+F'],
      ...bindings(ext?.object)
    ]},
    {name:m.text,items:bindings(ext?.text)},
    {name:l.vector,items:bindings(ext?.vector)}
  ]
})
const rows=computed(()=>{
  const q=query.value.toLocaleLowerCase().trim()
  return groups.value.flatMap(g=>!q&&active.value!==g.name?[]:g.items.flatMap(([label,key])=>{
    const text=formatShortcut(key)
    if(q&&![label,key,text,g.name].some(v=>v?.toLocaleLowerCase().includes(q)))return []
    return [{label,key,text,name:g.name}]
  }))
})
watch(open,visible=>{
  if(visible){query.value='';active.value=t.value.basics}
})
</script>
<template>
  <AppDialog v-model:open="open" :heading="menu.keyboardShortcuts" size="lg" :ui="{body:'flex h-[min(60vh,33rem)] min-h-0 flex-col overflow-hidden p-0 text-surface'}">
    <template #header-actions>
      <button v-if="stageHost" type="button" data-test-id="shortcuts-guide" class="flex h-6 items-center gap-1 rounded px-2 text-2xs hover:bg-hover" @click="open=false;stageAction('guide')"><icon-lucide-book-open class="size-3.5"/>{{guide.heading}}</button>
    </template>
    <div class="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4">
      <icon-lucide-search class="size-4 text-muted"/>
      <input v-model="query" data-test-id="shortcuts-search" class="h-full min-w-0 flex-1 text-xs outline-none" :placeholder="t.shortcutFilter" :aria-label="t.shortcutFilter"/>
    </div>
    <div class="flex min-h-0 flex-1">
      <div class="w-40 shrink-0 overflow-y-auto border-e border-border p-2 text-xs">
        <button v-for="group in groups" :key="group.name" class="flex h-8 w-full items-center justify-between truncate rounded-md px-2 text-start hover:bg-hover aria-pressed:bg-hover aria-pressed:font-medium"
          type="button" :aria-pressed="!query&&active===group.name" @click="query='';active=group.name">
          {{group.name}}<span class="text-2xs tabular-nums text-muted">{{group.items.length}}</span>
        </button>
      </div>
      <div :key="query||active" class="min-w-0 flex-1 overflow-y-auto px-5 pb-2" data-test-id="shortcuts-results">
        <div v-for="row in rows" :key="row.name+row.key" class="flex h-9 items-center justify-between gap-2 border-b border-border text-xs last:border-b-0">
          <span class="truncate">{{row.label}}</span>
          <kbd class="shrink-0 rounded border border-border px-1.5 py-0.5 text-2xs">{{row.text}}</kbd>
        </div>
        <p v-if="!rows.length" class="pt-8 text-center text-xs text-muted">{{t.shortcutEmpty}}</p>
      </div>
    </div>
  </AppDialog>
</template>

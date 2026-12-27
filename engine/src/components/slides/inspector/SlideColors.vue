<script setup lang="ts">
import {ref} from 'vue'
import type {SceneNode} from '@open-pencil/scene-graph'
import {useMessages} from '@open-pencil/vue/i18n'
import {useSceneComputed} from '@open-pencil/vue/internal/scene-computed'
import {useEditorStore} from '@/app/editor/active-store'
import {replaceSwatch,selectSwatch,slideColors,type SwatchGroup} from '@/app/editor/slides/themes/selection'
import IconButton from '@/components/ui/button/IconButton.vue'
import SlideSwatch from './SlideSwatch.vue'
const {node}=defineProps<{node:SceneNode}>()
const store=useEditorStore()
const panels=useMessages('panels')
const t=useMessages('slideCommands')
const colors=useSceneComputed(()=>slideColors(store.graph,node.id))
const open=ref(false)
function apply(row:SwatchGroup,hex:string,opacity:number,key?:string){
  replaceSwatch(store,node.id,row.id,hex,opacity,key,panels.value.selectionColors)
}
</script>
<template>
  <section v-if="colors.length" class="border-b border-border text-2xs" data-test-id="selection-colors">
    <button type="button" class="flex h-10 w-full items-center gap-1 ps-4 pe-2 text-start font-semibold hover:bg-hover"
      :aria-expanded="open" data-test-id="selection-toggle" @click="open=!open">
      <span class="min-w-0 grow truncate" :title="panels.selectionColors">{{panels.selectionColors}}</span>
      <template v-if="!open">
        <span v-for="group in colors.slice(0,3)" :key="group.id" :title="group.name" class="size-6 shrink-0 rounded-[0.3rem] border border-black/10"
          :style="{background:group.hex,opacity:group.opacity}"/>
        <span v-if="colors.length>3" class="grid h-6 min-w-6 place-items-center rounded bg-hover px-1 font-normal tabular-nums">+{{colors.length-3}}</span>
      </template>
      <icon-lucide-chevron-up v-if="open" class="size-3.5"/>
      <icon-lucide-chevron-down v-else-if="colors.length<=3" class="size-3.5 shrink-0"/>
    </button>
    <div v-if="open" class="flex flex-col gap-2 ps-4 pe-2 pb-3">
      <div v-for="c in colors" :key="c.id" class="flex h-6 items-center gap-1" :data-paint-row="c.hex" :data-bound-color="!!c.variable">
        <div class="min-w-0 grow">
          <SlideSwatch :node="node" :color="c.hex" :opacity="c.opacity" :caption="c.name" compact @choose="(color,alpha,key)=>apply(c,color,alpha,key)"/>
        </div>
        <span class="min-w-4 text-center text-muted tabular-nums" :title="t.colorUses">{{c.uses.length}}</span>
        <IconButton v-if="c.variable" :label="t.detachColor" class="size-6" data-test-id="selection-detach" @click="apply(c,c.hex,c.opacity)"><icon-lucide-unlink class="size-3.5"/></IconButton>
        <IconButton :label="t.matchColor" class="size-6" data-test-id="selection-match" :disabled="c.uses.every(u=>u.id===node.id&&node.type==='SLIDE')" @click="selectSwatch(store,node.id,c.id)">
          <icon-lucide-scan class="size-3.5"/>
        </IconButton>
      </div>
    </div>
  </section>
</template>

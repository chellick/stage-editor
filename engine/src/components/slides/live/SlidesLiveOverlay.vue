<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'

import type { SlidePlacement } from '@open-pencil/core/present'
import type { SceneNode } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'
import { readPrototype, type SlidePrototype } from '@open-pencil/scene-graph/slides'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { isInteraction } from '@/app/editor/slides/live'
import type { LivePage } from '@/app/editor/slides/live/presentation'
import type { MediaSurface } from '@/app/editor/slides/media/playback'
import { prototypeClip } from '@/app/editor/slides/prototype/geometry'

import PrototypePlayer from '../prototype/PrototypePlayer.vue'
import SlidesLivePlayer from './SlidesLivePlayer.vue'

type Panel = { id: string; style: CSSProperties; data: SlidePrototype }

const { placement, faded, surface, pages } = defineProps<{
  pages: LivePage[]
  placement: SlidePlacement
  faded?: ReadonlySet<string>
  surface: MediaSurface
}>()
const store = useEditorStore()
const slide = useSceneComputed(() => {
  const show = store.state.presentation
  if (!show) return null
  return store.graph.getNode(show.slideIds[show.index])
})
const panels = useSceneComputed(() => {
  const parent = slide.value
  const scene: Panel[] = []
  if (!parent) return scene
  const graph = store.graph
  const origin = graph.getAbsolutePosition(parent.id)
  const relative = Matrix.translated(-origin.x, -origin.y)
  function collect(root: SceneNode) {
    for (const node of graph.getChildren(root.id)) {
      if (!node.visible || node.opacity <= 0 || faded?.has(node.id)) continue
      if (isInteraction(node)) continue
      const snapshot = readPrototype(node)
      if (!snapshot) {
        if (node.childIds.length) collect(node)
        continue
      }
      const clip = prototypeClip(graph, node, faded)
      if (!clip.length) continue
      const [a, c, x, b, d, y] = Matrix.multiply(relative, getWorldMatrix(node, graph))
      const style: CSSProperties = {
        width: node.width + 'px',
        height: node.height + 'px',
        opacity: node.opacity,
        clipPath: clip,
        borderRadius: node.cornerRadius + 'px',
        transform: 'matrix(' + [a, b, c, d, x, y].join(',') + ')'
      }
      scene.push({ id: node.id, data: snapshot, style })
    }
  }
  collect(parent)
  return scene
})
const layout = computed(() => ({
  width: slide.value?.width + 'px',
  height: slide.value?.height + 'px',
  transform: 'translate(' + placement.x + 'px,' + placement.y + 'px) scale(' + placement.scale + ')'
}))
</script>
<template>
  <div
    v-if="panels.length"
    v-show="!store.state.presentation?.moving"
    dir="ltr"
    class="pointer-events-none absolute inset-s-0 top-0 origin-top-left overflow-hidden"
    :style="layout"
  >
    <PrototypePlayer
      v-for="panel in panels"
      :key="panel.id"
      :id="panel.id"
      :data="panel.data"
      :style="panel.style"
      :surface="surface"
    />
  </div>
  <div
    v-for="page in pages"
    :key="page.id"
    dir="ltr"
    class="pointer-events-none absolute start-0 top-0 origin-top-left overflow-hidden"
    :style="page.style"
    :inert="store.state.presentation?.moving"
  >
    <div class="absolute inset-0" :style="page.content">
      <SlidesLivePlayer
        v-for="panel in page.panels"
        :key="panel.id"
        :id="panel.id"
        :data="panel.data"
        :style="panel.style"
      />
    </div>
  </div>
</template>

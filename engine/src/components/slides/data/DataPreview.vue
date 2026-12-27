<script setup lang="ts">
import { useObjectUrl } from '@vueuse/core'
import { onMounted, onBeforeUnmount, shallowRef, watch } from 'vue'

import { createOffscreenRenderer, type SkiaRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { renderNodesToImage } from '@open-pencil/core/io/formats/raster'
import { SceneGraph } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'

import { renderData, type DataBlock } from '@/app/editor/slides/data/model'
import { stageError } from '@/app/stage/session'

const { block, width, height, paper, thumbnail } = defineProps<{
  block?: DataBlock
  width: number
  height: number
  paper: string
  thumbnail?: boolean
}>()
const blob = shallowRef<Blob>()
const url = useObjectUrl(blob)
let renderer: SkiaRenderer | null = null
let closed = false
let timeout: ReturnType<typeof setTimeout> | undefined
function draw() {
  if (!renderer || !block || closed) return
  renderer.invalidateAllPictures()
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const node = graph.createNode('FRAME', page.id, {
    width,
    height,
    fills: [colorToFill(paper)],
    clipsContent: true
  })
  renderData(graph, node, block)
  const image = renderNodesToImage(renderer.ck, renderer, graph, page.id, [node.id], {
    scale: Math.min(1000 / width, 700 / height) * (thumbnail ? 0.48 : 1),
    format: 'PNG',
    useAbsoluteBounds: true
  })
  if (image) blob.value = new Blob([image], { type: 'image/png' })
}
function refresh() {
  clearTimeout(timeout)
  timeout = setTimeout(() => {
    try {
      draw()
    } catch (error) {
      stageError(error)
    }
  }, 120)
}
onMounted(async () => {
  try {
    const next = await createOffscreenRenderer(await getCanvasKit())
    if (closed) {
      next?.destroy()
      return
    }
    renderer = next
    draw()
  } catch (error) {
    stageError(error)
  }
})
watch(() => [block, width, height, paper], refresh)
onBeforeUnmount(() => {
  closed = true
  clearTimeout(timeout)
  renderer?.destroy()
})
</script>
<template>
  <template v-if="thumbnail">
    <img v-if="url" :src="url" alt="" class="size-full object-contain" draggable="false" />
  </template>
  <div
    v-else
    class="flex h-[clamp(10rem,28vh,20rem)] w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-hover p-2"
    data-test-id="data-preview"
  >
    <img
      v-if="url"
      :src="url"
      :class="block ? '' : 'opacity-50'"
      class="max-h-full max-w-full rounded-sm shadow-xs"
      draggable="false"
      alt=""
    />
  </div>
</template>

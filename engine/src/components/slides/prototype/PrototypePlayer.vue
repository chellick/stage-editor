<script setup lang="ts">
import { onMounted, onUnmounted, useTemplateRef, watch } from 'vue'

import type { SkiaRenderer } from '@open-pencil/core/canvas'
import { mediaFrameKey } from '@open-pencil/scene-graph/images'
import type { SlidePrototype } from '@open-pencil/scene-graph/slides'

import { useEditorStore } from '@/app/editor/active-store'
import type { MediaSurface } from '@/app/editor/slides/media/playback'
import mountPrototype, { type PrototypePlayer } from '@/app/editor/slides/prototype/runtime.js'
import '@/app/editor/slides/prototype/runtime.css'

const { id, data, surface } = defineProps<{
  id: string
  data: SlidePrototype
  surface: MediaSurface
}>()
const store = useEditorStore()
const holder = useTemplateRef('holder')
const urls = new Map<string, string>()
const key = mediaFrameKey(id, data.frames[data.start].poster)
let player: PrototypePlayer | undefined
let renderer: SkiaRenderer | null = null
function url(hash: string) {
  const cached = urls.get(hash)
  if (cached) return cached
  const source = store.graph.images.get(hash)
  if (!source) throw new Error('Missing local prototype screen')
  const src = URL.createObjectURL(new Blob([new Uint8Array(source)], { type: 'image/png' }))
  urls.set(hash, src)
  return src
}
function clear() {
  if (renderer && !renderer.destroyed && renderer.images.live.has(key)) {
    renderer.setLiveImage(key, null, [id])
    surface.render()
  }
  renderer = null
}
/** The canvas is the layer's actual live fill. Foreground labels, clipping
 * frames, effects, corners and masks keep working during interaction. */
function publish(canvas: HTMLCanvasElement) {
  const next = surface.getRenderer()
  if (!next || next.destroyed) return false
  if (next !== renderer) clear()
  renderer = next
  try {
    if (!next.setLiveImage(key, canvas, [id])) return false
    surface.render()
    return true
  } catch {
    clear()
    return false
  }
}
function sync() {
  player?.show(!store.state.presentation?.paused && !store.state.presentation?.moving)
}
onMounted(() => {
  if (!holder.value) return
  player = mountPrototype(holder.value, data, url, publish)
  sync()
})
watch(() => [store.state.presentation?.paused, store.state.presentation?.moving], sync)
onUnmounted(() => {
  player?.remove()
  clear()
  for (const src of urls.values()) URL.revokeObjectURL(src)
})
</script>
<template>
  <div
    ref="holder"
    class="absolute inset-s-0 top-0 origin-top-left"
    data-slot="live-control"
    :data-prototype="id"
  />
</template>

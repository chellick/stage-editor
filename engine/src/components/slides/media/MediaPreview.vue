<script setup lang="ts">
import { computed, onActivated, onDeactivated, ref } from 'vue'

import { worldToScreen } from '@open-pencil/core/geometry'
import type { SlidePlacement } from '@open-pencil/core/present'
import Matrix from '@open-pencil/scene-graph/matrix'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { mediaTracks, type MediaSurface } from '@/app/editor/slides/media/playback'

import MediaGif from './MediaGif.vue'
import MediaPlayer from './MediaPlayer.vue'
import MediaProgress from './MediaProgress.vue'

const { surface, placement, faded } = defineProps<{
  surface?: MediaSurface
  placement?: SlidePlacement
  faded?: ReadonlySet<string>
}>()
const store = useEditorStore()
const active = ref(true)
onActivated(() => {
  active.value = true
})
onDeactivated(() => {
  active.value = false
})
const editorSurface: MediaSurface = {
  getRenderer: () =>
    store.canvasRenderers.find(
      (renderer) => !renderer.destroyed && renderer.tracksSceneSettlement
    ) ?? null,
  render: () => store.requestRepaint()
}
const presenting = computed(() => Boolean(surface))

const scene = useSceneComputed(() => {
  const { presentation, focusedSlideId, selectedIds } = store.state
  if (!active.value || Boolean(presentation) !== presenting.value) return null
  let id = presentation?.slideIds[presentation.index] ?? focusedSlideId
  if (!id && selectedIds.size === 1) {
    const [selected] = selectedIds
    id = store.graph.closest(selected, (node) => node.type === 'SLIDE')?.id ?? null
  }
  const slide = id ? store.graph.getNode(id) : undefined
  if (!slide) return null
  const selection = selectedIds.size ? selectedIds : new Set([slide.id])
  const tracks = mediaTracks(store.graph, slide, presentation ? null : selection, faded)
  if (!tracks.clips.length && !tracks.gifs.length) return null
  const origin = store.graph.getAbsolutePosition(slide.id)
  return { ...tracks, origin, width: slide.width, height: slide.height }
})

/** The canvas itself paints the video, including its mask, z-order, rotation and animation.
 * Position only the floating playback controls in the layer's local coordinate system. */
const layout = computed(() => {
  const value = scene.value
  if (!value) return null
  const { origin } = value
  const { x, y, scale } = placement ?? {
    ...worldToScreen(store.state, origin),
    scale: store.state.zoom
  }
  if (!(scale > 0)) return null
  const style = {
    left: x + 'px',
    top: y + 'px',
    width: value.width * scale + 'px',
    height: value.height * scale + 'px'
  }
  const offset = Matrix.translated(-origin.x, -origin.y)
  const clips = value.clips.map((track) => {
    const [a, c, tx, b, d, ty] = Matrix.multiply(offset, track.transform)
    const width = track.width * scale
    const height = track.height * scale
    return {
      track,
      width,
      height,
      style: {
        width: width + 'px',
        height: height + 'px',
        transform: `matrix(${a},${b},${c},${d},${tx * scale},${ty * scale})`,
        borderRadius: track.radius * scale + 'px'
      }
    }
  })
  return { style, clips, gifs: value.gifs }
})
</script>

<template>
  <MediaProgress v-if="active && !presenting && !store.state.presentation" />
  <div
    v-if="layout"
    :style="layout.style"
    dir="ltr"
    class="pointer-events-none absolute overflow-hidden"
    data-slot="slide-media"
  >
    <MediaGif
      v-for="gif in layout.gifs"
      :key="gif.id + gif.poster"
      :track="gif"
      :surface="surface ?? editorSurface"
    />
    <MediaPlayer
      v-for="item in layout.clips"
      :key="item.track.id + item.track.settings.hash"
      :style="item.style"
      :width="item.width"
      :height="item.height"
      :track="item.track"
      :surface="surface ?? editorSurface"
      :presenting="presenting"
      :moving="store.state.presentation?.moving"
    />
  </div>
</template>

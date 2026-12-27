<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, onBeforeUnmount, onDeactivated, ref, useTemplateRef, watch } from 'vue'

import { createOffscreenRenderer, type SkiaRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { createTransitionPreview, drawPresentation } from '@open-pencil/core/present'
import { nextSlide } from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import animateTheme from '@/theme/slides/animate'

const { slideId, smart, revision } = defineProps<{
  slideId: string
  smart: boolean
  revision: number
}>()
const store = useEditorStore()
const labels = useMessages('media')
const ui = tv(animateTheme)()
const canvas = useTemplateRef<HTMLCanvasElement>('preview')
const transition = useSceneComputed(() => createTransitionPreview(store.graph, slideId))
const noTarget = useSceneComputed(() => {
  const slide = store.graph.getNode(slideId)
  return slide && !nextSlide(store.graph, slide)
})
const size = computed(() => {
  const { width, height } = transition.value ?? { width: 16, height: 9 }
  const scale = Math.min(448 / Math.max(1, width), 288 / Math.max(1, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
})
const duration = computed(() => Math.max(1, Math.round((transition.value?.seconds ?? 0) * 1000)))
const time = ref(0)
const playing = ref(false)
const ready = ref(false)
const failed = ref(false)
let renderer: SkiaRenderer | null = null
let disposed = false
let frame = 0

function pause() {
  cancelAnimationFrame(frame)
  playing.value = false
}

function draw() {
  const current = transition.value
  if (!renderer || !current || !ready.value) return
  const seconds = time.value >= duration.value ? current.seconds : time.value / 1000
  drawPresentation(renderer, store.graph, current.sceneAt(seconds))
}

function toggle() {
  if (playing.value) {
    pause()
    return
  }
  store.stopBuildPreview()
  if (time.value >= duration.value) time.value = 0
  playing.value = true
  const start = performance.now() - time.value
  const tick = (now: number) => {
    time.value = Math.min(duration.value, Math.max(0, Math.round(now - start)))
    draw()
    if (time.value < duration.value) frame = requestAnimationFrame(tick)
    else pause()
  }
  frame = requestAnimationFrame(tick)
}

function scrub(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return
  pause()
  time.value = event.target.valueAsNumber
  draw()
}

function attach() {
  const output = canvas.value
  if (!renderer || !output || !transition.value) return
  const surface = renderer.ck.MakeSWCanvasSurface(output)
  if (!surface) {
    failed.value = true
    return
  }
  renderer.replaceSurface(surface)
  renderer.viewportWidth = output.width
  renderer.viewportHeight = output.height
  renderer.dpr = 1
  ready.value = true
  draw()
}

// A preview is independent of the editor and the audience screen. Its small software
// surface needs no extra WebGL context, and reuses the document's loaded fonts.
async function prepare() {
  const ck = await getCanvasKit()
  if (disposed) return
  const current = await createOffscreenRenderer(ck)
  if (disposed) {
    current?.destroy()
    return
  }
  renderer = current
  if (renderer) attach()
  else failed.value = true
}

watch(
  [canvas, size],
  () => {
    ready.value = false
    attach()
  },
  { flush: 'post' }
)
watch(
  transition,
  () => {
    pause()
    time.value = 0
    renderer?.invalidateAllPictures()
  },
  { flush: 'pre' }
)
let previewed = 0
watch(
  [ready, () => revision],
  () => {
    if (!ready.value || !revision || previewed === revision) return
    previewed = revision
    if (
      !document.hidden &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !store.state.presentation
    )
      toggle()
  },
  { flush: 'post' }
)
watch(
  () => store.state.buildPreview ?? store.state.presentation,
  (other) => {
    if (other) pause()
  }
)
useEventListener(document, 'visibilitychange', () => {
  if (document.hidden) pause()
})
onDeactivated(pause)
onBeforeUnmount(() => {
  disposed = true
  pause()
  renderer?.destroy()
  renderer = null
})
void prepare().catch(() => {
  failed.value = true
})
</script>
<template>
  <p v-if="noTarget" :class="ui.hint()">{{ labels.addNextSlide }}</p>
  <div
    v-else-if="transition && !failed"
    role="group"
    :aria-label="labels.previewTransition"
    data-slot="transition-preview"
    :class="ui.preview()"
  >
    <button
      type="button"
      :disabled="!ready"
      :aria-label="labels.previewTransition"
      :class="ui.picture()"
      @click="toggle"
    >
      <canvas ref="preview" :width="size.width" :height="size.height" :class="ui.canvas()" />
    </button>
    <div :class="ui.timeline()" dir="ltr">
      <IconButton :label="playing ? labels.pause : labels.play" :disabled="!ready" @click="toggle">
        <icon-lucide-pause v-if="playing" class="size-3.5 fill-current" />
        <icon-lucide-rotate-ccw v-else-if="time >= duration" class="size-3.5" />
        <icon-lucide-play v-else class="size-3.5 fill-current" />
      </IconButton>
      <input
        type="range"
        min="0"
        step="1"
        :max="duration"
        :value="time"
        :disabled="!ready"
        :aria-label="labels.seek"
        :class="ui.slider()"
        @input="scrub"
      />
      <span class="shrink-0 text-3xs tabular-nums text-muted">{{ time }} ms</span>
    </div>
    <template v-if="smart">
      <p v-if="transition.matched === null" :class="ui.hint()">{{ labels.differentSize }}</p>
      <p v-else-if="!transition.matched" :class="ui.hint()">{{ labels.matchHint }}</p>
      <Tip v-else :label="labels.matchHint"
        ><p :class="ui.matched()" data-slot="matched-layers">
          <icon-lucide-layers-2 class="size-3.5" />
          {{ labels.matchedLayers({ count: String(transition.matched) }) }}
        </p></Tip
      >
    </template>
  </div>
</template>

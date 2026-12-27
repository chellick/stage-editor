<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { videoAssetKey } from '@open-pencil/scene-graph/images'
import type { SlideMedia } from '@open-pencil/scene-graph/slides'
import { sleep } from '@open-pencil/std/timing'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { playbackRange, trimChange, type MediaControls } from '@/app/editor/slides/media/playback'
import { storyboard } from '@/app/editor/slides/media/storyboard'
import theme from '@/theme/slides/media'

type Edge = 'start' | 'end'
const { preview, media, editable } = defineProps<{
  preview: MediaControls
  media: SlideMedia
  editable: boolean
}>()
const emit = defineEmits<{ commit: [field: Edge, value: number] }>()
const store = useEditorStore()
const labels = useMessages('media')
const ui = tv(theme)()
const holder = useTemplateRef('holder')
const canvas = useTemplateRef('strip')
const decoded = ref(false)
const source = useSceneComputed(() => store.graph.images.get(videoAssetKey(media.hash)))
const range = computed(() => playbackRange(media, preview.duration))
const drag = ref<{
  field: Edge
  pointer: number
  initial: number
  x: number
  width: number
  playhead: number
  value: number
} | null>(null)
const position = (time: number) => (100 * time) / Math.max(0.001, range.value.duration) + '%'
const time = (edge: Edge) => (drag.value?.field === edge ? drag.value.value : range.value[edge])
const clip = computed(() => ({
  left: position(time('start')),
  width: position(time('end') - time('start'))
}))

// Avoid decoding while the user is moving quickly through the selection.
watch(
  [source, canvas],
  ([bytes, target], _, cleanup) => {
    decoded.value = false
    if (!bytes || !target) return
    const controller = new AbortController()
    cleanup(() => controller.abort())
    const { signal } = controller
    void loadStrip(bytes, target, signal)
  },
  { immediate: true, flush: 'post' }
)

async function loadStrip(bytes: Uint8Array, target: HTMLCanvasElement, signal: AbortSignal) {
  try {
    await sleep(220, signal)
    const image = await storyboard(bytes, media, signal)
    if (!image || signal.aborted) return
    target.width = image.width
    target.height = image.height
    target.getContext('2d')?.drawImage(image, 0, 0)
    decoded.value = true
  } catch {
    if (!signal.aborted) decoded.value = false
  }
}

function start(event: PointerEvent, field: Edge) {
  const element = event.currentTarget
  const width = holder.value?.clientWidth
  if (!editable || event.button !== 0 || drag.value || !width || !(element instanceof HTMLElement))
    return
  const initial = time(field)
  element.focus({ preventScroll: true })
  element.setPointerCapture(event.pointerId)
  drag.value = {
    field,
    pointer: event.pointerId,
    initial,
    x: event.clientX,
    width,
    playhead: preview.time,
    value: initial
  }
  preview.inspect(initial)
}
function move(event: PointerEvent) {
  const state = drag.value
  if (!state || event.pointerId !== state.pointer) return
  const target = state.initial + ((event.clientX - state.x) / state.width) * range.value.duration
  const patch = trimChange(media, preview.duration, state.field, Math.round(target * 100) / 100)
  const next = playbackRange({ ...media, ...patch }, preview.duration)[state.field]
  if (next === state.value) return
  state.value = next
  preview.inspect(next)
}
function finish(event: PointerEvent) {
  move(event)
  const state = drag.value
  if (!state || event.pointerId !== state.pointer) return
  drag.value = null
  if (state.value !== state.initial) emit('commit', state.field, state.value)
}
function cancel() {
  const state = drag.value
  drag.value = null
  if (state) preview.seek(state.playhead)
}
function key(event: KeyboardEvent, field: Edge) {
  if (!editable) return
  if (event.key === 'Escape') {
    if (drag.value) cancel()
    else return
  } else {
    const delta = event.shiftKey ? 1 : 0.1
    const values: Record<string, number> = {
      ArrowLeft: time(field) - delta,
      ArrowRight: time(field) + delta,
      ArrowDown: time(field) - delta,
      ArrowUp: time(field) + delta,
      Home: 0,
      End: range.value.duration
    }
    const next = values[event.key]
    if (!Number.isFinite(next)) return
    const patch = trimChange(media, preview.duration, field, Math.round(next * 100) / 100)
    const value = playbackRange({ ...media, ...patch }, preview.duration)[field]
    preview.inspect(value)
    emit('commit', field, value)
  }
  event.stopPropagation()
  event.preventDefault()
}
function seek(event: MouseEvent) {
  const rect = holder.value?.getBoundingClientRect()
  if (!rect?.width) return
  preview.seek(((event.clientX - rect.left) / rect.width) * range.value.duration)
}
</script>

<template>
  <div :class="ui.trim()" dir="ltr">
    <div data-picker-content ref="holder" :class="ui.ruler()">
      <button type="button" :aria-label="labels.seek" :class="ui.strip()" @click="seek">
        <canvas
          ref="strip"
          :class="ui.film()"
          :data-ready="decoded"
          data-test-id="media-storyboard"
        />
        <span v-if="!decoded" :class="ui.ticks()" aria-hidden="true">
          <span v-for="i in 41" :key="i" :class="ui.tick()" />
        </span>
      </button>
      <span :class="ui.mask()" :style="{ left: 0, width: clip.left }" />
      <span :class="ui.mask()" :style="{ left: position(time('end')), right: 0 }" />
      <span :class="ui.window()" :style="clip" />
      <span :class="ui.head()" :style="{ left: position(preview.time) }" />
      <span
        v-for="edge in ['start', 'end'] as const"
        :key="edge"
        role="slider"
        :tabindex="editable ? 0 : -1"
        :aria-disabled="!editable"
        :aria-label="edge === 'start' ? labels.trimStart : labels.trimEnd"
        :aria-valuemin="edge === 'start' ? 0 : time('start')"
        :aria-valuemax="edge === 'start' ? time('end') : range.duration"
        :aria-valuenow="time(edge)"
        :aria-valuetext="time(edge).toFixed(2) + ' s'"
        :class="ui.handle()"
        :data-edge="edge"
        :style="{ left: position(time(edge)) }"
        @pointerdown.stop.prevent="start($event, edge)"
        @pointermove="move"
        @pointerup="finish"
        @pointercancel="cancel"
        @lostpointercapture="cancel"
        @keydown="key($event, edge)"
      >
        <span :class="ui.grip()" />
      </span>
    </div>
  </div>
</template>

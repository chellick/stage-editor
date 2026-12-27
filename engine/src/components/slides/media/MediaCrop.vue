<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'

import Matrix from '@open-pencil/scene-graph/matrix'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { changePlayback } from '@/app/editor/slides/media/actions'
import { cover, moveCrop, zoomCrop, zoomFor, type Crop } from '@/app/editor/slides/media/crop'
import type { ClipTrack } from '@/app/editor/slides/media/playback'
import IconButton from '@/components/ui/button/IconButton.vue'
import theme from '@/theme/slides/media'

const { track, source, width, height } = defineProps<{
  track: ClipTrack
  source: HTMLVideoElement
  width: number
  height: number
}>()
const emit = defineEmits<{ preview: [crop: Crop]; close: [] }>()
const styles = tv(theme)()
const store = useEditorStore()
const labels = useMessages('media')
const common = useMessages('common')
const editor = useMessages('editor')
const area = useTemplateRef('area')
const base = computed(() => cover(track, { width: source.videoWidth, height: source.videoHeight }))
const crop = shallowRef<Crop>(
  track.crop ? zoomCrop(base.value, track.crop, zoomFor(base.value, track.crop)) : base.value
)
const zoom = computed(() => zoomFor(base.value, crop.value))
const drag = ref<{ pointer: number; x: number; y: number; initial: Crop } | null>(null)
watch(crop, (proposal) => emit('preview', proposal), { immediate: true })
onMounted(() => area.value?.focus({ preventScroll: true }))

function local(x: number, y: number) {
  const inv = Matrix.invert(track.transform)
  if (!inv) return { x: 0, y: 0 }
  return { x: (inv[0] * x + inv[1] * y) / width, y: (inv[3] * x + inv[4] * y) / height }
}
function start(event: PointerEvent) {
  if (event.button !== 0 || drag.value || !area.value) return
  area.value.focus({ preventScroll: true })
  area.value.setPointerCapture(event.pointerId)
  drag.value = { pointer: event.pointerId, x: event.clientX, y: event.clientY, initial: crop.value }
}
function move(event: PointerEvent) {
  const state = drag.value
  if (!state || event.pointerId !== state.pointer) return
  const p = local(event.clientX - state.x, event.clientY - state.y)
  crop.value = moveCrop(state.initial, p.x, p.y)
}
function end(event: PointerEvent) {
  if (event.pointerId !== drag.value?.pointer) return
  move(event)
  drag.value = null
}
function wheel(event: WheelEvent) {
  const rect = area.value?.getBoundingClientRect()
  if (!rect) return
  const p = local(event.clientX - rect.x - rect.width / 2, event.clientY - rect.y - rect.height / 2)
  const factor = event.deltaMode === 0 ? 0.003 : 0.06
  crop.value = zoomCrop(
    base.value,
    crop.value,
    zoom.value * Math.exp(-event.deltaY * factor),
    p.x + 0.5,
    p.y + 0.5
  )
}
function apply() {
  if (zoom.value <= 1.00001 && base.value.m00 === 1 && base.value.m11 === 1)
    changePlayback(store, track.id, {}, 'FILL')
  else changePlayback(store, track.id, {}, crop.value)
  emit('close')
}
function key(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
  else if (event.key === 'Enter') apply()
  else if (event.target !== area.value) return
  else {
    const step = event.shiftKey ? 10 : 1
    if (event.key === 'ArrowLeft') crop.value = moveCrop(crop.value, -step / width, 0)
    else if (event.key === 'ArrowRight') crop.value = moveCrop(crop.value, step / width, 0)
    else if (event.key === 'ArrowUp') crop.value = moveCrop(crop.value, 0, -step / height)
    else if (event.key === 'ArrowDown') crop.value = moveCrop(crop.value, 0, step / height)
    else if (event.key === '+' || event.key === '=')
      crop.value = zoomCrop(base.value, crop.value, zoom.value * 1.1)
    else if (event.key === '-') crop.value = zoomCrop(base.value, crop.value, zoom.value / 1.1)
    else return
  }
  event.preventDefault()
}
function adjust(event: Event) {
  if (event.target instanceof HTMLInputElement)
    crop.value = zoomCrop(base.value, crop.value, event.target.valueAsNumber)
}
</script>

<template>
  <div
    :class="styles.cropLayer()"
    data-test-id="media-crop"
    role="dialog"
    :aria-label="labels.crop"
    @keydown.stop="key"
    @dblclick.stop
    @click.stop
  >
    <div
      ref="area"
      tabindex="0"
      role="application"
      :aria-label="labels.pan"
      :class="styles.cropGrid()"
      data-test-id="media-pan"
      @pointerdown.stop.prevent="start"
      @pointermove.stop="move"
      @pointerup.stop="end"
      @pointercancel="drag = null"
      @lostpointercapture="drag = null"
      @wheel.stop.prevent="wheel"
      @dblclick.stop="apply"
    >
      <div :class="styles.cropColumn()" />
      <div :class="styles.cropRow()" />
    </div>
    <div :class="styles.cropTools()" dir="ltr" @pointerdown.stop>
      <IconButton
        v-if="width >= 136"
        :label="editor.resetPreview"
        :class="styles.action()"
        @click="crop = base"
      >
        <icon-lucide-rotate-ccw class="size-3.5" />
      </IconButton>
      <input
        v-if="width >= 136"
        type="range"
        min="1"
        max="12"
        step=".01"
        :aria-label="labels.zoomEffect"
        :value="zoom"
        :class="styles.cropSlider()"
        @input="adjust"
      />
      <span v-if="width >= 210" :class="styles.cropValue()">{{ Math.round(100 * zoom) }}%</span>
      <IconButton :label="common.cancel" :class="styles.action()" @click="emit('close')">
        <icon-lucide-x class="size-3.5" />
      </IconButton>
      <IconButton :label="common.apply" :class="styles.cropApply()" @click="apply">
        <icon-lucide-check class="size-3.5" />
      </IconButton>
    </div>
  </div>
</template>

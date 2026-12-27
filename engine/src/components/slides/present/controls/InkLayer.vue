<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, onScopeDispose, useTemplateRef, watch } from 'vue'

import { type Board, type InkCommand, type Point } from '@/app/editor/present/ink'
import { fit, drawInk } from '@/app/editor/present/ink-canvas'

const { board, disabled = false } = defineProps<{ board: Board; disabled?: boolean }>()
const emit = defineEmits<{ draw: [command: InkCommand | { type: 'next' }] }>()
const layer = useTemplateRef('layer')
const { width, height } = useElementSize(layer)
const active = computed(() => !disabled && !board.blank && board.tool !== 'pointer')
const aiming = computed(() => board.tool === 'laser' || board.tool === 'spot')

let pointer: number | null = null
let origin: Point | null = null
let paint = 0
watch(
  [width, height, () => board, () => disabled],
  () => {
    if (paint) return
    paint = requestAnimationFrame(() => {
      paint = 0
      const canvas = layer.value
      if (!canvas || !width.value || !height.value) return
      const ratio = Math.min(devicePixelRatio, 2, 3840 / width.value, 2880 / height.value)
      const w = Math.round(width.value * ratio),
        h = Math.round(height.value * ratio)
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      if (disabled) canvas.getContext('2d')?.clearRect(0, 0, w, h)
      else drawInk(canvas, board)
    })
  },
  { immediate: true, flush: 'post' }
)
onScopeDispose(() => cancelAnimationFrame(paint))

function sample(event: PointerEvent, phase: 'down' | 'move' | 'up' | 'leave') {
  const rect = layer.value?.getBoundingClientRect()
  if (!rect || !active.value) return
  const { x, y, scale } = fit(board, rect.width, rect.height)
  if (!scale) return
  const p = {
    x: (event.clientX - rect.left - x) / scale,
    y: (event.clientY - rect.top - y) / scale
  }
  const point = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }
  if (aiming.value && (p.x < 0 || p.y < 0 || p.x > board.width || p.y > board.height))
    phase = 'leave'
  emit('draw', { type: 'gesture', id: board.id, phase, point })
}
function start(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary) return
  pointer = event.pointerId
  origin = { x: event.clientX, y: event.clientY }
  layer.value?.setPointerCapture(pointer)
  sample(event, 'down')
}
function move(event: PointerEvent) {
  if (aiming.value || pointer === event.pointerId) sample(event, 'move')
}
function end(event: PointerEvent) {
  if (pointer !== event.pointerId) return
  pointer = null
  sample(event, 'up')
  if (aiming.value && origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 5)
    emit('draw', { type: 'next' })
  origin = null
}
function leave(event: PointerEvent) {
  if (aiming.value) sample(event, 'leave')
  else if (pointer === event.pointerId && event.type === 'pointercancel') end(event)
}
watch([() => board.id, () => board.tool], ([id, tool], [oldId, oldTool]) => {
  if (id !== oldId || tool !== oldTool) pointer = null
})
</script>
<template>
  <canvas
    ref="layer"
    data-test-id="show-ink"
    :data-tool="board.tool"
    :data-active="active"
    :data-strokes="board.strokes.length"
    :data-dot="!!board.pointer"
    class="pointer-events-none absolute inset-0 z-20 size-full touch-none select-none data-[active=true]:pointer-events-auto data-[active=true]:cursor-crosshair data-[tool=laser]:cursor-none data-[tool=spot]:cursor-none"
    @pointerdown.stop.prevent="start"
    @pointermove="move"
    @pointerup.stop="end"
    @pointercancel="leave"
    @pointerleave="leave"
    @contextmenu.prevent
  />
</template>

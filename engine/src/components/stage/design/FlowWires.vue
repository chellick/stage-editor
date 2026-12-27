<script setup lang="ts">
import { h, computed, ref, useId, useTemplateRef, watch } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import type { Vector as Point } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { canConnect } from '@/app/editor/design/flow'
import { flowContext, selectedFlow, appendFlow } from '@/app/editor/design/studio'
import Tip from '@/components/ui/overlay/Tip.vue'

const store = useEditorStore()
const t = useMessages('stage')
const surface = useTemplateRef('surface')
const marker = useId()
const active = selectedFlow(store)

const drag = ref<Point>()
const context = computed(() => {
  void store.state.sceneVersion
  return flowContext(store)
})
const bounds = (n: SceneNode) => {
  const { x, y, width, height } = store.graph.getAbsoluteBounds(n.id)
  const { zoom, panX, panY } = store.state
  return { x: x * zoom + panX, y: y * zoom + panY, width: width * zoom, height: height * zoom }
}
const frames = computed(() => context.value.frames.map((n) => ({ n, ...bounds(n) })))
const available = computed(() => frames.value.filter((f) => f.n.id !== context.value.screen?.id))
const picked = computed(() => context.value.node)
const anchor = computed(() => {
  const n = picked.value
  if (
    !n ||
    !canConnect(store, n) ||
    store.state.activeTool !== 'SELECT' ||
    store.state.editingTextId
  )
    return undefined
  const b = bounds(n)
  return { x: b.x + b.width + 10, y: b.y + b.height / 2 }
})
const hover = computed(() => {
  const p = drag.value
  if (!p) return undefined
  return available.value.findLast(
    (b) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height
  )
})
const links = computed(() => {
  const { frames, flows } = context.value
  const targets = new Map(frames.map((n) => [n.id, n]))
  const items: { from: SceneNode; to: SceneNode; index: number; count: number }[] = []
  const seen = new Set<string>()
  const pending = [...frames]
  for (const n of pending) {
    if (seen.has(n.id) || !n.visible || n.opacity <= 0) continue
    seen.add(n.id)
    if (n.pluginData.length || n.source.fig.rawNodeFields.prototypeInteractions) {
      const rows = flows(n)
      rows.forEach(({ target }, index) => {
        const to = target && targets.get(target)
        if (to) items.push({ from: n, to, index, count: rows.length })
      })
    }
    for (const child of store.graph.getChildren(n.id)) pending.push(child)
  }
  return items
})
function path(a: Point, b: Point) {
  const k = Math.max(26, Math.abs(b.x - a.x) * 0.46)
  return (
    'M' +
    a.x +
    ' ' +
    a.y +
    ' C' +
    (a.x + k) +
    ' ' +
    a.y +
    ' ' +
    (b.x - k) +
    ' ' +
    b.y +
    ' ' +
    b.x +
    ' ' +
    b.y
  )
}
const wires = computed(() =>
  links.value.map(({ from, to, index, count }) => {
    const a = bounds(from),
      b = bounds(to)
    const right = a.x + a.width / 2 <= b.x + b.width / 2
    const x = right ? a.x + a.width : a.x,
      y = a.y + a.height / 2
    const edge = right ? b.x : b.x + b.width
    const k = Math.max(22, Math.abs(edge - x) * 0.46) * (right ? 1 : -1)
    const end = b.y + b.height / 2 + (index - (count - 1) / 2) * Math.min(24, b.height / count)
    const d =
      'M' +
      x +
      ' ' +
      y +
      ' C' +
      (x + k) +
      ' ' +
      y +
      ' ' +
      (edge - k) +
      ' ' +
      end +
      ' ' +
      edge +
      ' ' +
      end
    return { id: from.id, index, x, y, d }
  })
)
function move(e: PointerEvent) {
  const rect = surface.value?.getBoundingClientRect()
  if (!rect) return
  drag.value = { x: e.clientX - rect.left, y: e.clientY - rect.top }
}
function down(e: PointerEvent) {
  if (e.button !== 0 || !(e.currentTarget instanceof HTMLElement)) return
  e.currentTarget.setPointerCapture(e.pointerId)
  move(e)
}
function up(e: PointerEvent) {
  if (!drag.value) return
  move(e)
  const to = hover.value?.n
  const from = picked.value
  drag.value = undefined
  if (!from || !to) return
  appendFlow(store, from, context.value.actions, to.id)
}
watch(
  () => picked.value?.id,
  () => {
    drag.value = undefined
  }
)
// The diagram is interactive vector geometry. Each connection owns a wide
// transparent hit path independent of its thin visible stroke.
function Paths() {
  const target = hover.value
  const arrow = 'url(#' + marker + ')'
  const focus = context.value.actions.length ? picked.value?.id : undefined
  const otherOpacity = focus ? 0.18 : 0.72
  const children = wires.value.map((wire) =>
    h(
      'g',
      {
        key: wire.id + '-' + wire.index,
        opacity: wire.id === focus ? (wire.index === context.value.index ? 1 : 0.48) : otherOpacity
      },
      [
        h('path', {
          d: wire.d,
          class: 'cursor-pointer',
          'pointer-events': 'stroke',
          stroke: 'transparent',
          'stroke-width': 12,
          'data-design-edit': wire.id,
          onClick: (e: MouseEvent) => {
            e.stopPropagation()
            store.select([wire.id])
            active.value = { node: wire.id, index: wire.index }
          }
        }),
        h('circle', { cx: wire.x, cy: wire.y, r: 4, fill: 'white' }),
        h('path', { d: wire.d, 'marker-end': arrow, 'data-design-link': wire.id })
      ]
    )
  )
  return h(
    'svg',
    {
      class: 'absolute inset-0 size-full text-[#248cff]',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 2,
      'aria-hidden': 'true'
    },
    [
      h('defs', [
        h(
          'marker',
          { id: marker, markerWidth: 7, markerHeight: 7, refX: 5, refY: 3, orient: 'auto' },
          [
            h('path', {
              d: 'M1 1L5 3L1 5',
              'stroke-width': 1.25,
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round'
            })
          ]
        )
      ]),
      ...children,
      target &&
        h('rect', {
          x: target.x,
          y: target.y,
          width: target.width,
          height: target.height,
          fill: '#248cff18'
        }),
      drag.value &&
        anchor.value &&
        h('path', { d: path(anchor.value, drag.value), 'marker-end': arrow })
    ]
  )
}
</script>
<template>
  <div ref="surface" class="pointer-events-none absolute inset-0 z-[3] overflow-hidden">
    <Paths />
    <div
      v-for="frame in frames"
      :key="frame.n.id"
      class="absolute"
      :data-screen-box="frame.n.name"
      :style="{
        left: frame.x + 'px',
        top: frame.y + 'px',
        width: frame.width + 'px',
        height: frame.height + 'px'
      }"
    >
      <div
        v-if="frame.n.id === context.start?.id"
        class="absolute inset-e-full top-0 me-1.5 grid size-5 place-items-center rounded-md bg-[#1675e6] text-white"
      >
        <icon-lucide-play class="size-3 fill-current" />
      </div>
    </div>
    <Tip v-if="anchor && available.length" as-child :label="t.flowConnect"
      ><button
        type="button"
        class="pointer-events-auto absolute grid size-4.5 -translate-x-1/2 -translate-y-1/2 cursor-crosshair touch-none place-items-center rounded-full border border-white bg-[#1675e6] text-white shadow-sm hover:scale-125"
        :aria-label="t.flowConnect"
        data-test-id="design-handle"
        :style="{ left: anchor.x + 'px', top: anchor.y + 'px' }"
        @pointerdown.stop.prevent="down"
        @pointermove.stop="drag && move($event)"
        @pointerup.stop="up"
        @pointercancel="drag = undefined"
        @lostpointercapture="drag = undefined"
      >
        <icon-lucide-plus class="size-3" /></button
    ></Tip>
  </div>
</template>

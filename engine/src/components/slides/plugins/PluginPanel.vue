<script setup lang="ts">
import { useEventListener, useWindowSize, useFileDialog } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { dropTypes, panelDrop, type DropRequest } from '@/app/editor/slides/plugins/drop'
import type { PluginPanel } from '@/app/editor/slides/plugins/interface'
import { stageHost } from '@/app/stage/host'
import { stageError } from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'

const { panel } = defineProps<{ panel: PluginPanel }>()
const emit = defineEmits<{ close: []; message: [value: unknown]; add: [value: DropRequest] }>()
const pick = useFileDialog({ accept: dropTypes.join(','), multiple: true, reset: true })
const armed = ref(false)
const over = ref(false)
pick.onChange((files) => {
  if (files?.length) emit('add', { files: Array.from(files) })
})
function receive(event: DragEvent) {
  over.value = false
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (files.length) emit('add', { files })
}
useEventListener(
  window,
  'drop',
  (e) => {
    if (
      !panel.listener ||
      !armed.value ||
      !(e instanceof DragEvent) ||
      !e.dataTransfer?.files.length ||
      !(e.target instanceof HTMLCanvasElement) ||
      e.target.dataset.testId !== 'canvas-element'
    )
      return
    const files = Array.from(e.dataTransfer.files)
    if (!files.every((file) => dropTypes.includes(file.type))) return
    e.preventDefault()
    e.stopImmediatePropagation()
    emit('add', { files, point: { x: e.clientX, y: e.clientY } })
  },
  { capture: true }
)
const t = useMessages('plugins')
const common = useMessages('common')
const { width: screenWidth, height: screenHeight } = useWindowSize()
const folded = ref(!panel.visible)
const custom = ref<{ width: number; height: number }>()
const moved = ref<{ x: number; y: number }>()
const dragging = ref(false)
const top = stageHost ? 44 : 8
const header = 36
function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}
const size = computed(() => ({
  width: clamp(custom.value?.width ?? panel.width, 160, screenWidth.value - 16),
  height: clamp(custom.value?.height ?? panel.height, 64, screenHeight.value - header - top - 12)
}))
const where = computed(() => {
  const { width, height } = size.value
  const x = moved.value?.x ?? panel.x ?? screenWidth.value - width - 256
  const y = moved.value?.y ?? panel.y ?? top + 54
  return {
    x: Math.round(clamp(x, 8, screenWidth.value - width - 8)),
    y: Math.round(clamp(y, top, screenHeight.value - header - (folded.value ? 0 : height) - 8))
  }
})
const style = computed(() => ({
  left: where.value.x + 'px',
  top: where.value.y + 'px',
  width: size.value.width + 'px'
}))
watch(
  () => panel.visible,
  (visible) => {
    folded.value = !visible
  }
)
watch(
  () => [panel.width, panel.height] as const,
  ([w, h], [pw, ph]) => {
    if (pw !== w || ph !== h) custom.value = undefined
  }
)
watch(
  () => [panel.x, panel.y] as const,
  ([x, y], [px, py]) => {
    if (x !== px || y !== py) moved.value = undefined
  }
)
function reset() {
  custom.value = undefined
  moved.value = {
    x: (screenWidth.value - size.value.width) / 2,
    y: (screenHeight.value - size.value.height - header) / 2
  }
}
function move(event: PointerEvent, resize = false) {
  if (!(event.currentTarget instanceof HTMLElement) || event.button !== 0) return
  if (!resize && event.target instanceof Element && event.target.closest('button')) return
  const el = event.currentTarget
  const { x, y } = where.value
  const { width, height } = size.value
  const ox = event.clientX,
    oy = event.clientY
  el.setPointerCapture(event.pointerId)
  dragging.value = true
  el.onpointermove = (e) => {
    const dx = e.clientX - ox,
      dy = e.clientY - oy
    if (resize)
      custom.value = {
        width: clamp(width + dx, 160, screenWidth.value - x - 8),
        height: clamp(height + dy, 64, screenHeight.value - y - header - 8)
      }
    else moved.value = { x: x + dx, y: y + dy }
  }
  el.onlostpointercapture = () => {
    el.onpointermove = null
    dragging.value = false
  }
}
function position() {
  return { ...where.value, ...size.value }
}
const frame = useTemplateRef<HTMLIFrameElement>('frame')
const content = computed(() =>
  stageHost
    ? undefined
    : `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline';style-src 'unsafe-inline';font-src data: blob:;img-src data: blob:;base-uri 'none';form-action 'none';frame-src 'none'">` +
      panel.html
)
const destination = ref<{ x: number; y: number }>()
function endDrag(x: number, y: number, cancelled = false) {
  if (!destination.value) return
  const bounds = frame.value?.getBoundingClientRect()
  const inside =
    cancelled ||
    !bounds ||
    (x >= bounds.left && y >= bounds.top && x <= bounds.right && y <= bounds.bottom)
  destination.value = undefined
  if (!frame.value) return
  frame.value.contentWindow?.postMessage({ stageEndDrag: { x, y, inside } }, '*')
}
useEventListener(
  window,
  'pointermove',
  (event) => {
    if (destination.value) destination.value = { x: event.clientX, y: event.clientY }
  },
  true
)
useEventListener(window, 'pointerup', (event) => endDrag(event.clientX, event.clientY), true)
useEventListener(window, 'pointercancel', () => endDrag(0, 0, true), true)
useEventListener(window, 'blur', () => endDrag(0, 0, true))
useEventListener(
  window,
  'keydown',
  (event) => {
    if (destination.value && event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      endDrag(0, 0, true)
    }
  },
  true
)
const ready = ref(false)
let queue: unknown[] = []
watch(
  () => panel.html,
  () => {
    ready.value = false
    queue = []
  }
)
function post(value: unknown) {
  if (!ready.value) {
    if (queue.length < 100) queue.push(value)
    return
  }
  frame.value?.contentWindow?.postMessage({ pluginMessage: value }, '*')
}
function loaded() {
  ready.value = true
  for (const item of queue) post(item)
  queue = []
}
useEventListener(window, 'message', (e) => {
  if (!frame.value?.contentWindow || e.source !== frame.value.contentWindow || e.origin !== 'null')
    return
  const data: unknown = e.data
  if (typeof data !== 'object' || !data) return
  if (stageHost && 'stageInit' in data && !ready.value) {
    frame.value.contentWindow.postMessage({ stageHTML: panel.html }, '*')
  } else if (stageHost && 'stageReady' in data) loaded()
  else if ('pluginMessage' in data) emit('message', data.pluginMessage)
  else if (
    'stageBeginDrag' in data &&
    data.stageBeginDrag === true &&
    panel.html.includes('pluginDrop')
  ) {
    const rect = frame.value.getBoundingClientRect()
    destination.value = { x: rect.left, y: rect.top }
  } else if ('pluginDrop' in data) {
    try {
      const payload = panelDrop(data.pluginDrop)
      if (payload) emit('add', payload)
    } catch (error) {
      stageError(error)
    }
  }
})
defineExpose({ post, position })
</script>
<template>
  <Teleport to="body">
    <div
      v-if="destination"
      class="fixed inset-0 z-[80] cursor-copy touch-none select-none"
      data-test-id="plugin-drag-surface"
    >
      <span
        class="pointer-events-none absolute flex size-7 items-center justify-center rounded-full bg-[#0d99ff] text-white shadow"
        :style="{ left: destination.x + 8 + 'px', top: destination.y + 8 + 'px' }"
        ><icon-lucide-plus class="size-4"
      /></span>
    </div>
    <section
      role="dialog"
      :aria-label="panel.title"
      data-test-id="plugin-floating"
      :style="style"
      class="fixed z-30 overflow-hidden rounded-xl border border-border bg-panel text-xs text-surface shadow-[0_8px_32px_#0002,0_1px_6px_#0001] select-none"
      @keydown.escape.stop="emit('close')"
    >
      <div
        class="flex h-9 cursor-grab touch-none items-center gap-1 border-b border-border ps-3 pe-1.5 active:cursor-grabbing"
        data-test-id="plugin-handle"
        @pointerdown="move($event)"
        @dblclick.self="reset"
      >
        <icon-lucide-blocks class="size-3.5 shrink-0 text-muted" />
        <strong class="min-w-0 flex-1 truncate px-1 text-2xs font-medium" @dblclick="reset">{{
          panel.title
        }}</strong>
        <IconButton v-if="size.width >= 240" :label="t.resetPosition" class="size-6" @click="reset"
          ><icon-lucide-scan class="size-3.5"
        /></IconButton>
        <IconButton
          :label="folded ? t.expand : t.minimize"
          class="size-6"
          data-test-id="plugin-minimize"
          @click="folded = !folded"
        >
          <icon-lucide-chevron-down v-if="folded" class="size-3.5" /><icon-lucide-minus
            v-else
            class="size-3.5"
          />
        </IconButton>
        <IconButton
          :label="common.close"
          class="size-6"
          data-test-id="plugin-stop"
          @click="emit('close')"
          ><icon-lucide-x class="size-3.5"
        /></IconButton>
      </div>
      <div
        v-if="panel.listener"
        v-show="!folded"
        class="flex flex-col gap-3 p-3 text-2xs"
        :style="{ height: size.height + 'px' }"
      >
        <button
          type="button"
          class="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-md border border-dashed border-border px-3 text-center hover:bg-hover"
          :class="{ 'bg-accent/10 border-accent': over }"
          data-test-id="plugin-drop-target"
          @click="pick.open()"
          @dragover.prevent.stop="over = true"
          @dragleave="over = false"
          @drop.prevent.stop="receive"
        >
          <icon-lucide-file-image class="size-4 shrink-0 text-muted" /><span>{{ t.dropHere }}</span>
        </button>
        <label class="flex items-start gap-2" :title="t.dropAccess">
          <input
            v-model="armed"
            type="checkbox"
            class="accent-[#0d99ff]"
            data-test-id="plugin-drop-armed"
          />
          <span>{{ t.dropOnCanvas }}</span>
        </label>
      </div>
      <iframe
        v-else
        v-show="!folded"
        ref="frame"
        data-test-id="plugin-ui"
        :aria-busy="!ready"
        sandbox="allow-scripts allow-forms"
        referrerpolicy="no-referrer"
        :src="stageHost ? 'stage://plugin/panel' : undefined"
        :srcdoc="content"
        class="block w-full bg-white"
        :title="panel.title"
        :class="{ 'pointer-events-none': dragging || !ready, invisible: !ready }"
        :style="{ height: size.height + 'px' }"
        @load="
          () => {
            if (!stageHost) loaded()
          }
        "
      />
      <button
        v-if="!folded && !panel.listener"
        type="button"
        class="absolute right-0 bottom-0 flex size-4 cursor-nwse-resize touch-none items-end justify-end text-neutral-500 hover:text-neutral-950"
        :title="t.resize"
        :aria-label="t.resize"
        data-test-id="plugin-resize"
        @pointerdown.prevent="move($event, true)"
        @dblclick="reset"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor">
          <path d="m2 10 8-8M6 10l4-4" />
        </svg>
      </button>
    </section>
  </Teleport>
</template>

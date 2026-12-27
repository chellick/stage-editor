<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, onMounted, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { toolKeys } from '@/app/editor/present/keys'
import { tools } from '@/app/editor/present/schema'
import type { Panel } from '@/app/editor/present/show'
import { useSlideThumbnails } from '@/app/editor/slides/thumbnails'
import SlidesPanelThumbnail from '@/components/slides/SlidesPanelThumbnail.vue'
import theme from '@/theme/slides/show'

const { panel, slides, index } = defineProps<{
  panel: Panel
  slides: readonly string[]
  index: number
}>()
const emit = defineEmits<{ close: []; jump: [number] }>()
const ui = tv(theme)()
const labels = useMessages('showTools')
const messages = useMessages('slides')
const store = useEditorStore()
const { urls, want } = useSlideThumbnails(store, { width: 360 })
const items = computed(() => slides.map((id) => store.graph.getNode(id)))
const dialog = useTemplateRef('dialog')
const grid = useTemplateRef('grid')
const keys = computed(() => {
  const t = labels.value
  return [
    [messages.value.next, '→ / Space'],
    [messages.value.previous, '← / Backspace'],
    [t.jump, '1…9 + Enter'],
    [t.overview, 'G'],
    [t.hold, 'K'],
    [t.blank, 'B'],
    [t.white, 'W'],
    [t.shortcuts, '?'],
    ...tools.map((name) => [t[name], toolKeys[name]]),
    [t.undo, 'Z'],
    [t.clear, 'C'],
    [messages.value.exitPresentation, 'Esc']
  ]
})
onMounted(() => {
  const node =
    dialog.value?.querySelector<HTMLButtonElement>('[aria-current=true]') ??
    dialog.value?.querySelector('button')
  node?.focus({ preventScroll: true })
  node?.scrollIntoView({ block: 'center' })
})
function onKey(event: KeyboardEvent) {
  const node = dialog.value
  if (!node) return
  const buttons = [...node.querySelectorAll('button')]
  const active =
    document.activeElement instanceof HTMLButtonElement
      ? buttons.indexOf(document.activeElement)
      : -1
  if (event.key === 'Tab') {
    event.preventDefault()
    buttons[(active + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus()
    return
  }
  if (!grid.value) return
  const cols = getComputedStyle(grid.value).gridTemplateColumns.split(' ').length
  const distances: Record<string, number> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowDown: cols,
    ArrowUp: -cols,
    Home: 1 - active,
    End: buttons.length - 1 - active
  }
  const distance = distances[event.key]
  if (typeof distance !== 'number') return
  event.preventDefault()
  buttons[Math.min(buttons.length - 1, Math.max(1, active + distance))]?.focus()
}
</script>
<template>
  <div :class="ui.veil()" data-slot="show-control" @pointerdown.self.stop="emit('close')">
    <section
      ref="dialog"
      :class="ui.dialog()"
      role="dialog"
      :aria-label="labels[panel]"
      aria-modal="true"
      :data-show-dialog="panel"
      @keydown="onKey"
    >
      <header :class="ui.header()">
        {{ labels[panel] }}
        <button
          :class="ui.action()"
          type="button"
          :aria-label="labels.close"
          @click="emit('close')"
        >
          <icon-lucide-x class="size-4" />
        </button>
      </header>
      <div v-if="panel === 'overview'" ref="grid" :class="ui.grid()">
        <button
          v-for="(slide, i) in items"
          :key="slides[i]"
          type="button"
          :aria-current="i === index ? 'true' : undefined"
          :aria-label="messages.slideNumber({ number: String(i + 1) })"
          :class="ui.slide()"
          @click="emit('jump', i)"
        >
          <span :class="ui.thumb()">
            <SlidesPanelThumbnail
              :url="urls.get(slides[i])"
              :width="slide?.width ?? 16"
              :height="slide?.height ?? 9"
              class="max-h-full max-w-full [&_img]:object-contain"
              @visible="want(slides[i], $event)"
            />
          </span>
          {{ i + 1 }}
        </button>
      </div>
      <div v-else :class="ui.keys()">
        <div v-for="[label, key] in keys" :key="key" :class="ui.hint()">
          {{ label }}<kbd :class="ui.key()">{{ key }}</kbd>
        </div>
      </div>
    </section>
  </div>
</template>

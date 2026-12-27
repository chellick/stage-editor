<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { Board } from '@/app/editor/present/ink'
import type { PresenterCommand } from '@/app/editor/present/schema'
import Tip from '@/components/ui/overlay/Tip.vue'
import theme from '@/theme/slides/show'

import InkTools from './InkTools.vue'

const { board, shown = true } = defineProps<{ board: Board; shown?: boolean }>()
const emit = defineEmits<{
  command: [action: Exclude<PresenterCommand, { type: 'hello' | 'bye' | 'thumbnail' | 'moderate' }>]
}>()
const ui = tv(theme)()
const messages = useMessages('slides')
const labels = useMessages('showTools')
const colorable = computed(() => ['pen', 'highlighter', 'laser'].includes(board.tool))
const hold = computed(() => (board.paused ? labels.value.resume : labels.value.hold))
const dim = computed(() => (board.blank ? labels.value.restore : labels.value.blank))
</script>
<template>
  <div
    class="relative flex max-w-full flex-col items-center gap-2"
    data-slot="show-control"
    :class="shown ? 'pointer-events-auto' : 'pointer-events-none focus-within:pointer-events-auto'"
    @mousedown.prevent
  >
    <div v-if="colorable" :class="ui.surface({ class: 'absolute bottom-full mb-2' })">
      <InkTools colors :board="board" @draw="emit('command', $event)" />
    </div>
    <div :class="ui.surface()">
      <Tip :label="messages.previous + ' (←)'"
        ><button
          type="button"
          :class="ui.action()"
          :aria-label="messages.previous"
          @click="emit('command', { type: 'previous' })"
        >
          <icon-lucide-chevron-left data-direction="physical" class="size-4" /></button
      ></Tip>
      <slot name="counter" />
      <Tip :label="messages.next + ' (→)'"
        ><button
          type="button"
          :class="ui.action()"
          :aria-label="messages.next"
          @click="emit('command', { type: 'next' })"
        >
          <icon-lucide-chevron-right data-direction="physical" class="size-4" /></button
      ></Tip>
      <Tip :label="hold + ' (K)'"
        ><button
          type="button"
          data-test-id="show-pause"
          :aria-pressed="board.paused"
          :class="ui.action()"
          :aria-label="hold"
          @click="emit('command', { type: 'pause' })"
        >
          <icon-lucide-play v-if="board.paused" class="size-4" />
          <icon-lucide-pause v-else class="size-4" /></button
      ></Tip>
      <span :class="ui.separator()" />
      <InkTools :board="board" @draw="emit('command', $event)" />
      <span :class="ui.separator()" />
      <Tip :label="dim + ' (B)'"
        ><button
          type="button"
          data-test-id="show-blank"
          :aria-pressed="!!board.blank"
          :class="ui.action()"
          :aria-label="dim"
          @click="emit('command', { type: 'blank', color: board.blank ?? 'black' })"
        >
          <icon-lucide-monitor v-if="board.blank" class="size-4" />
          <icon-lucide-monitor-off v-else class="size-4" /></button
      ></Tip>
      <slot />
    </div>
  </div>
</template>

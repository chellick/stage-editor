<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { pigments, tools, type Board, type InkCommand } from '@/app/editor/present/ink'
import { toolKeys } from '@/app/editor/present/keys'
import Tip from '@/components/ui/overlay/Tip.vue'
import theme from '@/theme/slides/show'

const { board, colors = false } = defineProps<{ board: Board; colors?: boolean }>()
const emit = defineEmits<{ draw: [action: InkCommand] }>()
const labels = useMessages('showTools')
const ui = tv(theme)()
const displayed = computed(() =>
  tools.filter((name) => name !== 'eraser' || board.strokes.length > 0 || board.tool === name)
)
</script>
<template>
  <div v-if="colors" :class="ui.colors()" role="group" :aria-label="labels.color">
    <button
      v-for="color in pigments"
      :key="color"
      type="button"
      :class="ui.swatch()"
      :aria-pressed="board.color === color"
      :aria-label="labels.color + ' ' + color"
      :style="{ backgroundColor: color }"
      @click="emit('draw', { type: 'color', color })"
    >
      <icon-lucide-check
        v-if="board.color === color"
        class="size-3.5 text-white drop-shadow"
        :class="{ '!text-black': color === '#ffffff' || color === '#ffcb2f' }"
      />
    </button>
  </div>
  <div v-else :class="ui.bar()">
    <Tip v-for="tool in displayed" :key="tool" :label="labels[tool] + ' (' + toolKeys[tool] + ')'"
      ><button
        type="button"
        :aria-pressed="board.tool === tool"
        :data-show-tool="tool"
        :aria-label="labels[tool]"
        :class="ui.action()"
        @click="emit('draw', { type: 'tool', tool: board.tool === tool ? 'pointer' : tool })"
      >
        <icon-lucide-mouse-pointer-2 v-if="tool === 'pointer'" class="size-4" />
        <icon-lucide-dot
          v-else-if="tool === 'laser'"
          class="size-6"
          :style="{ color: board.tool === 'laser' ? '#fff' : board.color }"
        />
        <icon-lucide-scan-search v-else-if="tool === 'spot'" class="size-4" />
        <icon-lucide-pen v-else-if="tool === 'pen'" class="size-4" />
        <icon-lucide-highlighter v-else-if="tool === 'highlighter'" class="size-4" />
        <icon-lucide-eraser v-else class="size-4" /></button
    ></Tip>
    <template v-if="board.strokes.length">
      <Tip :label="labels.undo + ' (Z)'"
        ><button
          type="button"
          :class="ui.action()"
          data-test-id="show-undo"
          :aria-label="labels.undo"
          @click="emit('draw', { type: 'undo' })"
        >
          <icon-lucide-undo-2 class="size-4" /></button
      ></Tip>
      <Tip :label="labels.clear + ' (C)'"
        ><button
          type="button"
          :class="ui.action()"
          data-test-id="show-clear"
          :aria-label="labels.clear"
          @click="emit('draw', { type: 'clear' })"
        >
          <icon-lucide-trash-2 class="size-4" /></button
      ></Tip>
    </template>
  </div>
</template>

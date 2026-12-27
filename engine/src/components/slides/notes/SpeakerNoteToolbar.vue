<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import type { FormattingCommand } from '@/app/editor/slides/notes/editor'
import IconButton from '@/components/ui/button/IconButton.vue'
import theme from '@/theme/slides/notes'

const { active } = defineProps<{ active: Set<FormattingCommand> }>()
const emit = defineEmits<{ apply: [command: FormattingCommand] }>()
const menu = useMessages('menu')
const labels = useMessages('speakerTools')
const more = useMessages('showTools')
const ui = tv(theme)()

function button(command: FormattingCommand, label: string) {
  return {
    label,
    active: active.has(command),
    toggle: command !== 'removeFormat',
    class: ui.tool(),
    'data-format': command,
    onClick: () => emit('apply', command)
  }
}
</script>
<template>
  <div
    :class="ui.toolbar()"
    role="toolbar"
    :aria-label="labels.format"
    data-test-id="notes-tools"
    data-canvas-obstacle
    @mousedown.prevent
  >
    <IconButton v-bind="button('bold', menu.bold)"
      ><icon-lucide-bold class="size-3.5"
    /></IconButton>
    <IconButton v-bind="button('italic', menu.italic)"
      ><icon-lucide-italic class="size-3.5"
    /></IconButton>
    <IconButton v-bind="button('underline', menu.underline)"
      ><icon-lucide-underline class="size-3.5"
    /></IconButton>
    <IconButton v-bind="button('strikeThrough', menu.strikethrough)"
      ><icon-lucide-strikethrough class="size-3.5"
    /></IconButton>
    <IconButton v-bind="button('hiliteColor', more.highlighter)"
      ><icon-lucide-highlighter class="size-3.5"
    /></IconButton>
    <span :class="ui.rule()" />
    <IconButton v-bind="button('insertUnorderedList', labels.bullet)"
      ><icon-lucide-list class="size-3.5"
    /></IconButton>
    <IconButton v-bind="button('insertOrderedList', labels.number)"
      ><icon-lucide-list-ordered class="size-3.5"
    /></IconButton>
    <span :class="ui.rule()" />
    <IconButton v-bind="button('removeFormat', labels.clear)"
      ><icon-lucide-remove-formatting class="size-3.5"
    /></IconButton>
  </div>
</template>

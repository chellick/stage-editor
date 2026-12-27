<script setup lang="ts">
import { useTemplateRef, watchPostEffect } from 'vue'

import { noteBlocks, type SpeakerNotesFormat } from '@open-pencil/scene-graph/slides'

import renderSpeakerNotes from '@/app/editor/slides/notes/render.js'
import '@/app/editor/slides/notes/notes.css'

const { text, format } = defineProps<{ text: string; format?: SpeakerNotesFormat }>()
const body = useTemplateRef<HTMLElement>('body')
watchPostEffect(() => {
  if (!body.value) return
  if (format) renderSpeakerNotes(body.value, noteBlocks(text, format))
  else body.value.textContent = text
})
</script>
<template><div ref="body" class="stage-note-body" /></template>

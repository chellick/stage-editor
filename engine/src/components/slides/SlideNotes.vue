<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { noteBlocks, slideSettings, type SpeakerNotes } from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { stageHost } from '@/app/stage/host'
import { stageAction } from '@/app/stage/session'
import { useEditorStore } from '@/app/editor/active-store'
import {
  endSelection,
  formattingState,
  keyboardFormat,
  plainSelection,
  readSpeakerEditor,
  type FormattingCommand
} from '@/app/editor/slides/notes/editor'
import renderSpeakerNotes from '@/app/editor/slides/notes/render.js'
import IconButton from '@/components/ui/button/IconButton.vue'
import slideNotesTheme from '@/theme/slides/notes'

import SpeakerNoteToolbar from './notes/SpeakerNoteToolbar.vue'
import '@/app/editor/slides/notes/notes.css'

/** Plain notes keep the native textarea. A formatting command promotes a draft
 * to a rich field with the same selection and a single document undo step. */
const { compact = false } = defineProps<{ compact?: boolean }>()
const store = useEditorStore()
const messages = useMessages('slides')
const stage = useMessages('stage')
const outline = useMessages('outline')
const hasAssistant = ref(false)
if(stageHost)void stageHost.assistantInstalled().then(ok=>{hasAssistant.value=ok}).catch(()=>{})
const labels = useMessages('speakerTools')
const styles = tv(slideNotesTheme)()

const slideId = useSceneComputed(() => {
  const staged = store.state.focusedSlideId
  if (staged) return staged
  const [only, ...rest] = store.state.selectedIds
  return only && rest.length === 0 && store.graph.getNode(only)?.type === 'SLIDE' ? only : null
})
const saved = useSceneComputed(() => {
  const node = slideId.value ? store.graph.getNode(slideId.value) : undefined
  return node ? slideSettings(node) : null
})
const editable = computed(() => {
  const profile = resolveEditorProfile(store.state)
  return profile.edits && profile.layerEdits === 'all'
})
const field = useTemplateRef<HTMLTextAreaElement>('field')
const rich = useTemplateRef<HTMLDivElement>('rich')
const tools = ref(false)
const active = ref(new Set<FormattingCommand>())
const draft = ref('')
const formatted = ref(false)
const fieldStyle = computed(() =>
  styles.field({ class: compact ? 'ps-0.5 py-1 text-[0.8125rem] leading-5' : undefined })
)
let typing = false
let changing = false
let owner = slideId.value
let graph = store.graph

function focus() {
  if (!editable.value) return
  const target = field.value
  if (target) {
    target.focus()
    target.setSelectionRange(target.value.length, target.value.length)
  } else if (rich.value) {
    rich.value.focus()
    endSelection(rich.value)
  }
}
defineExpose({ focus })

function commit() {
  if (!typing || changing) return
  typing = false
  if (!owner || store.graph !== graph) return
  const content: SpeakerNotes = rich.value ? readSpeakerEditor(rich.value) : { notes: draft.value }
  store.setSlideNotes(owner, content.notes, content.notesFormat ?? null)
}

function reset() {
  const data = saved.value
  typing = false
  formatted.value = !!data?.notesFormat
  draft.value = data?.notes ?? ''
  active.value = new Set()
  if (data?.notesFormat) {
    const value = data
    void nextTick(() => {
      if (rich.value && !typing && saved.value === value)
        renderSpeakerNotes(rich.value, noteBlocks(value.notes, value.notesFormat))
    })
  }
}

// A different staged slide, tab or restored revision must not inherit a draft.
watch(
  [slideId, saved],
  ([id]) => {
    if (id !== owner || store.graph !== graph) {
      commit()
      owner = id
      graph = store.graph
      tools.value = false
      reset()
    } else if (!typing && !changing) reset()
  },
  { immediate: true }
)

onBeforeUnmount(commit)

function selection() {
  if (!rich.value || document.activeElement !== rich.value) return
  active.value = formattingState()
}
useEventListener(document, 'selectionchange', selection)

function toggle() {
  tools.value = !tools.value
  if (document.activeElement !== rich.value && document.activeElement !== field.value) focus()
}

async function apply(command: FormattingCommand) {
  if (!editable.value) return
  const id = owner
  const plain = field.value
  if (plain) {
    // Replacing a focused textarea fires blur synchronously in some engines.
    changing = true
    const { selectionStart, selectionEnd } = plain
    formatted.value = true
    await nextTick()
    changing = false
    if (!rich.value || owner !== id) return
    renderSpeakerNotes(rich.value, noteBlocks(draft.value))
    rich.value.focus()
    plainSelection(rich.value, selectionStart, selectionEnd)
  }
  const target = rich.value
  if (!target) return
  if (document.activeElement !== target) target.focus()
  tools.value = true
  // Editing commands operate on the native selection and preserve its undo stack.
  const color =
    command === 'hiliteColor' && formattingState().has('hiliteColor') ? 'transparent' : '#ffe589'
  document.execCommand(command, false, command === 'hiliteColor' ? color : undefined)
  typing = true
  selection()
}

function key(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    tools.value = false
    reset()
    if (event.target instanceof HTMLElement) event.target.blur()
    return
  }
  const command = keyboardFormat(event)
  if (!command) return
  event.preventDefault()
  event.stopPropagation()
  void apply(command)
}
function paste(event: ClipboardEvent) {
  // The field accepts plain text from other applications. No web markup,
  // links, files or styles from the clipboard enter its editable DOM.
  event.preventDefault()
  const text = event.clipboardData?.getData('text/plain')
  if (text && editable.value) document.execCommand('insertText', false, text)
}
function blur(event: FocusEvent) {
  if (changing) return
  if (
    event.relatedTarget instanceof HTMLElement &&
    event.relatedTarget.closest('[data-notes-tools]')
  )
    return
  tools.value = false
  commit()
}
</script>

<template>
  <section
    data-test-id="slide-notes"
    :class="compact ? styles.compact() : styles.root()"
    :aria-label="messages.notes"
  >
    <h2 v-if="!compact" :class="styles.label()">{{ messages.notes }}</h2>
    <template v-if="slideId">
      <div
        v-if="formatted"
        ref="rich"
        data-test-id="slide-notes-field"
        data-rich-notes
        role="textbox"
        aria-multiline="true"
        :aria-readonly="!editable"
        :contenteditable="editable"
        :aria-label="messages.notes"
        :class="['stage-note-body', fieldStyle]"
        spellcheck="true"
        @input="typing = true"
        @focus="selection"
        @blur="blur"
        @keydown="key"
        @paste="paste"
        @drop.prevent
      />
      <textarea
        v-else
        ref="field"
        v-model="draft"
        data-test-id="slide-notes-field"
        :class="fieldStyle"
        :aria-label="messages.notes"
        :placeholder="compact ? stage.notesHint : messages.notesPlaceholder"
        :readonly="!editable"
        spellcheck="true"
        @input="typing = true"
        @blur="blur"
        @keydown="key"
      />
      <button v-if="compact && hasAssistant && editable && !tools && !formatted && !draft" type="button" data-test-id="notes-draft"
        class="absolute start-0.5 top-9 flex h-[1.625rem] items-center gap-1.5 rounded-lg border border-border bg-panel px-2 text-2xs font-medium text-surface shadow-xs hover:bg-hover [textarea:focus~&]:hidden"
        @click="stageAction('speaker-draft')">
        <icon-lucide-sparkles class="size-3.5 text-[#e95518]"/>{{outline.firstDraft}}
      </button>
      <div v-if="editable" data-notes-tools>
        <IconButton
          data-test-id="notes-format"
          :label="labels.format"
          :active="tools"
          toggle
          :class="styles.trigger()"
          @mousedown.prevent
          @click="toggle"
          ><icon-lucide-baseline class="size-3.5"
        /></IconButton>
        <SpeakerNoteToolbar v-if="tools" :active="active" @apply="apply" />
      </div>
    </template>
    <p v-else :class="styles.empty()">{{ messages.notesPickSlide }}</p>
  </section>
</template>

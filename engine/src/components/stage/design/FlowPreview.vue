<script setup lang="ts">
import { nextTick, onBeforeUnmount, onDeactivated, onMounted, ref, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { preview, saveFlow } from '@/app/editor/design/preview'
import { PrototypeLimitError } from '@/app/editor/slides/prototype/plan'
import mountPrototype, { type PrototypePlayer } from '@/app/editor/slides/prototype/runtime.js'
import type { Snapshot } from '@/app/editor/slides/prototype/snapshot'
import '@/app/editor/slides/prototype/runtime.css'
import { ownStageCommands, stageError } from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import { AppDialog } from '@/components/ui/dialog'

const { start, save } = defineProps<{ start: string; save: boolean }>()
const emit = defineEmits<{ close: [] }>()
const store = useEditorStore()
const t = useMessages('stage')
const alive = new AbortController()
const urls = new Map<string, string>()
const holder = useTemplateRef('holder')
const open = ref(true)
const ready = ref(false)
const failed = ref('')
const embedded = useMessages('embedded')
let snapshot: Snapshot | undefined
let player: PrototypePlayer | undefined

async function download() {
  if (snapshot)
    try {
      await saveFlow(snapshot, store.state.documentName)
    } catch (error) {
      stageError(error)
    }
}
ownStageCommands((command) => {
  if (command === 'close' || command === 'present') {
    emit('close')
    return true
  }
  if (command === 'export-flow') void download()
  return !command.startsWith('theme-')
})
onMounted(async () => {
  try {
    snapshot = await preview(store, start, alive.signal)
    await nextTick()
    if (!holder.value || alive.signal.aborted) return
    const { assets, data } = snapshot
    player = mountPrototype(holder.value, data, (hash) => {
      const old = urls.get(hash)
      if (old) return old
      const bytes = assets.get(hash)
      if (!bytes) throw new Error('Missing snapshot')
      const url = URL.createObjectURL(new Blob([bytes.slice()], { type: 'image/png' }))
      urls.set(hash, url)
      return url
    })
    player.show(true)
    holder.value.focus()
    ready.value = true
    if (save) await download()
  } catch (error) {
    if (alive.signal.aborted) return
    failed.value = error instanceof PrototypeLimitError ? embedded.value.limited : t.value.flowError
    if (!(error instanceof PrototypeLimitError)) stageError(error)
  }
})
onDeactivated(() => emit('close'))
onBeforeUnmount(() => {
  alive.abort()
  player?.remove()
  for (const url of urls.values()) URL.revokeObjectURL(url)
})
</script>
<template>
  <AppDialog
    v-model:open="open"
    :heading="t.flowPreview"
    :close-label="t.flowClosePreview"
    size="screen"
    height="screen"
    :ui="{ heading: 'me-auto', body: 'relative p-0 bg-[#19191b]' }"
    @update:open="!$event && emit('close')"
  >
    <template #header-actions>
      <IconButton
        data-test-id="design-export"
        :label="t.flowExport"
        :disabled="!ready"
        @click="download"
        ><icon-lucide-download class="size-4"
      /></IconButton>
    </template>
    <div ref="holder" data-test-id="design-preview" class="absolute inset-3 outline-none" />
    <p v-if="!ready" class="absolute inset-0 grid place-items-center text-xs text-white">
      {{ failed || t.flowLoad }}
    </p>
  </AppDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { activeEditing, showEditors } from '@/app/stage/editing'
import { stageHost } from '@/app/stage/host'
import { stageAction } from '@/app/stage/session'
import AudienceShareButton from '@/components/slides/audience/AudienceShareButton.vue'
import SlideExport from '@/components/slides/SlideExport.vue'
import { AppDialog } from '@/components/ui/dialog'
import Tip from '@/components/ui/overlay/Tip.vue'

const open = defineModel<boolean>('open', { default: false })
const store = useEditorStore()
const lan = useMessages('lanEditing')
const stage = useMessages('stage')
const check = useMessages('preflight')
const playback = useMessages('showTools')
const range = useMessages('slideRange')
const subset = ref(false)
const notes = ref(false)
watch(open, () => {
  notes.value = false
  subset.value = false
})
const options = computed(() => [
  { name: '.deck', command: 'save-as', description: stage.value.editableDeck, color: '#ff5c16' },
  {
    name: stage.value.interactiveHtml,
    command: 'offline',
    description: stage.value.offlineHtml,
    color: '#1C9377'
  },
  {
    name: 'MP4 · ' + playback.value.movie,
    command: 'movie',
    description: playback.value.movieHint,
    color: '#8162db'
  },
  { name: 'PDF', command: 'pdf', description: stage.value.staticPdf, color: '#ef4444' },
  {
    name: 'PowerPoint · .pptx',
    command: 'pptx',
    description: stage.value.editablePptx,
    color: '#d24726'
  },
  { name: 'PNG', command: 'png', description: stage.value.imageSequence, color: '#1485cf' }
])
function choose(command: string) {
  open.value = false
  void stageAction(command === 'offline' && notes.value ? 'offline-notes' : command)
}
</script>
<template>
  <AppDialog
    v-model:open="open"
    :size="subset ? 'md' : 'lg'"
    :heading="subset ? range.heading : stage.share + ' · ' + store.state.documentName"
    :ui="{ body: 'flex max-h-[76vh] flex-col gap-1 overflow-y-auto p-2' }"
  >
    <SlideExport v-if="subset" @back="subset = false" @done="open = false" />
    <template v-else>
      <div class="grid gap-1 min-[700px]:grid-cols-2">
        <button
          v-if="stageHost"
          type="button"
          data-test-id="editing-share"
          class="flex items-center gap-3 rounded-lg px-3 py-2 text-start hover:bg-hover"
          @click="
            open = false;
            showEditors()
          "
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#129675] text-white"
            ><icon-lucide-users class="size-4"
          /></span>
          <span class="flex-1"
            ><strong class="block text-xs font-medium text-surface">{{
              activeEditing ? lan.people : lan.title
            }}</strong>
            <span class="sr-only">{{ lan.hint }}</span>
          </span>
          <icon-lucide-chevron-right class="size-4 text-muted" data-direction="reading" />
        </button>
        <AudienceShareButton @close="open = false" />
        <button
          type="button"
          class="flex items-center gap-3 rounded-lg px-3 py-2 text-start hover:bg-hover"
          data-test-id="share-check"
          @click="choose('preflight')"
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#4d6590] text-white"
            ><icon-lucide-list-checks class="size-4"
          /></span>
          <span class="flex-1"
            ><strong class="block text-xs font-medium text-surface">{{ check.title }}</strong>
            <span class="sr-only">{{ check.hint }}</span>
          </span>
          <icon-lucide-chevron-right class="size-4 text-muted" data-direction="reading" />
        </button>
        <button
          type="button"
          class="flex items-center gap-3 rounded-lg px-3 py-2 text-start hover:bg-hover"
          data-test-id="share-range"
          @click="subset = true"
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#be581f] text-white"
            ><icon-lucide-gallery-horizontal class="size-4"
          /></span>
          <span class="flex-1"
            ><strong class="block text-xs font-medium text-surface">{{ range.select }}</strong>
            <span class="sr-only">{{ range.hint }} · PDF, PPTX, PNG</span>
          </span>
          <icon-lucide-chevron-right class="size-4 text-muted" data-direction="reading" />
        </button>
      </div>
      <p class="mx-3 mt-2 border-t border-border pt-3 pb-1 text-xs font-medium text-surface">
        {{ stage.exportCopy }}
      </p>
      <div class="grid gap-1 min-[700px]:grid-cols-2">
        <Tip v-for="option in options" :key="option.command" :label="option.description">
          <button
            type="button"
            :data-deck-export="option.command"
            class="flex items-center gap-3 rounded-lg px-3 py-2 text-start hover:bg-hover"
            @click="choose(option.command)"
          >
            <span
              class="flex size-7 shrink-0 items-center justify-center rounded-lg text-white"
              :style="{ backgroundColor: option.color }"
            >
              <icon-lucide-gallery-horizontal-end
                v-if="option.command === 'save-as'"
                class="size-4"
              />
              <icon-lucide-monitor-play v-else-if="option.command === 'offline'" class="size-4" />
              <icon-lucide-film v-else-if="option.command === 'movie'" class="size-4" />
              <icon-lucide-image v-else-if="option.command === 'png'" class="size-4" />
              <icon-lucide-file-text v-else-if="option.command === 'pdf'" class="size-4" />
              <icon-lucide-presentation v-else class="size-4" />
            </span>
            <span class="flex-1"
              ><strong class="block text-xs font-medium text-surface">{{ option.name }}</strong>
              <span class="sr-only">{{ option.description }}</span>
            </span>
            <icon-lucide-download class="size-4 text-muted" /></button
        ></Tip>
      </div>
      <label class="mx-3 flex items-center gap-2 py-1 text-2xs text-muted"
        ><input
          v-model="notes"
          type="checkbox"
          class="accent-[#ff5c16]"
          data-test-id="html-notes"
        />{{ stage.includePrivate }}</label
      >
    </template>
  </AppDialog>
</template>

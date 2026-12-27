<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { showAudienceOptions } from '@/app/editor/slides/audience/launch'
import { stageHost } from '@/app/stage/host'

const emit = defineEmits<{ close: [] }>()
const store = useEditorStore()
const labels = useMessages('audience')
function present() {
  if (showAudienceOptions(store)) emit('close')
}
</script>
<template>
  <button
    v-if="stageHost?.audienceStart"
    type="button"
    data-test-id="audience-share"
    class="flex items-center gap-3 rounded-lg px-3 py-2 text-start hover:bg-hover"
    @click="present"
  >
    <span
      class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#6653dc] text-white"
      ><icon-lucide-radio class="size-4"
    /></span>
    <span class="flex-1"
      ><strong class="block text-xs font-medium text-surface">{{ labels.title }}</strong>
      <span class="sr-only">{{ labels.hint }}</span></span
    >
    <icon-lucide-chevron-right data-direction="reading" class="size-4 text-muted" />
  </button>
</template>

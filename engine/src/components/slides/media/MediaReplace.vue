<script setup lang="ts">
import { useFileDialog } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { replaceSlideMedia } from '@/app/editor/slides/media/actions'
import { BACKGROUND_MEDIA_ACCEPT, MEDIA_ACCEPT, mediaType } from '@/app/editor/slides/media/files'
import { toast } from '@/app/shell/ui'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import theme from '@/theme/slides/media'

const { id, disabled, background, compact } = defineProps<{
  id: string
  disabled?: boolean
  background?: boolean
  compact?: boolean
}>()
const store = useEditorStore()
const labels = useMessages('media')
const styles = tv(theme)()
const busy = ref(false)
const dragging = ref(false)
const dialog = useFileDialog({
  accept: background ? BACKGROUND_MEDIA_ACCEPT : MEDIA_ACCEPT,
  reset: true,
  multiple: false
})
async function replace(files: FileList | null) {
  dragging.value = false
  if (disabled || busy.value || !files?.length) return
  const file = files[0]
  if (files.length !== 1 || (!background && !mediaType(file))) {
    toast.error(labels.value.unsupportedClip)
    return
  }
  busy.value = true
  try {
    await replaceSlideMedia(store, id, file)
  } catch {
    toast.error(labels.value.unsupportedClip)
  } finally {
    busy.value = false
  }
}
dialog.onChange(replace)
</script>
<template>
  <div
    :class="styles.replace()"
    :data-drag="dragging"
    role="group"
    :aria-label="labels.fileHint"
    data-test-id="media-replace"
    @dragover.prevent.stop="dragging = true"
    @dragleave.prevent.stop="dragging = false"
    @drop.prevent.stop="replace($event.dataTransfer?.files ?? null)"
  >
    <IconButton
      v-if="compact"
      :class="styles.action()"
      :disabled="disabled || busy"
      :label="labels.replaceMedia"
      @click="dialog.open()"
    >
      <icon-lucide-loader-circle v-if="busy" class="size-3.5 motion-safe:animate-spin" />
      <icon-lucide-replace v-else class="size-3.5" />
    </IconButton>
    <AppButton
      v-else
      class="w-full"
      size="xs"
      variant="outline"
      :loading="busy"
      :disabled="disabled"
      @click="dialog.open()"
    >
      <template #leading><icon-lucide-replace class="size-3.5" /></template>
      {{ labels.replaceMedia }}
    </AppButton>
  </div>
</template>

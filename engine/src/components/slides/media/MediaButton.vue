<script setup lang="ts">
import { useFileDialog } from '@vueuse/core'
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { placeFiles, placeMediaFiles } from '@/app/document/io/place'
import { useEditorStore } from '@/app/editor/active-store'
import { canEditMedia, mediaSlide } from '@/app/editor/slides/media/actions'
import { BACKGROUND_MEDIA_ACCEPT, MEDIA_ACCEPT } from '@/app/editor/slides/media/files'
import IconButton from '@/components/ui/button/IconButton.vue'

const store = useEditorStore()
const labels = useMessages('stage')
const busy = ref(false)
const editable = useSceneComputed(() => canEditMedia(store, mediaSlide(store)))
const dialog = useFileDialog({
  accept: BACKGROUND_MEDIA_ACCEPT + ',' + MEDIA_ACCEPT + ',.svg',
  multiple: true,
  reset: true
})
dialog.onChange(async (files) => {
  if (!files?.length) return
  busy.value = true
  try {
    const all = Array.from(files)
    const svgs = all.filter((file) => /\.svg$/i.test(file.name))
    await placeMediaFiles(
      store,
      all.filter((file) => !svgs.includes(file))
    )
    const slide = mediaSlide(store)
    if (slide && svgs.length) {
      const pos = store.graph.getAbsolutePosition(slide.id)
      await placeFiles(store, svgs, { x: pos.x + slide.width / 2, y: pos.y + slide.height / 2 })
    }
  } finally {
    busy.value = false
  }
})
</script>

<template>
  <IconButton
    :label="labels.picture"
    :disabled="busy || !editable"
    data-test-id="deck-media"
    @click="dialog.open()"
  >
    <icon-lucide-loader-circle v-if="busy" class="size-4.5 motion-safe:animate-spin" />
    <icon-lucide-image v-else class="size-4.5" />
  </IconButton>
</template>

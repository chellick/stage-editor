<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { canEditMedia, changePlayback } from '@/app/editor/slides/media/actions'
import { trimChange, type ClipTrack, type MediaControls } from '@/app/editor/slides/media/playback'
import IconButton from '@/components/ui/button/IconButton.vue'
import theme from '@/theme/slides/media'

import MediaReplace from './MediaReplace.vue'
import MediaTrim from './MediaTrim.vue'

const { track, preview } = defineProps<{ track: ClipTrack; preview: MediaControls }>()
const store = useEditorStore()
const labels = useMessages('media')
const styles = tv(theme)()
const editable = useSceneComputed(() => canEditMedia(store, store.graph.getNode(track.id)))
const trimming = ref(false)
function trim(field: 'start' | 'end', value: number) {
  changePlayback(store, track.id, trimChange(track.settings, preview.duration, field, value))
}
</script>

<template>
  <div
    v-if="editable"
    data-picker-content
    data-test-id="media-quick"
    @click.stop
    @pointerdown.stop
    @keydown.esc.stop="trimming = false"
  >
    <div :class="styles.quickTools()" :data-active="trimming">
      <IconButton
        :label="labels.trim"
        :class="styles.action()"
        :disabled="!preview.ready"
        :active="trimming"
        @click="trimming = !trimming"
      >
        <icon-lucide-scissors class="size-3.5" />
      </IconButton>
      <IconButton
        v-if="track.settings.kind === 'video'"
        :label="labels.crop"
        :class="styles.action()"
        :disabled="!preview.ready"
        @click="preview.crop"
      >
        <icon-lucide-crop class="size-3.5" />
      </IconButton>
      <MediaReplace :id="track.id" compact />
    </div>
    <div v-if="trimming" :class="styles.quickTrim()">
      <MediaTrim :media="track.settings" :preview="preview" editable @commit="trim" />
    </div>
  </div>
</template>

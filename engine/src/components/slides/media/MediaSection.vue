<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, watch } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import { videoAssetKey } from '@open-pencil/scene-graph/images'
import type { SlideMedia } from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { canEditMedia, changePlayback } from '@/app/editor/slides/media/actions'
import { formatTime } from '@/app/editor/slides/media/files'
import { mediaControls, playbackRange, trimChange } from '@/app/editor/slides/media/playback'
import NumberField from '@/components/inputs/NumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'
import theme from '@/theme/slides/media'

import MediaReplace from './MediaReplace.vue'
import MediaToBackground from './MediaToBackground.vue'
import MediaTrim from './MediaTrim.vue'

const { media, node } = defineProps<{ node: SceneNode; media: SlideMedia }>()
const store = useEditorStore()
const labels = useMessages('media')
const styles = tv(theme)()
const inspector = mediaControls(store)
const preview = computed(() => (inspector.value?.id === node.id ? inspector.value : null))
const missing = useSceneComputed(() => !store.graph.images.has(videoAssetKey(media.hash)))
const editable = useSceneComputed(() => canEditMedia(store, node))
const error = ref(false)
const range = computed(() => playbackRange(media, preview.value?.duration ?? 0))
const volume = ref(media.volume)
const speedOptions = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4].map((rate) => ({
  value: rate,
  label: rate + '×'
}))
const startOptions = computed(() => [
  { value: 'click', label: labels.value.clickToPlay, disabled: !editable.value },
  { value: 'auto', label: labels.value.autoplay, disabled: !editable.value }
])
const fitOptions = computed(() => [
  { value: 'FILL', label: labels.value.fill, disabled: !editable.value },
  { value: 'FIT', label: labels.value.fit, disabled: !editable.value }
])
const fit = computed(
  () => node.fills.find((fill) => fill.videoHash === media.hash)?.imageScaleMode ?? 'FILL'
)
const mode = computed(() => (media.autoplay ? 'auto' : 'click'))
const selectedId = node.id
watch(
  () => media.volume,
  (value) => {
    volume.value = value
  }
)

function setPlayback(changes: Partial<SlideMedia>) {
  changePlayback(store, selectedId, changes)
}
function trim(field: 'start' | 'end', value: number) {
  setPlayback(trimChange(media, range.value.duration, field, value))
}
function scrub(event: Event) {
  if (event.target instanceof HTMLInputElement) preview.value?.seek(event.target.valueAsNumber)
}
function adjustVolume(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return
  volume.value = event.target.valueAsNumber
  if (event.type === 'change') setPlayback({ volume: volume.value, muted: volume.value === 0 })
}
async function setPoster() {
  error.value = false
  const player = preview.value
  try {
    const poster = await player?.poster()
    if (poster && preview.value === player) changePlayback(store, selectedId, {}, undefined, poster)
  } catch {
    error.value = true
  }
}
</script>

<template>
  <PanelSection :label="media.kind === 'video' ? labels.video : labels.audio" data-property="media">
    <template #actions>
      <IconButton
        v-if="media.kind === 'video' && preview"
        :disabled="!editable || !preview.ready"
        :label="labels.crop"
        :active="preview.cropping || fit === 'CROP'"
        data-test-id="media-crop-open"
        @click="preview.crop"
      >
        <icon-lucide-crop class="size-3.5" />
      </IconButton>
      <IconButton
        v-if="media.kind === 'video' && preview"
        :disabled="!editable || !preview.ready"
        :label="labels.poster"
        @click="setPoster"
        ><icon-lucide-camera class="size-3.5"
      /></IconButton>
      <IconButton
        :disabled="!editable || (!media.start && !media.end)"
        :label="labels.resetTrim"
        @click="setPlayback({ start: 0, end: 0 })"
        ><icon-lucide-rotate-ccw class="size-3.5"
      /></IconButton>
    </template>
    <div :class="styles.group()">
      <AppAlert
        v-if="missing || preview?.failed || error"
        tone="warning"
        :heading="error ? labels.unsupportedClip : labels.missingClip"
      />
      <div v-if="preview && !preview.failed" :class="styles.row()" dir="ltr">
        <IconButton
          :label="preview.playing ? labels.pause : labels.play"
          :disabled="!preview.ready"
          @click="preview.toggle"
        >
          <icon-lucide-pause v-if="preview.playing" class="size-3.5 fill-current" />
          <icon-lucide-play v-else class="size-3.5 fill-current" />
        </IconButton>
        <input
          type="range"
          :aria-label="labels.seek"
          :class="styles.slider()"
          :disabled="!preview.ready"
          :value="preview.time"
          :min="range.start"
          :max="range.end"
          step="0.01"
          @input="scrub"
        />
        <span :class="styles.time()"
          >{{ formatTime(preview.time) }} / {{ formatTime(range.duration) }}</span
        >
      </div>
      <MediaTrim
        v-if="preview?.ready && range.duration > 0"
        :key="node.id + media.hash"
        :media="media"
        :preview="preview"
        :editable="editable"
        @commit="trim"
      />
      <div v-if="range.duration > 0" class="grid grid-cols-2 gap-2">
        <div
          v-for="field in ['start', 'end'] as const"
          :key="field"
          class="flex min-w-0 flex-col gap-1"
        >
          <span class="text-3xs text-muted">{{
            field === 'start' ? labels.trimStart : labels.trimEnd
          }}</span>
          <NumberField
            :model-value="Math.round(range[field] * 100) / 100"
            :aria-label="field === 'start' ? labels.trimStart : labels.trimEnd"
            :disabled="!editable"
            :data-trim="field"
            :step="0.01"
            :sensitivity="0.05"
            :min="field === 'start' ? 0 : range.start"
            :max="field === 'start' ? range.end : range.duration"
            :inherit-binding="false"
            :round="(value) => Math.round(value * 100) / 100"
            @commit="trim(field, $event)"
          />
        </div>
      </div>
      <SegmentedControl
        :model-value="mode"
        :options="startOptions"
        :label="labels.playback"
        @update:model-value="setPlayback({ autoplay: $event === 'auto' })"
      />
      <div :class="styles.row()">
        <SegmentedControl
          v-if="media.kind === 'video'"
          :model-value="fit"
          :options="fitOptions"
          :label="labels.fit"
          @update:model-value="
            changePlayback(store, selectedId, {}, $event === 'FIT' ? 'FIT' : 'FILL')
          "
        />
        <span v-else>{{ labels.speed }}</span>
        <AppSelect
          :label="labels.speed"
          :model-value="media.rate"
          :options="speedOptions"
          :disabled="!editable"
          @update:model-value="setPlayback({ rate: $event })"
        />
      </div>
      <div :class="styles.row()">
        <span>{{ labels.loop }}</span>
        <AppSwitch
          :label="labels.loop"
          :model-value="media.loop"
          :disabled="!editable"
          @update:model-value="setPlayback({ loop: $event })"
        />
      </div>
      <div :class="styles.row()">
        <span>{{ labels.controls }}</span>
        <AppSwitch
          :label="labels.controls"
          :model-value="media.controls"
          :disabled="!editable"
          @update:model-value="setPlayback({ controls: $event })"
        />
      </div>
      <div :class="styles.row()" dir="ltr">
        <IconButton
          :label="media.muted ? labels.unmute : labels.mute"
          :disabled="!editable"
          toggle
          :active="media.muted"
          @click="setPlayback({ muted: !media.muted, volume: media.volume || 1 })"
        >
          <icon-lucide-volume-x v-if="media.muted || !media.volume" class="size-4" />
          <icon-lucide-volume-2 v-else class="size-4" />
        </IconButton>
        <input
          type="range"
          :aria-label="labels.volume"
          :class="styles.slider()"
          :disabled="!editable"
          :value="volume"
          min="0"
          max="1"
          step="0.01"
          @input="adjustVolume"
          @change="adjustVolume"
        />
        <span :class="styles.value()">{{ Math.round(volume * 100) }}%</span>
      </div>
      <MediaToBackground v-if="media.kind === 'video'" :node="node" />
      <MediaReplace
        :key="node.id"
        :id="node.id"
        :disabled="!editable"
        :background="node.type === 'SLIDE'"
      />
    </div>
  </PanelSection>
</template>

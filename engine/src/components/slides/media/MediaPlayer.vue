<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { cropTransform, type Crop } from '@/app/editor/slides/media/crop'
import { formatTime } from '@/app/editor/slides/media/files'
import theme from '@/theme/slides/media'

import MediaCrop from './MediaCrop.vue'
import MediaQuickEdit from './MediaQuickEdit.vue'
import { useClipPlayer, type PlayerProps } from './useClipPlayer'

const { moving, ...props } = defineProps<PlayerProps>()
const labels = useMessages('media')
const element = useTemplateRef<HTMLMediaElement>('player')
const styles = tv(theme)()
const hovering = ref(false)
const { controls, blocked, muted, volume, fallback, started, range } = useClipPlayer(props, element)
const video = computed(() => props.track.settings.kind === 'video')
const draft = ref<Crop>()
watch(
  () => controls.cropping,
  () => {
    draft.value = undefined
  }
)
const source = computed(() => (element.value instanceof HTMLVideoElement ? element.value : null))
const framing = computed(() => {
  const transform = cropTransform(draft.value ?? props.track.crop, props.width, props.height)
  return transform ? { transform, transformOrigin: '0 0', objectFit: 'fill' as const } : undefined
})
const action = computed(() => (controls.playing ? labels.value.pause : labels.value.play))
const clickable = computed(
  () =>
    props.presenting &&
    (props.track.settings.controls || !props.track.settings.autoplay || blocked.value)
)
const strip = computed(
  () =>
    props.width >= 120 &&
    props.height >= 38 &&
    (props.presenting ? props.track.settings.controls : started.value)
)
const center = computed(
  () =>
    !controls.playing &&
    (props.presenting || !props.track.background) &&
    controls.ready &&
    !controls.failed &&
    (!props.presenting || (clickable.value && (!started.value || blocked.value || !strip.value))) &&
    (!strip.value || props.height >= 94)
)
function seek(event: Event) {
  if (event.target instanceof HTMLInputElement) controls.seek(event.target.valueAsNumber)
}
function adjustVolume(event: Event) {
  if (event.target instanceof HTMLInputElement) {
    volume.value = event.target.valueAsNumber
    muted.value = volume.value === 0
  }
}
</script>

<template>
  <div
    :class="styles.layer()"
    data-slot="media-control"
    :data-node-id="track.id"
    :data-playing="controls.playing"
    :data-fallback="fallback"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
  >
    <video
      v-if="video"
      ref="player"
      playsinline
      preload="auto"
      tabindex="-1"
      :aria-label="track.name"
      class="pointer-events-none absolute inset-0 size-full object-cover opacity-0 data-[fit=true]:object-contain data-[show=true]:opacity-100"
      :data-fit="track.fit"
      :data-show="(fallback && started) || controls.cropping"
      :style="framing"
    />
    <audio v-else ref="player" :aria-label="track.name" preload="auto" />
    <MediaCrop
      v-if="controls.cropping && source"
      :track="track"
      :source="source"
      :width="width"
      :height="height"
      @preview="draft = $event"
      @close="controls.crop"
    />
    <template v-else-if="!moving">
      <MediaQuickEdit
        v-if="
          !presenting && !track.background && !controls.playing && width >= 160 && height >= 126
        "
        :track="track"
        :preview="controls"
      />
      <button
        v-if="clickable && controls.ready && !controls.failed"
        type="button"
        :class="styles.screen()"
        :aria-label="labels.togglePlayback"
        @click="controls.toggle"
      />
      <button
        v-if="center"
        type="button"
        :class="styles.play()"
        :aria-label="labels.play"
        @click="controls.toggle"
      >
        <icon-lucide-play class="size-4 max-h-[60%] max-w-[60%] fill-current" />
      </button>
      <div
        v-if="strip && controls.ready && !controls.failed"
        :class="styles.controls()"
        :data-hide="presenting && controls.playing && !hovering"
        role="group"
        :aria-label="labels.playback"
      >
        <button
          type="button"
          :aria-label="action"
          :class="styles.action()"
          @click="controls.toggle"
        >
          <icon-lucide-pause v-if="controls.playing" class="size-3.5 fill-current" />
          <icon-lucide-play v-else class="size-3.5 fill-current" />
        </button>
        <span v-if="width >= 210" :class="styles.time()">{{
          formatTime(controls.time - range.start)
        }}</span>
        <input
          type="range"
          :aria-label="labels.seek"
          :class="styles.seek()"
          :value="controls.time"
          :min="range.start"
          :max="range.end"
          step="0.01"
          @input="seek"
        />
        <span v-if="width >= 270" :class="styles.time()">{{
          formatTime(range.end - range.start)
        }}</span>
        <button
          type="button"
          :aria-label="muted ? labels.unmute : labels.mute"
          :class="styles.action()"
          @click="muted = !muted"
        >
          <icon-lucide-volume-x v-if="muted || !volume" class="size-4" />
          <icon-lucide-volume-2 v-else class="size-4" />
        </button>
        <input
          v-if="width >= 380"
          type="range"
          :aria-label="labels.volume"
          :class="styles.volume()"
          :value="muted ? 0 : volume"
          min="0"
          max="1"
          step="0.01"
          @input="adjustVolume"
        />
      </div>
      <span
        v-if="controls.failed && presenting && track.settings.controls"
        :aria-label="labels.missingClip"
        class="absolute inset-s-2 top-2 rounded-md bg-black/70 p-1.5 text-white"
        ><icon-lucide-file-warning class="size-4"
      /></span>
    </template>
  </div>
</template>

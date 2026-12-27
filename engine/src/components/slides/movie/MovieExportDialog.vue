<script setup lang="ts">
import { useFileDialog } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'

import { isAbortError } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { movieDialog, exportMovie } from '@/app/editor/slides/movie'
import { moviePlan, type MovieOptions } from '@/app/editor/slides/movie/schedule'
import { rehearsalTime } from '@/app/editor/slides/rehearsal'
import NumberField from '@/components/inputs/NumberField.vue'
import { AppDialog } from '@/components/ui/dialog'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import theme from '@/theme/slides/movie'

const store = useEditorStore()
const labels = useMessages('showTools')
const common = useMessages('common')
const panels = useMessages('panels')
const ui = tv(theme)()
const request = shallowRef<AbortController | null>(null)
const busy = computed(() => !!request.value)
function cancel() {
  request.value?.abort()
}
const open = computed({
  get: () => {
    void store.state.sceneVersion
    return movieDialog(store).value
  },
  set: (value: boolean) => {
    if (!value) cancel()
    movieDialog(store).value = value
  }
})
const resolution = ref<MovieOptions['resolution']>(1920)
const fps = ref<MovieOptions['fps']>(30)
const hold = ref(5)
const audio = ref(false)
const narration = shallowRef<File>()
const progress = ref(0)
const error = ref('')
const sizes = ([960, 1280, 1920] as const).map((value) => ({ value, label: value + ' px' }))
const rates = ([24, 30] as const).map((value) => ({ value, label: value + ' fps' }))
const options = computed<MovieOptions>(() => ({
  resolution: resolution.value,
  fps: fps.value,
  hold: hold.value,
  audio: audio.value,
  narration: narration.value
}))
const plan = computed(() => {
  if (!open.value) return null
  void store.state.sceneVersion
  try {
    return moviePlan(store.graph, store.state.currentPageId, options.value)
  } catch {
    return null
  }
})
const picker = useFileDialog({
  accept: 'audio/*,.wav,.mp3,.m4a,.flac,.ogg',
  multiple: false,
  reset: true
})
picker.onChange((files) => {
  const file = files?.[0]
  if (file && open.value) narration.value = file
})
watch(open, (value) => {
  cancel()
  audio.value = false
  narration.value = undefined
  if (value) {
    progress.value = 0
    error.value = ''
  }
})
onBeforeUnmount(cancel)
onDeactivated(cancel)
async function save() {
  if (busy.value || !plan.value) return
  const controller = new AbortController()
  request.value = controller
  progress.value = 0
  error.value = ''
  try {
    await exportMovie(store, options.value, controller.signal, (n) => {
      progress.value = n
    })
    if (!controller.signal.aborted) open.value = false
  } catch (reason) {
    if (!controller.signal.aborted && !isAbortError(reason)) {
      error.value =
        reason instanceof DOMException && reason.name === 'NotSupportedError'
          ? common.value.unsupported
          : labels.value.movieFailure
    }
  } finally {
    request.value = null
  }
}
</script>
<template>
  <AppDialog
    v-model:open="open"
    :heading="labels.movie"
    :description="labels.movieHint"
    :ui="{ body: 'p-4', description: 'pt-1' }"
  >
    <fieldset :disabled="busy" :class="ui.fields()" data-test-id="movie-export">
      <div :class="ui.header()">
        <span :class="ui.icon()"><icon-lucide-film class="size-5" /></span>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-medium">MP4 · H.264{{ audio || narration ? ' + AAC' : '' }}</div>
          <div v-if="plan" :class="ui.sub()" data-test-id="movie-summary">
            {{ plan.format.width }} × {{ plan.format.height }} · {{ plan.format.fps }} fps ·
            {{ rehearsalTime(plan.seconds) }}
          </div>
        </div>
        <span v-if="busy" :class="ui.sub()">{{ Math.floor(progress * 100) }}%</span>
      </div>
      <progress
        v-if="busy"
        :max="1"
        :value="progress"
        :class="ui.track()"
        data-test-id="movie-progress"
      />
      <div :class="ui.line()">
        <span>{{ labels.longEdge }}</span>
        <div :class="ui.value()">
          <AppSelect
            v-model="resolution"
            :options="sizes"
            :label="labels.longEdge"
            data-property="movie-resolution"
          />
        </div>
      </div>
      <div :class="ui.line()">
        <span>{{ labels.frameRate }}</span>
        <div :class="ui.value()">
          <AppSelect
            v-model="fps"
            :options="rates"
            :label="labels.frameRate"
            data-property="movie-fps"
          />
        </div>
      </div>
      <div :class="ui.line()">
        <span>{{ labels.holdSlide }}</span>
        <div :class="ui.value()">
          <NumberField
            :model-value="hold"
            :min="0.1"
            :max="3600"
            :step="0.5"
            :sensitivity="0.1"
            suffix="s"
            :aria-label="labels.holdSlide"
            data-property="movie-seconds"
            @commit="hold = $event"
          >
            <template #icon><icon-lucide-clock class="size-3.5" /></template>
          </NumberField>
        </div>
      </div>
      <label :class="ui.check()">
        <input
          v-model="audio"
          type="checkbox"
          class="size-3.5 accent-[#ff5c16]"
          data-test-id="movie-audio"
        />{{ labels.clipSound }}
      </label>
      <div class="flex min-w-0 items-center gap-2">
        <button
          type="button"
          :class="ui.voice()"
          data-test-id="movie-narration"
          @click="picker.open()"
        >
          <icon-lucide-audio-lines class="size-3.5 shrink-0" />
          <span class="truncate">{{ narration?.name ?? labels.voiceover }}</span>
        </button>
        <button v-if="narration" type="button" :class="ui.minor()" @click="narration = undefined">
          {{ common.clear }}
        </button>
      </div>
      <p
        v-if="error || !plan"
        role="alert"
        class="text-xs text-[#ec4545]"
        data-test-id="movie-error"
      >
        {{ error || labels.movieFailure }}
      </p>
    </fieldset>
    <template #footer>
      <button type="button" :class="ui.minor()" data-test-id="movie-cancel" @click="open = false">
        {{ common.cancel }}
      </button>
      <button
        type="button"
        :class="ui.primary()"
        :disabled="busy || !plan"
        data-test-id="movie-save"
        @click="save"
      >
        {{ panels.export }}
      </button>
    </template>
  </AppDialog>
</template>

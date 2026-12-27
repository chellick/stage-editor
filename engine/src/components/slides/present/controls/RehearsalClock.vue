<script setup lang="ts">
import { useIntervalFn } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { rehearsalState, rehearsalTime } from '@/app/editor/slides/rehearsal'
import Tip from '@/components/ui/overlay/Tip.vue'
import theme from '@/theme/slides/rehearsal'

const store = useEditorStore()
const session = rehearsalState(store)
const labels = useMessages('showTools')
const slides = useMessages('slides')
const ui = tv(theme)()
const clock = () => performance.now() / 1000
const now = ref(clock())
useIntervalFn(() => {
  now.value = clock()
}, 100)
</script>
<template>
  <div
    v-if="session?.active"
    :class="ui.clock()"
    data-slot="show-control"
    data-test-id="rehearsal-clock"
  >
    <icon-lucide-timer class="size-4 shrink-0 text-[#ff8248]" />
    <span :class="ui.label()">{{ labels.rehearse }}</span>
    <Tip :label="slides.slide">
      <span :class="ui.time()" data-test-id="rehearsal-slide-time">{{
        rehearsalTime(session.elapsed(now))
      }}</span>
    </Tip>
    <span class="text-2xs text-white/65 tabular-nums"
      >/ {{ rehearsalTime(session.total(now)) }}</span
    >
    <Tip :label="labels.restartSlide">
      <button
        type="button"
        :class="ui.compact()"
        :aria-label="labels.restartSlide"
        data-test-id="rehearsal-retry"
        @click="session.retry"
      >
        <icon-lucide-rotate-ccw class="size-3.5" />
      </button>
    </Tip>
    <button
      type="button"
      :class="ui.finish()"
      data-test-id="rehearsal-finish"
      @click="store.stopPresenting()"
    >
      <icon-lucide-check class="size-3.5" />{{ labels.review }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { onClickOutside, useTimestamp } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef } from 'vue'

import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import { startTimer, toggleTimer, readTimer } from '@/app/editor/present/timer'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import theme from '@/theme/slides/presenter'

const { startedAt } = defineProps<{ startedAt: number }>()
const ui = tv(theme)()
const messages = useMessages('slides')
const labels = useMessages('showTools')
const media = useMessages('media')
const { locale } = useLocale()
const now = useTimestamp({ interval: 250 })
const formatter = computed(
  () => new Intl.DateTimeFormat(locale.value, { hour: 'numeric', minute: '2-digit' })
)
const state = ref(startTimer(startedAt))
const timer = computed(() => readTimer(state.value, now.value))
const open = ref(false)
const root = useTemplateRef('root')
const trigger = useTemplateRef('trigger')
const input = useTemplateRef('input')
const minutes = ref(10)
const title = computed(() =>
  state.value.until === null ? labels.value.stopwatch : labels.value.countdown
)
onClickOutside(root, () => {
  open.value = false
})
function dismiss() {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}
function restart() {
  state.value = startTimer(
    Date.now(),
    state.value.until === null ? undefined : state.value.until / 60
  )
}
function countdown() {
  if (!input.value?.reportValidity()) return
  state.value = startTimer(Date.now(), minutes.value)
  dismiss()
}
</script>
<template>
  <div ref="root" :class="ui.clock()" @keydown.esc="open && ($event.stopPropagation(), dismiss())">
    <span :class="ui.time()">{{ formatter.format(now) }}</span>
    <Tip :label="labels.timer"
      ><button
        ref="trigger"
        type="button"
        :class="ui.timer()"
        :data-expired="timer.expired"
        :aria-expanded="open"
        :aria-label="title + ' ' + timer.text"
        @click="open = !open"
      >
        <icon-lucide-timer class="size-3.5" />
        <span data-test-id="presenter-timer">{{ timer.text }}</span>
        <icon-lucide-chevron-down class="size-3.5" /></button
    ></Tip>
    <IconButton
      data-test-id="presenter-time-toggle"
      :label="state.frozen === null ? media.pause : media.play"
      @click="state = toggleTimer(state, Date.now())"
    >
      <icon-lucide-pause v-if="state.frozen === null" class="size-3.5" />
      <icon-lucide-play v-else class="size-3.5" />
    </IconButton>
    <IconButton :label="messages.restartTimer" @click="restart">
      <icon-lucide-timer-reset class="size-3.5" />
    </IconButton>
    <div
      v-if="open"
      :class="ui.options()"
      role="dialog"
      :aria-label="labels.timer"
      data-test-id="presenter-clock"
    >
      <header :class="ui.notesHeader()">
        <span class="flex-1 font-semibold">{{ labels.timer }}</span>
        <IconButton :label="labels.close" @click="dismiss"
          ><icon-lucide-x class="size-3.5"
        /></IconButton>
      </header>
      <button
        type="button"
        :class="ui.watch()"
        @click="
          state = startTimer(Date.now());
          dismiss()
        "
      >
        <icon-lucide-timer class="size-3.5" />{{ labels.stopwatch }}
      </button>
      <form class="flex flex-col gap-2" @submit.prevent="countdown">
        <label for="countdown" :class="ui.label()">{{ labels.countdown }}</label>
        <div class="flex items-center gap-2">
          <input
            id="countdown"
            ref="input"
            v-model.number="minutes"
            :class="ui.minutes()"
            type="number"
            min="1"
            max="1440"
            step="1"
            required
            :aria-label="labels.minutes"
          />
          <span class="flex-1">{{ labels.minutes }}</span>
          <button type="submit" :class="ui.start()">{{ labels.start }}</button>
        </div>
      </form>
    </div>
  </div>
</template>

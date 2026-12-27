<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import {
  interactions,
  questionSize,
  choiceSize,
  LIVE_COLORS,
  resetInteraction,
  revealResults,
  vote,
  type LiveData
} from '@/app/editor/slides/live'
import { useSlideThumbnails } from '@/app/editor/slides/thumbnails'

const { id, data } = defineProps<{ id: string; data: LiveData }>()
const store = useEditorStore()
const labels = useMessages('live')
const slides = useMessages('slides')
const results = interactions(store.graph)
const state = computed(() => results.get(id))
const counts = computed(() => state.value?.counts ?? [])
const total = computed(() => counts.value.reduce((acc, n) => acc + n, 0))
const visible = computed(() => state.value?.revealed ?? data.visible)
const page = ref(0)
const { urls, want } = useSlideThumbnails(store, { width: 1200 })
const target = computed(() => (data.kind === 'prototype' ? data.choices[page.value] : undefined))
watch(
  target,
  (id, prior) => {
    if (prior) want(prior, false)
    if (id) want(id, true)
  },
  { immediate: true }
)
function step(n: number) {
  page.value = (page.value + n + data.choices.length) % data.choices.length
}
function jump() {
  const show = store.state.presentation
  const index = target.value ? show?.slideIds.indexOf(target.value) : -1
  if (index !== undefined && index >= 0) store.presentSlide(index)
}
</script>
<template>
  <section
    data-slot="live-control"
    :data-interaction="data.kind"
    class="group pointer-events-auto absolute start-0 top-0 flex origin-top-left flex-col overflow-hidden rounded-[32px] bg-white text-[16px] text-[#181821] shadow-[inset_0_0_0_2px_#0001]"
    @pointerdown.stop
    @click.stop
    @contextmenu.prevent.stop
  >
    <div
      class="flex h-[28px] shrink-0 items-center justify-between text-[19px] font-semibold tracking-wider text-[#6b63ad] uppercase"
    >
      {{ labels[data.kind] }}
      <div v-if="data.kind !== 'prototype'" class="flex items-center gap-[20px]">
        <span>{{ labels.votes }} · {{ total }}</span>
        <button
          type="button"
          class="flex size-[32px] items-center justify-center rounded-full hover:bg-black/10"
          :aria-label="visible ? labels.hideResults : labels.showResults"
          @click="revealResults(store.graph, id, !visible)"
        >
          <icon-lucide-eye v-if="visible" class="size-[24px]" /><icon-lucide-eye-off
            v-else
            class="size-[24px]"
          />
        </button>
        <button
          type="button"
          class="flex size-[32px] items-center justify-center rounded-full hover:bg-black/10"
          :aria-label="labels.reset"
          @click="resetInteraction(store.graph, id)"
        >
          <icon-lucide-rotate-ccw class="size-[24px]" />
        </button>
      </div>
    </div>
    <h3
      class="flex h-[76px] shrink-0 items-center font-semibold leading-tight"
      :style="{ fontSize: questionSize(data.question) + 'px' }"
    >
      {{ data.question }}
    </h3>
    <template v-if="data.kind === 'prototype'">
      <button
        type="button"
        class="relative mt-[8px] flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[12px] bg-[#f1f1f3]"
        :aria-label="labels.open"
        @click="jump"
      >
        <img
          v-if="target && urls.has(target)"
          :src="urls.get(target)"
          alt=""
          class="h-full w-full object-contain"
        />
        <icon-lucide-loader-circle v-else class="size-[40px] motion-safe:animate-spin" />
      </button>
      <div
        class="mt-[8px] flex h-[44px] shrink-0 items-center justify-center gap-[24px] text-[20px]"
      >
        <button type="button" :aria-label="slides.previous" @click="step(-1)">
          <icon-lucide-chevron-left data-direction="reading" class="size-[32px]" />
        </button>
        {{ page + 1 }} / {{ data.choices.length }}
        <button type="button" :aria-label="slides.next" @click="step(1)">
          <icon-lucide-chevron-right data-direction="reading" class="size-[32px]" />
        </button>
      </div>
    </template>
    <template v-else>
      <div
        class="mt-[16px] flex min-h-0 gap-[16px]"
        :class="data.kind === 'poll' ? 'flex-col' : 'flex-row'"
      >
        <button
          v-for="(choice, i) in data.choices"
          :key="i"
          type="button"
          :data-live-choice="i"
          :aria-pressed="state?.choices.mac === i"
          class="relative flex min-w-0 shrink-0 items-center gap-[16px] overflow-hidden rounded-[14px] bg-[#f2f1f8] px-[20px] font-medium hover:brightness-95 active:scale-[0.98] aria-pressed:ring-[4px] aria-pressed:ring-[#7664d9]"
          :class="
            data.kind === 'poll'
              ? 'h-[88px] text-[28px]'
              : 'h-[104px] flex-1 justify-center text-[46px]'
          "
          @click="vote(store.graph, id, i)"
        >
          <span
            v-if="visible"
            class="absolute inset-y-0 start-0 opacity-20 transition-[width]"
            :style="{
              background: LIVE_COLORS[i % 8],
              width: ((counts[i] ?? 0) * 100) / Math.max(1, total) + '%'
            }"
          />
          <span
            v-if="data.kind === 'poll'"
            class="relative size-[28px] shrink-0 rounded-full"
            :style="{ background: LIVE_COLORS[i % 8] }"
          />
          <span
            class="relative line-clamp-2 text-start leading-tight wrap-anywhere"
            :style="{ fontSize: choiceSize(choice, data.kind !== 'poll') + 'px' }"
            >{{ choice }}</span
          >
          <span
            v-if="visible && total"
            :class="
              data.kind === 'poll'
                ? 'ms-auto text-[24px]'
                : 'absolute end-[8px] top-[4px] text-[18px]'
            "
            class="shrink-0 tabular-nums"
            >{{ counts[i] ?? 0 }}</span
          >
        </button>
      </div>
      <div
        v-if="data.kind === 'alignment'"
        class="mt-[8px] flex justify-between text-[22px] text-[#686877]"
      >
        <span>{{ labels.disagree }}</span><span>{{ labels.agree }}</span>
      </div>
    </template>
  </section>
</template>

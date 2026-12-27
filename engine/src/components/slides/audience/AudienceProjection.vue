<script setup lang="ts">
import './reactions.css'
import type { Engagement } from '@/app/editor/slides/audience/engagement'
import { glyphs } from '@/app/editor/slides/audience/engagement/schema'

const { engagement } = defineProps<{ engagement: Engagement }>()
</script>
<template>
  <div aria-hidden="true" class="pointer-events-none absolute inset-0 z-30 overflow-hidden">
    <div
      v-if="engagement.feature.value"
      data-test-id="audience-feature"
      dir="auto"
      class="absolute inset-x-0 bottom-24 mx-auto w-fit max-w-[72%] rounded-2xl bg-[#1f1f20]/95 px-6 py-4 text-center text-[clamp(1rem,2.1vw,2.25rem)] leading-tight font-medium break-words text-white shadow-xl backdrop-blur-md"
    >
      {{ engagement.feature.value }}
    </div>
    <div
      v-for="burst in engagement.bursts.value"
      :key="burst.number"
      class="stage-reaction"
      :style="{ right: 3 + ((burst.number * 19) % 17) + '%' }"
      :data-burst="burst.kind"
      @animationend="engagement.removeBurst(burst.number)"
    >
      {{ glyphs[burst.kind] }}
    </div>
  </div>
</template>

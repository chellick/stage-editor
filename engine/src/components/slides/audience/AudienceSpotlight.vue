<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import type { AudienceSettings } from '@/app/editor/slides/audience/engagement/schema'
import theme from '@/theme/slides/engagement'

const { grant } = defineProps<{ grant: NonNullable<AudienceSettings['spotlight']> }>()
const emit = defineEmits<{ revoke: [request: number] }>()
const labels = useMessages('engagement')
const ui = tv(theme)()
</script>
<template>
  <div
    data-test-id="spotlight-banner"
    :data-state="grant.accepted ? 'active' : 'waiting'"
    :class="ui.spotlight()"
  >
    <span
      :class="ui.avatar()"
      :style="{ backgroundColor: 'hsl(' + ((grant.guest * 137) % 360) + ' 54% 40%)' }"
      >{{ grant.guest }}</span
    >
    <div class="min-w-0 flex-1 space-y-0.5" role="status">
      <div class="font-semibold">{{ labels.guest }} {{ grant.guest }}</div>
      <div :class="ui.caption()">{{ grant.accepted ? labels.presenting : labels.waiting }}</div>
    </div>
    <button
      type="button"
      :class="ui.reclaim()"
      data-test-id="spotlight-revoke"
      @click="emit('revoke', grant.request)"
    >
      <icon-lucide-undo-2 v-if="grant.accepted" class="size-3.5 shrink-0" />
      <icon-lucide-x v-else class="size-3.5 shrink-0" />
      {{ grant.accepted ? labels.revoke : labels.cancelInvite }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { mediaProgress } from '@/app/editor/slides/media/ingest'
import IconButton from '@/components/ui/button/IconButton.vue'
import theme from '@/theme/slides/media'

const progress = mediaProgress(useEditorStore())
const common = useMessages('common')
const styles = tv(theme)()
</script>

<template>
  <div v-if="progress" :class="styles.progress()" data-test-id="media-transfer" dir="ltr">
    <icon-lucide-file-up class="size-4 shrink-0" />
    <div class="min-w-0 flex-1">
      <div class="mb-1 flex gap-2">
        <span class="min-w-0 flex-1 truncate">{{ progress.name }}</span>
        <span class="tabular-nums">{{ progress.percent }}%</span>
      </div>
      <div
        :class="styles.progressBar()"
        role="progressbar"
        :aria-label="progress.name"
        :aria-valuenow="progress.percent"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div :class="styles.progressFill()" :style="{ width: progress.percent + '%' }" />
      </div>
    </div>
    <IconButton :class="styles.action()" :label="common.cancel" @click="progress.cancel">
      <icon-lucide-x class="size-3.5" />
    </IconButton>
  </div>
</template>

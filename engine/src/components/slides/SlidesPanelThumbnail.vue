<script setup lang="ts">
import { useElementVisibility } from '@vueuse/core'
import { computed, onScopeDispose, useTemplateRef, watch } from 'vue'

const {
  url,
  width,
  height,
  prefetch = false
} = defineProps<{
  url?: string | (() => string | undefined)
  width: number
  height: number
  prefetch?: boolean
}>()
const emit = defineEmits<{ visible: [visible: boolean] }>()

const src = computed(() => (typeof url === 'function' ? url() : url))
const frame = useTemplateRef<HTMLElement>('frame')
// A virtual list already mounts only its viewport and a small lookahead.
const visible = useElementVisibility(computed(() => (prefetch ? null : frame.value)))
watch(
  () => prefetch || visible.value,
  (value) => emit('visible', value),
  { immediate: true }
)
onScopeDispose(() => emit('visible', false))
</script>

<template>
  <div ref="frame" :style="{ aspectRatio: `${width} / ${height}` }">
    <img v-if="src" :src="src" alt="" draggable="false" class="block size-full" />
    <slot />
  </div>
</template>

<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import NumberField from '@/components/inputs/NumberField.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import animateTheme from '@/theme/slides/animate'

const {
  seconds,
  label,
  name,
  delay = false
} = defineProps<{ seconds: number; label: string; name: string; delay?: boolean }>()
const emit = defineEmits<{ set: [seconds: number] }>()
const ui = tv(animateTheme)()
const value = ref<number | null>(null)
const milliseconds = computed(() => value.value ?? Number((seconds * 1000).toFixed(2)))
const easing = useMessages('variables/easing')
const tools = useMessages('showTools')
const options = computed(() =>
  name === 'animate-layer-duration'
    ? [easing.value.quick, tools.value.easy, easing.value.gentle].map((speed, i) => ({
        value: (i + 1) * 200,
        label: (i + 1) * 200 + 'ms (' + speed + ')'
      }))
    : (delay
        ? [0, 100, 200, 300, 500, 800, 1000, 1500, 2000, 3000, 5000, 10000]
        : [100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000]
      ).map((ms) => ({ value: ms, label: ms + 'ms' }))
)
function commit(ms: number) {
  value.value = null
  if (Number.isFinite(ms)) emit('set', Math.max(0, ms) / 1000)
}
</script>

<template>
  <div :class="ui.timeInput()">
    <NumberField
      :model-value="milliseconds"
      :min="0"
      :step="10"
      :ui="{ sizer: 'flex-1', gap: 'hidden' }"
      suffix="ms"
      :inherit-binding="false"
      :aria-label="label"
      :data-test-id="name"
      :data-property="name"
      @update:model-value="value = $event"
      @cancel="value = null"
      @commit="commit"
    >
      <template #icon
        ><icon-lucide-timer v-if="delay" class="size-3.5" /><icon-lucide-clock
          v-else
          class="size-3.5"
      /></template>
    </NumberField>
    <AppSelect
      :model-value="milliseconds"
      :options="options"
      :label="label"
      :data-property="name + '-presets'"
      @update:model-value="commit"
    >
      <template #trigger>
        <button type="button" :class="ui.timeOptions()">
          <icon-lucide-chevron-down class="size-3.5" />
        </button>
      </template>
    </AppSelect>
  </div>
</template>

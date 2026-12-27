<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import type { EasingCurve } from '@open-pencil/scene-graph'
import { easingPreset } from '@open-pencil/scene-graph/variables'
import type { MotionControl, MotionPatch } from '@open-pencil/vue/controls/motion'
import { useMessages } from '@open-pencil/vue/i18n'

import MotionFields from '@/components/inputs/MotionFields.vue'
import { useInlineSide } from '@/components/ui/direction/inline-side'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import EasingEditor from '@/components/variables/easing/EasingEditor.vue'
import {
  CURVE_PRESETS,
  SPRING_PRESETS,
  easingFieldName,
  listedCurve
} from '@/components/variables/easing/presets'
import { easingThumbnail } from '@/components/variables/easing/thumbnail'
import animateTheme from '@/theme/slides/animate'

import AnimateTime from './AnimateTime.vue'

const {
  motion,
  name,
  layer = false
} = defineProps<{ motion: MotionControl; name: string; layer?: boolean }>()
const emit = defineEmits<{
  set: [patch: MotionPatch]
  bind: [field: 'duration' | 'easing', variableId: string | null]
}>()
const ui = tv(animateTheme)()
const messages = useMessages('slides')
const easing = useMessages('variables/easing')
const advanced = ref(false)
const popover = usePopoverUI({ content: 'p-0' })
const side = useInlineSide('start')
const curve = computed({
  get: () => listedCurve(motion.easing),
  set: (value: EasingCurve) => emit('set', { easing: easingPreset(value) })
})
const groups = computed(() =>
  [CURVE_PRESETS.slice(1, 2), CURVE_PRESETS.slice(2, 5), SPRING_PRESETS.slice(0, 4)].map(
    (presets) => ({
      options: presets.map(({ curve, message }) => ({ value: curve, label: easing.value[message] }))
    })
  )
)
const bound = computed(
  () =>
    !!(
      motion.timingVariables.length ||
      motion.easingVariables.length ||
      motion.durationVariable ||
      motion.easingVariable
    )
)
</script>
<template>
  <div v-if="bound" :class="ui.row()">
    <span :class="ui.fieldLabel()">{{ messages.durationAndEasing }}</span>
    <div class="flex min-w-0 flex-col gap-3">
      <MotionFields
        :motion="motion"
        :duration-label="messages.duration"
        :easing-label="messages.easing"
        :name="name"
        @set="emit('set', $event)"
        @bind="(field, id) => emit('bind', field, id)"
      />
    </div>
  </div>
  <template v-else>
    <div v-if="layer" :class="ui.row()">
      <span :class="ui.fieldLabel()">{{ messages.duration }}</span>
      <AnimateTime
        :seconds="motion.duration"
        :label="messages.duration"
        :name="name + '-duration'"
        @set="emit('set', { duration: $event })"
      />
    </div>
    <slot />
    <div :class="ui.row()">
      <span :class="ui.fieldLabel()">{{ messages.easing }}</span>
      <div :class="ui.easingInput()">
        <AppPopoverRoot v-model:open="advanced">
          <PopoverTrigger :aria-label="easing.editEasing" :class="ui.easingEdit()">
            <component :is="easingThumbnail(motion.easing)" class="size-3.5" />
          </PopoverTrigger>
          <PopoverPortal>
            <PopoverContent :class="popover.content" :side="side" align="start" :side-offset="8">
              <EasingEditor
                :easing="motion.easing"
                @update="emit('set', { easing: $event })"
                @close="advanced = false"
              />
            </PopoverContent>
          </PopoverPortal>
        </AppPopoverRoot>
        <AppSelect
          v-model="curve"
          :groups="groups"
          :display-label="easingFieldName(motion.easing, easing)"
          :label="messages.easing"
          :data-test-id="name + '-easing'"
          :ui="{ trigger: 'ps-6' }"
        />
      </div>
    </div>
    <div v-if="!layer" :class="ui.row()">
      <span :class="ui.fieldLabel()">{{ messages.duration }}</span>
      <AnimateTime
        :seconds="motion.duration"
        :label="messages.duration"
        :name="name + '-duration'"
        @set="emit('set', { duration: $event })"
      />
    </div>
  </template>
  <slot v-if="bound" />
</template>

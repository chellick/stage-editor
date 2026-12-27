<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import {
  layerAnimationDirection,
  layerAnimationStyle,
  type LayerAnimation,
  type MotionDirection
} from '@open-pencil/scene-graph/slides'
import { bindMotion, motionControl, setMotion } from '@open-pencil/vue/controls/motion'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import animateTheme from '@/theme/slides/animate'

import AnimateDirection from './AnimateDirection.vue'
import AnimateMotion from './AnimateMotion.vue'
import AnimateTime from './AnimateTime.vue'

const { layerId, animation, first } = defineProps<{
  layerId: string
  animation: LayerAnimation
  first: boolean
}>()

const store = useEditorStore()
const messages = useMessages('slides')
const labels = useMessages('media')
const tools = useMessages('showTools')
const ui = tv(animateTheme)()
const motion = computed(() => motionControl(store.graph, animation))
function edit(change: (current: LayerAnimation) => LayerAnimation) {
  store.setLayerAnimations([layerId], change)
}

const direction = computed(() => layerAnimationDirection(animation.style))
const styleOptions = computed(() => [
  {
    options: [
      { value: layerAnimationStyle('UP'), label: tools.value.slideUp },
      { value: layerAnimationStyle('DOWN'), label: tools.value.slideDown },
      { value: layerAnimationStyle('LEFT'), label: tools.value.slideLeft },
      { value: layerAnimationStyle('RIGHT'), label: tools.value.slideRight },
      { value: 'FADE' as const, label: messages.value.fade }
    ]
  },
  {
    options: [
      { value: 'ZOOM' as const, label: labels.value.zoomEffect },
      { value: 'SPIN' as const, label: labels.value.spinEffect }
    ]
  }
])
const style = computed({
  get: () => animation.style,
  set: (value: LayerAnimation['style']) => edit((current) => ({ ...current, style: value }))
})
function setDirection(next: MotionDirection) {
  edit((current) => ({ ...current, style: layerAnimationStyle(next) }))
}

const triggerOptions = computed(() =>
  [
    { value: 'ON_CLICK', label: messages.value.onClick },
    { value: 'AFTER_PREVIOUS', label: messages.value.afterPrevious },
    { value: 'WITH_PREVIOUS', label: labels.value.withPrevious }
  ].filter((option) => !first || option.value === 'ON_CLICK' || option.value === animation.trigger)
)
const trigger = computed({
  get: () => animation.trigger,
  set: (value: string) =>
    edit((current) => ({
      ...current,
      trigger: value === 'AFTER_PREVIOUS' || value === 'WITH_PREVIOUS' ? value : 'ON_CLICK'
    }))
})
const phaseOptions = computed(() => [
  { value: 'IN', label: messages.value.phaseIn },
  { value: 'OUT', label: messages.value.phaseOut }
])
const phase = computed({
  get: () => animation.phase,
  set: (value: string) => edit((current) => ({ ...current, phase: value === 'OUT' ? 'OUT' : 'IN' }))
})
</script>
<template>
  <div :class="ui.fold()" data-slot="animation-settings">
    <div :class="ui.row()">
      <span :class="ui.fieldLabel()">{{ messages.transitionStyle }}</span>
      <AppSelect
        v-model="style"
        :label="messages.transitionStyle"
        :groups="styleOptions"
        data-property="animate-layer-style"
      />
    </div>
    <AnimateMotion
      :motion="motion"
      name="animate-layer"
      layer
      @set="(patch) => edit((current) => setMotion(current, patch))"
      @bind="(field, id) => edit((current) => bindMotion(store.graph, current, field, id))"
    >
      <div :class="ui.row()">
        <span :class="ui.fieldLabel()">{{ messages.timing }}</span>
        <AppSelect
          v-model="trigger"
          :label="messages.timing"
          :options="triggerOptions"
          data-property="animate-layer-trigger"
        />
      </div>
      <div :class="ui.row()">
        <span :class="ui.fieldLabel()">{{ messages.phase }}</span>
        <SegmentedControl v-model="phase" :options="phaseOptions" :label="messages.phase" />
      </div>
      <div v-if="direction" :class="ui.row()">
        <span :class="ui.fieldLabel()">{{ messages.direction }}</span>
        <AnimateDirection
          :direction="direction"
          name="animate-layer-direction"
          @update="setDirection"
        />
      </div>
    </AnimateMotion>
    <div :class="ui.row()">
      <span :class="ui.fieldLabel()">{{ messages.delay }}</span>
      <AnimateTime
        :seconds="animation.delay ?? 0"
        :label="messages.delay"
        name="animate-layer-delay"
        delay
        @set="(delay) => edit((current) => ({ ...current, delay }))"
      />
    </div>
  </div>
</template>

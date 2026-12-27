<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, watch } from 'vue'

import {
  SLIDE_TRANSITION_KINDS,
  slideRows,
  resolveSlideTransition,
  transitionDirection,
  transitionKind,
  transitionStyle,
  type MotionDirection,
  type SlideTransition,
  type SlideTransitionKind
} from '@open-pencil/scene-graph/slides'
import { bindMotion, motionControl, setMotion } from '@open-pencil/vue/controls/motion'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import animateTheme from '@/theme/slides/animate'

import AnimateDirection from './AnimateDirection.vue'
import AnimateMotion from './AnimateMotion.vue'
import AnimateTime from './AnimateTime.vue'
import TransitionPreview from './TransitionPreview.vue'

/** How the slides move on to the next one: the first slide's transition, set on all of them. */
const { slideIds, transition } = defineProps<{
  slideIds: readonly string[]
  transition: SlideTransition | null
}>()

const store = useEditorStore()
const messages = useMessages('slides')
const tools = useMessages('showTools')
const ui = tv(animateTheme)()
const expanded = ref(!!transition)
const revision = ref(0)
watch(
  () => slideIds[0],
  () => {
    expanded.value = !!transition
    revision.value = 0
  }
)
function clear() {
  store.setSlideTransition(slideIds, null)
  expanded.value = false
}
function apply() {
  const page = store.state.currentPageId
  store.setSlideTransition(
    slideRows(store.graph, page)
      .flat()
      .map((slide) => slide.id),
    transition
  )
}
const duration = computed(() => {
  if (!transition || transition.style === 'NONE') return 0
  const slide = store.graph.getNode(slideIds[0])
  const seconds = slide && resolveSlideTransition(store.graph, slide)?.duration
  return Number((seconds ?? transition.duration).toFixed(3))
})

const motion = computed(() => (transition ? motionControl(store.graph, transition) : null))

function edit(change: (current: SlideTransition) => SlideTransition) {
  store.setSlideTransition(slideIds, change)
}

const kindLabels = computed<Record<SlideTransitionKind, string>>(() => ({
  NONE: messages.value.kindNone,
  SMART_ANIMATE: messages.value.kindSmartAnimate,
  DISSOLVE: messages.value.kindDissolve,
  PUSH: messages.value.kindPush,
  SLIDE_IN: messages.value.kindSlideIn,
  SLIDE_OUT: messages.value.kindSlideOut,
  MOVE_IN: messages.value.kindMoveIn,
  MOVE_OUT: messages.value.kindMoveOut
}))
const kindOptions = computed(() =>
  [SLIDE_TRANSITION_KINDS.slice(0, 1), SLIDE_TRANSITION_KINDS.slice(1)].map((kinds) => ({
    options: kinds.map((kind) => ({ value: kind, label: kindLabels.value[kind] }))
  }))
)
const kind = computed({
  get: () => (transition ? transitionKind(transition.style) : 'NONE'),
  set: (next: SlideTransitionKind) => {
    if (next === 'NONE') {
      store.setSlideTransition(slideIds, null)
      return
    }
    revision.value++
    edit((current) => ({
      ...current,
      style: transitionStyle(next, transitionDirection(current.style) ?? 'RIGHT')
    }))
  }
})
const direction = computed(() => (transition ? transitionDirection(transition.style) : null))
function setDirection(next: MotionDirection) {
  revision.value++
  edit((current) => ({ ...current, style: transitionStyle(transitionKind(current.style), next) }))
}

const timing = computed({
  get: () => transition?.timing.type ?? 'ON_CLICK',
  set: (type: string) =>
    edit((current) => ({
      ...current,
      timing: type === 'AFTER_DELAY' ? { type: 'AFTER_DELAY', delay: 0.8 } : { type: 'ON_CLICK' }
    }))
})
const timingOptions = computed(() => [
  { value: 'ON_CLICK', label: messages.value.onClick },
  { value: 'AFTER_DELAY', label: messages.value.afterDelay }
])

function setDelay(delay: number) {
  edit((current) => ({ ...current, timing: { type: 'AFTER_DELAY', delay } }))
}
</script>
<template>
  <section :class="ui.section()" data-test-id="animate-transition">
    <h3 :class="ui.heading()">{{ messages.slideTransition }}</h3>
    <div :class="ui.card()">
      <div :class="ui.summary()">
        <button
          type="button"
          :class="ui.disclosure()"
          :aria-label="[messages.slideTransition, kindLabels[kind], duration + 's'].join(', ')"
          :aria-expanded="expanded"
          v-test-id="transition ? 'animate-toggle-transition' : 'animate-add-transition'"
          @click="expanded = !expanded"
        >
          <icon-lucide-chevron-down v-if="expanded" class="size-3.5 shrink-0" />
          <icon-lucide-chevron-right data-direction="reading" v-else class="size-3.5 shrink-0" />
          <span :class="ui.mainLabel()">{{ kindLabels[kind] }}</span>
          <span :class="ui.seconds()">{{ duration }}s</span>
        </button>
        <IconButton
          v-if="transition"
          :label="messages.removeTransition"
          data-test-id="animate-remove-transition"
          @click="clear"
        >
          <icon-lucide-minus class="size-3.5" />
        </IconButton>
      </div>
      <div v-if="expanded" :class="ui.fold()">
        <div :class="ui.row()">
          <span :class="ui.fieldLabel()">{{ messages.transitionStyle }}</span>
          <AppSelect
            v-model="kind"
            :label="messages.transitionStyle"
            :groups="kindOptions"
            data-property="animate-transition-style"
          />
        </div>
        <template v-if="transition && motion">
          <div v-if="direction" :class="ui.row()">
            <span :class="ui.fieldLabel()">{{ messages.direction }}</span>
            <AnimateDirection
              :direction="direction"
              name="animate-transition-direction"
              @update="setDirection"
            />
          </div>
          <AnimateMotion
            v-if="kind !== 'NONE'"
            :motion="motion"
            name="animate-transition"
            @set="(patch) => edit((current) => setMotion(current, patch))"
            @bind="(field, id) => edit((current) => bindMotion(store.graph, current, field, id))"
          />
          <div :class="ui.separator()" />
          <div :class="ui.row()">
            <span :class="ui.fieldLabel()">{{ messages.timing }}</span>
            <AppSelect
              v-model="timing"
              :label="messages.timing"
              :options="timingOptions"
              data-property="animate-transition-timing"
            />
          </div>
          <div v-if="transition.timing.type === 'AFTER_DELAY'" :class="ui.row()">
            <span :class="ui.fieldLabel()">{{ messages.delay }}</span>
            <AnimateTime
              :seconds="transition.timing.delay"
              :label="messages.delay"
              name="animate-transition-delay"
              delay
              @set="setDelay"
            />
          </div>
          <TransitionPreview
            v-if="kind !== 'NONE' && slideIds.length === 1"
            :key="slideIds[0]"
            :slide-id="slideIds[0]"
            :smart="kind === 'SMART_ANIMATE'"
            :revision="revision"
          />
          <button type="button" :class="ui.apply()" data-test-id="animate-apply-all" @click="apply">
            {{ tools.applyDeck }}
          </button>
        </template>
      </div>
    </div>
  </section>
</template>

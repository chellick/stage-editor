<script setup lang="ts">
import { tv } from 'tailwind-variants'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  ref,
  useTemplateRef,
  watch,
  type ComponentPublicInstance
} from 'vue'

import {
  layerAnimationDirection,
  timedBuild,
  type LayerAnimation
} from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'
import { useFlatReorderDrag } from '@open-pencil/vue/shared/drag'

import { useEditorStore } from '@/app/editor/active-store'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import animateTheme from '@/theme/slides/animate'

import AnimateStepSettings from './AnimateStepSettings.vue'

export interface AnimatedStep {
  id: string
  name: string
  animation: LayerAnimation
}

/**
 * A slide's build as the Effects section lists effects: a row per animated layer in the order
 * they play, dragged to reorder, each opening its settings under it.
 */
const { slideId, steps, addable } = defineProps<{
  slideId: string
  steps: readonly AnimatedStep[]
  /** Selected layers on the slide that can animate and do not yet. */
  addable: readonly string[]
}>()

const store = useEditorStore()
const messages = useMessages('slides')
const ui = tv(animateTheme)()
const tools = useMessages('showTools')
function effect(animation: LayerAnimation) {
  const direction = layerAnimationDirection(animation.style)
  if (direction)
    return {
      UP: tools.value.slideUp,
      DOWN: tools.value.slideDown,
      LEFT: tools.value.slideLeft,
      RIGHT: tools.value.slideRight
    }[direction]
  if (animation.style === 'SPIN') return labels.value.spinEffect
  if (animation.style === 'ZOOM') return labels.value.zoomEffect
  return messages.value.fade
}

/** Whether this slide's build is playing on the canvas. */
const labels = useMessages('media')
const preview = computed(() =>
  store.state.buildPreview?.slideId === slideId ? store.state.buildPreview : null
)
const elapsed = computed(() => Math.round((preview.value?.elapsed ?? 0) * 1000))
const playing = computed(() => !!preview.value && !preview.value.paused)
const timeline = useSceneComputed(() => {
  let total = 0
  const byId = new Map<string, { start: number; seconds: number; click: number }>()
  let click = 0
  for (const step of timedBuild(store.graph, slideId)) {
    if (step.onClick) click++
    for (const layer of step.layers)
      byId.set(layer.id, { start: total + layer.start, seconds: layer.seconds, click })
    total += step.seconds
  }
  return { duration: Math.round(total * 1000), total, byId }
})
function timeRange(id: string) {
  const { byId, total } = timeline.value
  const slot = byId.get(id)
  if (!slot || !total) return
  return {
    marginInlineStart: (slot.start / total) * 100 + '%',
    width: (slot.seconds / total) * 100 + '%'
  }
}
function togglePreview() {
  const time = elapsed.value >= timeline.value.duration ? 0 : elapsed.value / 1000
  store.previewBuild(slideId, { elapsed: time, paused: playing.value })
}
function scrub(e: Event) {
  if (e.target instanceof HTMLInputElement)
    store.previewBuild(slideId, { elapsed: e.target.valueAsNumber / 1000, paused: true })
}
function stop() {
  if (preview.value) store.stopBuildPreview()
}
watch(
  () => slideId,
  () => store.stopBuildPreview()
)
watch(() => steps.map(({ id, animation }) => [id, animation]), stop)
onDeactivated(stop)
onBeforeUnmount(stop)

/** The step whose settings show; selecting an animated layer on the canvas opens its step. */
const expandedId = ref<string | null>(null)
const selectedId = computed(() => {
  const [only, ...rest] = store.state.selectedIds
  return rest.length === 0 ? only : undefined
})
// Immediately too, so a layer selected before the tab opened has its step open.
watch(
  () => steps.find((step) => step.id === selectedId.value)?.id,
  (id) => {
    if (id) expandedId.value = id
    else if (!steps.some((step) => step.id === expandedId.value)) expandedId.value = null
  },
  { immediate: true }
)

const list = useTemplateRef('list')

/**
 * ArrowUp and ArrowDown on a step's row move it earlier or later, as dragging it does. The row
 * moves in the page, which loses focus, so its button takes the focus back for the next press.
 */
async function onRowKey(event: KeyboardEvent, id: string, index: number) {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  const rtl = list.value && getComputedStyle(list.value).direction === 'rtl'
  if (event.key === 'ArrowUp' && index > 0)
    store.moveLayerAnimation(id, index - 1, index === 1 ? 'ON_CLICK' : undefined)
  else if (event.key === 'ArrowDown' && index < steps.length - 1)
    store.moveLayerAnimation(id, index + 1)
  else if (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft'))
    store.moveLayerAnimation(id, index, 'ON_CLICK')
  else if (index > 0 && event.key === (rtl ? 'ArrowLeft' : 'ArrowRight'))
    store.moveLayerAnimation(id, index, event.shiftKey ? 'WITH_PREVIOUS' : 'AFTER_PREVIOUS')
  else return
  await nextTick()
  list.value
    ?.querySelector<HTMLElement>(`[data-step-id="${id}"] [data-property="animate-step-select"]`)
    ?.focus()
}
function toggle(id: string) {
  expandedId.value = expandedId.value === id ? null : id
}

let origin = 0
let sign = 1
const intent = ref<LayerAnimation['trigger'] | undefined>()
function dragStart(e: DragEvent) {
  origin = e.clientX
  sign = list.value && getComputedStyle(list.value).direction === 'rtl' ? -1 : 1
  intent.value = undefined
}
function dragOver(e: DragEvent) {
  const shift = (e.clientX - origin) * sign
  intent.value =
    shift > 14
      ? (e.shiftKey
        ? 'WITH_PREVIOUS'
        : 'AFTER_PREVIOUS')
      : (shift < -14
        ? 'ON_CLICK'
        : undefined)
}
function place(id: string, target: string, side: 'before' | 'after', combine = false) {
  const from = steps.findIndex((s) => s.id === id)
  const to = steps.findIndex((s) => s.id === target)
  if (from === -1 || to === -1) return
  const index = to + (side === 'after' ? 1 : 0) - (from < to ? 1 : 0)
  const trigger = intent.value ?? (combine ? 'AFTER_PREVIOUS' : steps[from].animation.trigger)
  store.moveLayerAnimation(id, index, index ? trigger : 'ON_CLICK')
}
const reorder = useFlatReorderDrag({
  items: () => steps,
  // A step drags by its row; the settings it opens under it take their own drags.
  handle: '[data-slot="content"]',
  operations: () => ({ 'reorder-before': true, 'reorder-after': true, combine: true }),
  onPlace: place,
  onCombine: (id, target) => place(id, target, 'after', true)
})
function setupRow(element: Element | ComponentPublicInstance | null, id: string) {
  reorder.setupItem(element instanceof HTMLElement ? element : null, () => ({ id }))
}
function dropPosition(id: string) {
  if (reorder.instructionTargetId.value !== id || id === reorder.draggingId.value) return undefined
  return reorder.instruction.value?.operation === 'reorder-before' ? 'before' : 'after'
}

const nestedDrop = computed(() => {
  const id = reorder.draggingId.value
  const target = reorder.instructionTargetId.value
  if (!id || !target || (target === steps[0]?.id && dropPosition(target) === 'before')) return false
  if (intent.value) return intent.value !== 'ON_CLICK'
  return (
    reorder.instruction.value?.operation === 'combine' ||
    steps.find((step) => step.id === id)?.animation.trigger !== 'ON_CLICK'
  )
})
function summary(step: AnimatedStep) {
  return [step.name, effect(step.animation), seconds(step) + 's'].join(', ')
}
function seconds(step: AnimatedStep) {
  return Number((timeline.value.byId.get(step.id)?.seconds ?? step.animation.duration).toFixed(3))
}
</script>
<template>
  <section :class="ui.section()" data-test-id="animate-animations">
    <div :class="ui.heading()">
      <h3 class="min-w-0 flex-1 truncate">
        {{ tools.objectAnimations }}
      </h3>
      <IconButton
        v-if="preview"
        :label="messages.stopAnimations"
        data-test-id="animate-stop"
        @click="store.stopBuildPreview()"
      >
        <icon-lucide-square class="size-3.5" />
      </IconButton>
      <IconButton
        v-if="steps.length"
        :label="playing ? labels.pause : messages.playAnimations"
        :data-test-id="playing ? 'animate-pause' : 'animate-play'"
        @click="togglePreview"
      >
        <icon-lucide-pause v-if="playing" class="size-3.5 fill-current" />
        <icon-lucide-play v-else class="size-3.5" />
      </IconButton>
      <IconButton
        :label="messages.addAnimation"
        :disabled="!addable.length"
        data-test-id="animate-add-animation"
        @click="store.addLayerAnimations(addable)"
      >
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
    </div>
    <p v-if="!steps.length" :class="ui.empty()">{{ tools.motionHelp }}</p>
    <ol
      v-else
      ref="list"
      :class="ui.steps()"
      @dragstart.capture="dragStart"
      @dragover.capture="dragOver"
    >
      <li
        v-for="(step, index) in steps"
        :key="step.id"
        :ref="(element) => setupRow(element, step.id)"
        :class="ui.step()"
        :data-step-id="step.id"
        :data-dragging="reorder.draggingId.value === step.id || undefined"
        :data-selected="selectedId === step.id || undefined"
        :data-playing="preview?.animatingIds?.includes(step.id) || undefined"
        :data-click="timeline.byId.get(step.id)?.click"
        :data-grouped="(index > 0 && step.animation.trigger !== 'ON_CLICK') || undefined"
        data-test-id="animate-step"
      >
        <div
          v-if="dropPosition(step.id)"
          :class="[ui.drop(), dropPosition(step.id) === 'before' ? 'top-0' : 'bottom-0']"
          :data-nested="nestedDrop || undefined"
        />
        <div v-if="step.animation.trigger === 'ON_CLICK'" :class="ui.stepNumber()">
          {{ timeline.byId.get(step.id)?.click ?? index + 1 }}
        </div>
        <div :class="ui.card()">
          <div :class="ui.summary()" data-slot="content">
            <Tip
              :label="
                expandedId === step.id
                  ? messages.hideAnimationSettings
                  : messages.showAnimationSettings
              "
            >
              <button
                type="button"
                :class="ui.stepToggle()"
                :aria-expanded="expandedId === step.id"
                :aria-label="
                  expandedId === step.id
                    ? messages.hideAnimationSettings
                    : messages.showAnimationSettings
                "
                data-property="animate-step-expand"
                @click="toggle(step.id)"
              >
                <icon-lucide-chevron-down v-if="expandedId === step.id" class="size-3.5" />
                <icon-lucide-chevron-right data-direction="reading" v-else class="size-3.5" />
              </button>
            </Tip>
            <Tip :label="summary(step) + ' · ' + tools.motionGroup">
              <button
                type="button"
                data-property="animate-step-select"
                :class="ui.stepLabel()"
                aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowRight"
                :aria-label="summary(step)"
                @click="
                  store.select([step.id]);
                  expandedId = step.id
                "
                @keydown="onRowKey($event, step.id, index)"
              >
                <span :class="ui.mainLabel()">{{ step.name }}</span>
                <span :class="ui.seconds()">{{ seconds(step) }}s</span>
              </button>
            </Tip>
            <Tip
              v-if="step.animation.trigger !== 'ON_CLICK'"
              :label="
                step.animation.trigger === 'WITH_PREVIOUS'
                  ? labels.withPrevious
                  : messages.afterPrevious
              "
            >
              <span
                :class="ui.chain()"
                role="img"
                :aria-label="
                  step.animation.trigger === 'WITH_PREVIOUS'
                    ? labels.withPrevious
                    : messages.afterPrevious
                "
              >
                <icon-lucide-link-2
                  v-if="step.animation.trigger === 'AFTER_PREVIOUS'"
                  class="size-3"
                />
                <icon-lucide-align-start-vertical v-else class="size-3" />
              </span>
            </Tip>
            <span :class="ui.phase()">{{
              step.animation.phase === 'OUT' ? messages.phaseOut : messages.phaseIn
            }}</span>
            <IconButton
              :label="messages.removeAnimation"
              data-test-id="animate-remove-animation"
              @click="store.removeLayerAnimations([step.id])"
            >
              <icon-lucide-minus class="size-3.5" />
            </IconButton>
          </div>
          <div v-if="timeline.duration && steps.length > 1" :class="ui.runway()" aria-hidden="true">
            <span :style="timeRange(step.id)" :class="ui.period()" />
            <span
              v-if="preview"
              :class="ui.cursor()"
              :style="{ left: (100 * elapsed) / timeline.duration + '%' }"
            />
          </div>
          <AnimateStepSettings
            v-if="expandedId === step.id"
            :layer-id="step.id"
            :animation="step.animation"
            :first="index === 0"
          />
        </div>
      </li>
    </ol>
    <div v-if="steps.length && timeline.duration" :class="ui.buildTimeline()" dir="ltr">
      <input
        type="range"
        min="0"
        step="1"
        :max="timeline.duration"
        :value="elapsed"
        :aria-label="labels.seek"
        :class="ui.slider()"
        data-test-id="animate-scrub"
        @keydown.stop
        @input="scrub"
      />
      <span :class="ui.timecode()"
        >{{ (elapsed / 1000).toFixed(2) }} / {{ (timeline.duration / 1000).toFixed(2) }} s</span
      >
    </div>
  </section>
</template>

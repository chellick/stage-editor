<script setup lang="ts">
import { clamp } from 'es-toolkit/math'
import { computed, ref } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import {
  directions,
  modes,
  transitions,
  triggers,
  triggerOf,
  curves,
  type Flow
} from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import {
  canConnect,
  changeScreen,
  connect,
  connection,
  needsTarget,
  screenOptions
} from '@/app/editor/design/flow'
import { flowContext, appendFlow, selectedFlow } from '@/app/editor/design/studio'
import { canEditMedia } from '@/app/editor/slides/media/actions'
import IconButton from '@/components/ui/button/IconButton.vue'

const store = useEditorStore()
const t = useMessages('stage')
defineEmits<{ play: [id: string]; screen: []; save: [] }>()
const context = computed(() => {
  void store.state.sceneVersion
  return flowContext(store)
})
const selected = computed(() => context.value.node)
const active = selectedFlow(store)
const actions = computed(() => context.value.actions)
const index = computed(() => context.value.index)
const current = computed(() => context.value.action)
const screen = computed(() => context.value.screen)
const others = computed(() => context.value.frames.filter((n) => n.id !== screen.value?.id))
const canChange = computed(() => !!selected.value && canConnect(store, selected.value))
const scroll = computed(
  () =>
    screen.value &&
    (screenOptions(screen.value)?.scroll ??
      screen.value.source.fig.rawNodeFields.scrollDirection === 'VERTICAL')
)
const kindLabel = {
  go: 'flowGo',
  open: 'flowOpen',
  swap: 'flowSwap',
  back: 'flowBack',
  close: 'flowClose'
} as const
const effectLabel = {
  smart: 'flowSmart',
  cut: 'flowCut',
  fade: 'flowFade',
  push: 'flowPush',
  slide: 'flowSlide'
} as const
const directionLabel = {
  left: 'flowFromLeft',
  right: 'flowFromRight',
  top: 'flowFromTop',
  bottom: 'flowFromBottom'
} as const
const eventLabel = {
  click: 'flowClick',
  time: 'flowTime',
  hover: 'flowHover',
  press: 'flowPress',
  drag: 'flowDrag',
  enter: 'flowEnter',
  leave: 'flowLeave',
  down: 'flowDown',
  up: 'flowUp',
  key: 'flowKey'
} as const
const easingLabel = {
  linear: 'flowLinear',
  in: 'flowIn',
  out: 'flowOut',
  both: 'flowBoth',
  spring: 'flowSpring'
} as const
const recording = ref(false)
const keyNames: Record<number, string> = {
  13: 'Enter',
  32: 'Space',
  37: '←',
  38: '↑',
  39: '→',
  40: '↓',
  8: '⌫',
  46: 'Delete'
}
function keyName(code = 13) {
  return keyNames[code] ?? String.fromCharCode(code)
}
function record(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    recording.value = false
    return
  }
  if (!recording.value || e.metaKey || e.altKey || e.ctrlKey) return
  const key = e.keyCode
  if (!keyNames[key] && !(key >= 48 && key <= 57) && !(key >= 65 && key <= 90)) return
  update({ key })
  recording.value = false
}
function pick(i: number) {
  if (selected.value) active.value = { node: selected.value.id, index: Math.max(0, i) }
  recording.value = false
}
function add(copy = false) {
  if (!selected.value || actions.value.length >= 512) return
  appendFlow(
    store,
    selected.value,
    actions.value,
    others.value[0]?.id,
    copy ? current.value : undefined
  )
}
function move(step: number) {
  if (!selected.value) return
  const rows = [...actions.value]
  const to = index.value + step
  if (to < 0 || to >= rows.length) return
  const [row] = rows.splice(index.value, 1)
  rows.splice(to, 0, row)
  connect(store, selected.value, rows)
  pick(to)
}
function remove() {
  if (!selected.value) return
  const i = index.value
  const rows = actions.value.filter((_, k) => k !== i)
  connect(store, selected.value, rows)
  pick(Math.min(i, rows.length - 1))
}
function changeTrigger(value: string) {
  const trigger = triggers.find((k) => k === value)
  if (trigger)
    update({
      trigger,
      delay: trigger === 'time' ? 0.8 : undefined,
      key: trigger === 'key' ? 13 : undefined
    })
}
function destination(row: Flow) {
  return context.value.frames.find((n) => n.id === row.target)?.name ?? t.value[kindLabel[row.kind]]
}
function focus(node: SceneNode) {
  const b = store.graph.getAbsoluteBounds(node.id)
  store.setTool('SELECT')
  store.select([node.id])
  store.zoomToBounds(b.x, b.y, b.x + b.width, b.y + b.height, { maxZoom: 1 })
}
function update(fields: Partial<Flow>) {
  const node = selected.value
  if (!node) return
  const next = { ...(current.value ?? connection()), ...fields }
  if (!needsTarget(next.kind)) next.target = undefined
  else if (!next.target) next.target = others.value[0]?.id
  const rows = [...actions.value]
  rows[index.value] = next
  connect(store, node, rows)
}
function changeKind(value: string) {
  const kind = modes.find((k) => k === value)
  if (kind) update({ kind })
}
function ms(e: Event, delay = false) {
  if (!(e.target instanceof HTMLInputElement)) return
  const next = clamp(Number(e.target.value) || 0, delay ? 100 : 0, delay ? 600000 : 10000)
  e.target.value = String(next)
  update(delay ? { delay: next / 1000 } : { seconds: next / 1000 })
}
</script>
<template>
  <aside
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto border-s border-border bg-panel text-2xs text-surface"
    data-test-id="design-panel"
  >
    <section class="grid grid-cols-1 gap-3 border-b border-border p-3">
      <div class="flex items-center justify-between">
        <h3 class="font-semibold">{{ t.flowStart }}</h3>
        <IconButton
          data-test-id="design-html"
          :label="t.flowExport"
          :disabled="!context.start"
          @click="$emit('save')"
          ><icon-lucide-download class="size-3.5"
        /></IconButton>
      </div>
      <select
        class="h-7.5 w-full min-w-0 truncate rounded-md bg-hover px-2"
        v-if="context.frames.length"
        :aria-label="t.flowStart"
        :value="context.start?.id"
        data-test-id="design-start"
        @change="
          context.frames.forEach((n) => {
            if (n.id === ($event.target as HTMLSelectElement).value)
              changeScreen(store, n, { start: true })
          })
        "
      >
        <option v-for="item in context.frames" :key="item.id" :value="item.id">
          {{ item.name }}
        </option>
      </select>
      <button v-else type="button" class="rounded-md bg-hover py-2" @click="$emit('screen')">
        {{ t.flowScreen }}
      </button>
    </section>
    <section v-if="selected" class="grid grid-cols-1 gap-2.5 border-b border-border p-3">
      <div class="flex min-w-0 items-center gap-1">
        <h3 class="me-auto truncate font-semibold">{{ selected.name }}</h3>
        <IconButton
          v-if="current && canChange"
          data-test-id="design-add"
          :label="t.flowNew"
          @click="add()"
          ><icon-lucide-plus class="size-4"
        /></IconButton>
        <IconButton
          v-if="current && canChange"
          data-test-id="design-disconnect"
          :label="t.flowRemove"
          @click="remove"
          ><icon-lucide-minus class="size-4"
        /></IconButton>
      </div>
      <p v-if="!canChange" class="text-muted">{{ t.flowComplex }}</p>
      <template v-else-if="current">
        <div
          v-if="actions.length > 1"
          class="grid max-h-52 min-w-0 grid-cols-1 gap-0.5 overflow-y-auto"
        >
          <button
            v-for="(row, i) in actions"
            :key="i"
            type="button"
            class="flex h-8 min-w-0 items-center gap-1.5 rounded-md px-2 text-start hover:bg-hover aria-pressed:bg-[#2681f0]/15"
            :aria-pressed="i === index"
            :data-flow-index="i"
            @click="pick(i)"
          >
            <span class="shrink-0 tabular-nums text-muted">{{ i + 1 }}</span>
            <span class="truncate"
              >{{ t[eventLabel[triggerOf(row)]]
              }}{{ row.key ? ' · ' + keyName(row.key) : '' }}</span
            >
            <icon-lucide-arrow-right data-direction="reading" class="size-3 shrink-0 text-muted" />
            <span class="min-w-0 truncate text-muted">{{ destination(row) }}</span>
          </button>
        </div>
        <div class="flex items-center gap-1">
          <select
            class="h-7.5 min-w-0 flex-1 truncate rounded-md bg-hover px-2"
            :value="triggerOf(current)"
            data-test-id="design-trigger"
            :aria-label="t.flowTrigger"
            @change="changeTrigger(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="trigger in triggers" :key="trigger" :value="trigger">
              {{ t[eventLabel[trigger]] }}
            </option>
          </select>
          <template v-if="actions.length > 1">
            <IconButton
              :label="t.flowEarlier"
              data-test-id="design-earlier"
              :disabled="!index"
              @click="move(-1)"
              ><icon-lucide-chevron-up class="size-3.5"
            /></IconButton>
            <IconButton
              :label="t.flowLater"
              data-test-id="design-later"
              :disabled="index === actions.length - 1"
              @click="move(1)"
              ><icon-lucide-chevron-down class="size-3.5"
            /></IconButton>
          </template>
        </div>
        <button
          v-if="current.trigger === 'key'"
          type="button"
          data-test-id="design-key"
          class="h-8 rounded-md bg-hover"
          @click="recording = true"
          @blur="recording = false"
          @keydown.stop.prevent="record"
        >
          {{ recording ? t.flowRecord : keyName(current.key) }}
        </button>
        <label class="flex items-center gap-1.5 text-muted" v-if="current.delay !== undefined"
          >{{ t.flowDelay
          }}<input
            class="ms-auto h-7.5 w-17 min-w-0 rounded-md bg-hover px-2"
            type="number"
            :value="Math.round(current.delay * 1000)"
            min="100"
            step="100"
            max="600000"
            data-test-id="design-delay"
            @change="ms($event, true)"
        /></label>
        <select
          class="h-7.5 w-full min-w-0 truncate rounded-md bg-hover px-2"
          :value="current.kind"
          data-test-id="design-kind"
          :aria-label="t.flowAction"
          @change="changeKind(($event.target as HTMLSelectElement).value)"
        >
          <option
            v-for="kind in modes"
            :key="kind"
            :value="kind"
            :disabled="!others.length && needsTarget(kind)"
          >
            {{ t[kindLabel[kind]] }}
          </option>
        </select>
        <select
          class="h-7.5 w-full min-w-0 truncate rounded-md bg-hover px-2"
          v-if="needsTarget(current.kind)"
          :value="current.target"
          data-test-id="design-target"
          :aria-label="t.flowTarget"
          @change="update({ target: ($event.target as HTMLSelectElement).value })"
        >
          <option
            v-if="!others.some((n) => n.id === current?.target)"
            :value="current.target"
            disabled
          >
            {{ t.flowMissing }}
          </option>
          <option v-for="item in others" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
        <h4 class="mt-1 text-muted">{{ t.flowAnimation }}</h4>
        <select
          class="h-7.5 w-full min-w-0 truncate rounded-md bg-hover px-2"
          :value="current.effect"
          data-test-id="design-transition"
          :aria-label="t.flowAnimation"
          @change="
            update({
              effect: transitions.find((k) => k === ($event.target as HTMLSelectElement).value)
            })
          "
        >
          <option v-for="effect in transitions" :key="effect" :value="effect">
            {{ t[effectLabel[effect]] }}
          </option>
        </select>
        <select
          class="h-7.5 w-full min-w-0 truncate rounded-md bg-hover px-2"
          v-if="current.effect === 'push' || current.effect === 'slide'"
          :value="current.direction"
          :aria-label="t.flowFrom"
          @change="
            update({
              direction: directions.find((k) => k === ($event.target as HTMLSelectElement).value)
            })
          "
        >
          <option v-for="dir in directions" :key="dir" :value="dir">
            {{ t[directionLabel[dir]] }}
          </option>
        </select>
        <select
          v-if="current.effect !== 'cut'"
          class="h-7.5 w-full truncate rounded-md bg-hover px-2"
          :aria-label="t.flowEase"
          data-test-id="design-curve"
          :value="current.easing ?? 'both'"
          @change="
            update({ easing: curves.find((k) => k === ($event.target as HTMLSelectElement).value) })
          "
        >
          <option v-for="curve in curves" :key="curve" :value="curve">
            {{ t[easingLabel[curve]] }}
          </option>
        </select>
        <label class="flex items-center gap-1.5 text-muted" v-if="current.effect !== 'cut'"
          >{{ t.flowDuration
          }}<input
            class="ms-auto h-7.5 w-17 min-w-0 rounded-md bg-hover px-2"
            data-test-id="design-duration"
            type="number"
            min="0"
            max="10000"
            step="50"
            :value="Math.round(current.seconds * 1000)"
            @change="ms($event)"
        /></label>
        <button
          type="button"
          data-test-id="design-chain"
          class="flex items-center gap-1.5 rounded px-1 py-1 text-start text-muted hover:bg-hover hover:text-surface"
          @click="add(true)"
        >
          <icon-lucide-list-plus class="size-4 shrink-0" />{{ t.flowNext }}
        </button>
      </template>
      <button
        v-else-if="others.length"
        type="button"
        class="flex items-center justify-center gap-1.5 rounded-md bg-hover py-2 hover:brightness-125"
        data-test-id="design-connect"
        @click="add()"
      >
        <icon-lucide-plus class="size-3.5" />{{ t.flowAdd }}
      </button>
      <button v-else class="rounded-md bg-hover py-2" type="button" @click="$emit('screen')">
        {{ t.flowScreen }}
      </button>
      <label
        class="flex items-center gap-1.5 text-muted"
        v-if="screen && canEditMedia(store, screen)"
        ><input
          class="accent-[#2485ff]"
          type="checkbox"
          data-test-id="design-scroll"
          :checked="!!scroll"
          @change="changeScreen(store, screen, { scroll: !scroll })"
        />{{ t.flowScroll }}</label
      >
    </section>
    <p v-else-if="context.start" class="border-b border-border px-3 py-4 text-muted">
      {{ t.flowSelect }}
    </p>
    <section class="grid grid-cols-1 gap-0.5 p-2">
      <div class="mb-1 flex items-center justify-between ps-1 font-semibold">
        {{ t.flowScreens }}
        <IconButton :label="t.flowScreen" @click="$emit('screen')"
          ><icon-lucide-plus class="size-4"
        /></IconButton>
      </div>
      <div
        v-for="item in context.frames"
        :key="item.id"
        class="flex min-w-0 items-center rounded-md px-1 hover:bg-hover"
        :class="{ 'bg-hover': item.id === screen?.id }"
      >
        <button
          type="button"
          class="flex h-8 min-w-0 flex-1 items-center gap-2"
          :data-design-frame="item.id"
          @click="focus(item)"
        >
          <icon-lucide-flag
            v-if="item.id === context.start?.id"
            class="size-3.5 shrink-0 text-[#4c9ffe]"
          />
          <icon-lucide-frame v-else class="size-3.5 shrink-0 text-muted" />
          <span class="truncate">{{ item.name }}</span>
        </button>
        <IconButton :label="t.flowFocus" @click="$emit('play', item.id)"
          ><icon-lucide-play class="size-3"
        /></IconButton>
      </div>
    </section>
  </aside>
</template>

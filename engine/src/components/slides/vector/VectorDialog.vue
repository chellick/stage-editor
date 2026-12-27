<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import type { StrokeJoin } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { applyVector, startVectorSession } from '@/app/editor/slides/vector/actions'
import { useVectorPreview } from '@/app/editor/slides/vector/async'
import type { VectorDialogMode } from '@/app/editor/slides/vector/dialog'
import { previewScene } from '@/app/editor/slides/vector/preview'
import { stageError } from '@/app/stage/session'
import { AppDialog } from '@/components/ui/dialog'
import Tip from '@/components/ui/overlay/Tip.vue'
import theme from '@/theme/slides/vector'

import VectorPreviewCanvas from './VectorPreviewCanvas.vue'

const { mode } = defineProps<{ mode: VectorDialogMode }>()
const emit = defineEmits<{ close: [] }>()
const store = useEditorStore()
const t = useMessages('vectorOps')
const common = useMessages('common')
const ui = tv(theme)()
const session = startVectorSession(store, mode)
const split = mode === 'split'
const simplify = mode === 'simplify'
const scoped = !!session?.targets.some((s) => s.selected?.size)
const allPoints = ref(!scoped)
const valueLabel = computed(() => (simplify ? t.value.precision : t.value.offsetBy))
const cutting = !!session?.targets.some((s) => s.cut)
const keepHoles = ref(true)
const copy = ref(false)
const source = ref(true)
const amount = ref(simplify ? '1' : '10')
const limit = ref('4')
const join = ref<StrokeJoin>('MITER')
const joins = [
  { value: 'MITER', label: 'miter' },
  { value: 'ROUND', label: 'round' },
  { value: 'BEVEL', label: 'bevel' }
] as const
const minEdge =
  session?.targets.reduce(
    (n, { node }) => Math.min(n, node.width || node.height, node.height || node.width),
    Infinity
  ) ?? 100
const range = simplify
  ? Math.max(3, Math.min(50, Math.round(minEdge / 10)))
  : Math.max(25, Math.min(500, Math.ceil(minEdge / 10) * 5))
const parse = (s: string) => (s.trim() ? Number(s.trim().replace(',', '.')) : Number.NaN)
const distance = computed(() => parse(amount.value))
const miter = computed(() => (join.value === 'MITER' ? parse(limit.value) : 4))
const { preview, heavy } = useVectorPreview(
  store,
  session,
  computed(() => ({
    distance: distance.value,
    join: join.value,
    miterLimit: miter.value,
    keepHoles: keepHoles.value,
    allPoints: allPoints.value
  }))
)
const hasHoles = session?.targets.some(({ node }) =>
  node.vectorNetwork?.regions.some((r) => r.loops.length > 1)
)
const scene = computed(() => (session ? previewScene(session, preview.value) : null))
const stats = computed(() => (preview.value.status === 'ok' ? preview.value.simplified : undefined))
const message = computed(() => {
  if (preview.value.status === 'pending') return ''
  if (preview.value.status !== 'ok') return t.value[preview.value.status]
  return stats.value && stats.value.after === stats.value.before ? t.value.unchanged : ''
})
const allowed = computed(
  () =>
    !message.value && preview.value.status === 'ok' && (mode !== 'offset' || distance.value !== 0)
)
const errorBound = computed(() => Math.ceil((stats.value?.error ?? 0) * 100) / 100)
function step(event: KeyboardEvent, key: 'limit' | 'amount') {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  event.stopPropagation()
  const input = key === 'limit' ? limit : amount
  const increment = event.shiftKey ? 10 : 1
  const multiplier = event.altKey ? 0.1 : increment
  const next = (parse(input.value) || 0) + (event.key === 'ArrowUp' ? multiplier : -multiplier)
  const minimum = simplify ? 0 : -10000
  const maximum = simplify ? 1000 : 10000
  input.value = String(
    Math.round(
      Math.min(key === 'limit' ? 1000 : maximum, Math.max(key === 'limit' ? 1 : minimum, next)) *
        100
    ) / 100
  )
}
function apply() {
  if (!session || !allowed.value) return
  try {
    if (!applyVector(store, session, preview.value, copy.value, t.value[mode])) {
      stageError(new Error(t.value.stale))
      return
    }
    emit('close')
  } catch (error) {
    stageError(error)
  }
}
</script>
<template>
  <AppDialog
    :open="true"
    :heading="t[mode]"
    :ui="{ content: ui.content(), body: ui.body() }"
    data-test-id="vector-dialog"
    @update:open="!$event && emit('close')"
  >
    <div
      v-if="scene"
      :class="ui.preview()"
      data-test-id="vector-preview"
      :data-pieces="scene.piece"
      :data-background="heavy"
    >
      <VectorPreviewCanvas
        :scene="scene"
        :label="t.preview"
        :split="split"
        :source="source || !!message || preview.status === 'pending'"
      />
      <span
        v-if="preview.status === 'pending'"
        data-test-id="vector-busy"
        role="status"
        class="absolute bottom-2 inset-e-2 inline-flex items-center gap-1.5 rounded-lg bg-panel px-2 py-1 text-muted shadow-sm"
        ><icon-lucide-loader-circle class="size-3 animate-spin" />{{ t.preview }}…</span
      >
    </div>
    <div class="flex items-center justify-between gap-2">
      <label :class="ui.key()"
        ><input
          v-model="source"
          type="checkbox"
          class="size-3 accent-[#ff5c16]"
          data-test-id="vector-original"
        /><span class="w-4 border-t border-dashed border-current" />{{ t.original }}</label
      >
      <div v-if="split" :class="ui.key()">
        {{ t.pieces }}
        <span class="font-medium tabular-nums text-surface">{{ scene?.piece ?? 0 }}</span>
      </div>
      <div v-else :class="ui.key()">
        <span class="w-4 border-t-2 border-[#ff5c16]" />{{ t.result }}
      </div>
    </div>
    <template v-if="split">
      <p :class="ui.hint()">{{ cutting ? t.cutHint : t.splitHint }}</p>
      <label v-if="hasHoles" :class="ui.check()"
        ><input
          v-model="keepHoles"
          type="checkbox"
          class="size-3.5 accent-[#ff5c16]"
          data-test-id="vector-holes"
        />{{ t.keepHoles }}</label
      >
    </template>
    <template v-else>
      <div :class="ui.line()">
        <span class="w-20 shrink-0">{{ valueLabel }}</span>
        <input
          v-model="amount"
          type="range"
          :min="simplify ? 0 : -range"
          :max="range"
          :step="simplify ? 0.05 : 0.5"
          :aria-label="valueLabel"
          :class="ui.range()"
          data-test-id="vector-distance-slider"
        />
        <label :class="ui.field()"
          ><input
            v-model="amount"
            :aria-label="valueLabel"
            data-test-id="vector-distance"
            inputmode="decimal"
            :class="ui.input()"
            @focus="($event.target as HTMLInputElement).select()"
            @keydown="step($event, 'amount')"
            @keydown.enter.prevent="apply"
          /><span class="text-muted">{{ t.distanceUnit }}</span></label
        >
      </div>
      <template v-if="simplify">
        <div v-if="stats" class="grid grid-cols-2 gap-3 tabular-nums">
          <div
            class="flex items-center justify-between gap-2 rounded-lg bg-hover p-2"
            data-test-id="vector-points"
          >
            <span class="text-muted">{{ t.anchors }}</span
            ><span>{{ stats.before }} → {{ stats.after }}</span>
          </div>
          <div
            class="flex items-center justify-between gap-2 rounded-lg bg-hover p-2"
            data-test-id="vector-deviation"
          >
            <span class="text-muted">{{ t.deviation }}</span
            ><span>{{ errorBound }} {{ t.distanceUnit }}</span>
          </div>
        </div>
        <label v-if="scoped" :class="ui.check()"
          ><input
            v-model="allPoints"
            type="checkbox"
            class="size-3.5 accent-[#ff5c16]"
            data-test-id="vector-all"
          />{{ t.whole }}</label
        >
        <p :class="ui.hint()">{{ allPoints ? t.simplifyHint : t.selectedHint }}</p>
      </template>
      <template v-else>
        <div :class="ui.line()">
          <span>{{ t.corners }}</span>
          <div :class="ui.buttons()" role="group" :aria-label="t.corners">
            <button
              v-for="item in joins"
              :key="item.value"
              :class="ui.corner()"
              type="button"
              :data-vector-join="item.value"
              :aria-pressed="join === item.value"
              @click="join = item.value"
            >
              <span class="relative size-3" aria-hidden="true">
                <span
                  v-if="item.value !== 'BEVEL'"
                  class="absolute inset-0 border-s-2 border-t-2 border-current"
                  :class="{ 'rounded-ss-xl': item.value === 'ROUND' }"
                />
                <template v-else>
                  <span class="absolute inset-y-1/2 inset-s-0 h-1/2 border-s-2 border-current" />
                  <span class="absolute inset-x-1/2 top-0 w-1/2 border-t-2 border-current" />
                  <span
                    class="absolute top-1/2 inset-s-0 w-2.25 origin-top-left -rotate-45 border-t-2 border-current"
                  />
                </template> </span
              >{{ t[item.label] }}
            </button>
          </div>
        </div>
        <div v-if="join === 'MITER'" :class="ui.line()">
          <Tip :label="t.limitHint"
            ><span class="inline-flex items-center gap-1.5 cursor-help"
              >{{ t.limit }} <icon-lucide-circle-question-mark class="size-3 text-muted" /></span
          ></Tip>
          <label :class="ui.field()"
            ><input
              v-model="limit"
              inputmode="decimal"
              :aria-label="t.limit"
              :class="ui.input()"
              data-test-id="vector-miter"
              @focus="($event.target as HTMLInputElement).select()"
              @keydown="step($event, 'limit')"
              @keydown.enter.prevent="apply"
            /><span class="text-muted">×</span></label
          >
        </div>
        <p :class="ui.hint()">{{ scene?.open ? t.openHint : t.amountHint }}</p>
      </template>
    </template>
    <p v-if="message" :class="ui.warning()" data-test-id="vector-warning" role="status">
      {{ message }}
    </p>
    <template #footer-start>
      <label :class="ui.check()"
        ><input
          v-model="copy"
          type="checkbox"
          class="size-3.5 accent-[#ff5c16]"
          data-test-id="vector-copy"
        />{{ t.copy }}</label
      >
    </template>
    <template #footer>
      <button
        type="button"
        :class="ui.button()"
        data-test-id="vector-cancel"
        @click="emit('close')"
      >
        {{ common.cancel }}
      </button>
      <button
        type="button"
        :class="ui.button({ class: ui.submit() })"
        :disabled="!allowed"
        data-test-id="vector-apply"
        @click="apply"
      >
        {{ t.apply }}
      </button>
    </template>
  </AppDialog>
</template>

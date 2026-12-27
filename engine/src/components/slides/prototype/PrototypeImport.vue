<script setup lang="ts">
import { useFileDialog } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, onDeactivated, onUnmounted, ref, shallowRef, watch } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { mediaSlide } from '@/app/editor/slides/media/actions'
import { placePrototype } from '@/app/editor/slides/prototype/edit'
import {
  planPrototype,
  PrototypeLimitError,
  type PlannedFrame
} from '@/app/editor/slides/prototype/plan'
import {
  previewFrame,
  readPrototypeFile,
  renderPrototype
} from '@/app/editor/slides/prototype/snapshot'
import { AppDialog } from '@/components/ui/dialog'
import theme from '@/theme/slides/prototype'

const store = useEditorStore()
const labels = useMessages('embedded')
const common = useMessages('common')
const ui = tv(theme)()
const chooser = useFileDialog({ accept: '.fig', multiple: false, reset: true })
const open = ref(false)
const initial = shallowRef<SceneNode>()
const document = shallowRef<Awaited<ReturnType<typeof readPrototypeFile>>>()
const choices = computed(() => document.value?.source.choices ?? [])
const selected = ref(0)
const plan = shallowRef<PlannedFrame[]>([])
const count = computed(() => plan.value.reduce((sum, f) => sum + f.details.actions.length, 0))
const image = ref('')
const fault = ref('')
const busy = ref(false)
const completed = ref(0)
let controller: AbortController | undefined
let step = 0

function reset() {
  if (image.value) URL.revokeObjectURL(image.value)
  image.value = ''
  fault.value = ''
  plan.value = []
  completed.value = 0
}
function close() {
  step++
  controller?.abort()
  controller = undefined
  reset()
  const current = document.value
  document.value = undefined
  if (current && !busy.value) current.renderer.destroy()
  busy.value = false
  selected.value = 0
  open.value = false
}
function report(error: unknown) {
  fault.value = error instanceof PrototypeLimitError ? labels.value.limited : labels.value.error
}
function choose(node?: SceneNode) {
  initial.value = node ? store.graph.getNode(node.id) : mediaSlide(store)
  if (initial.value) chooser.open()
}
defineExpose({ choose })

function preview() {
  const current = document.value
  const screen = choices.value[selected.value]
  reset()
  if (!current || !screen) return
  try {
    plan.value = planPrototype(current.source, screen.node)
    const bytes = previewFrame(current.source, screen.node, current.renderer)
    image.value = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }))
  } catch (error) {
    report(error)
  }
}
chooser.onChange(async (files) => {
  const file = files?.[0]
  if (!file) return
  close()
  open.value = true
  controller = new AbortController()
  const token = ++step
  const signal = controller.signal
  busy.value = true
  try {
    const current = await readPrototypeFile(file, signal)
    try {
      signal.throwIfAborted()
      await prepare(current, signal)
      signal.throwIfAborted()
    } catch (error) {
      current.renderer.destroy()
      throw error
    }
    document.value = current
    preview()
  } catch (error) {
    if (token === step) report(error)
  } finally {
    if (token === step) busy.value = false
  }
})
async function prepare(
  current: Awaited<ReturnType<typeof readPrototypeFile>>,
  signal: AbortSignal
) {
  const graph = current.source.graph
  for (const page of graph.getPages()) {
    signal.throwIfAborted()
    await current.renderer.prepareForExport(graph, page.id, [page.id])
  }
}
async function apply() {
  const current = document.value
  const target = initial.value
  if (!target || !current || busy.value || !controller || !plan.value.length || fault.value) return
  busy.value = true
  const token = step
  const signal = controller.signal
  try {
    const result = await renderPrototype(
      current.source,
      plan.value,
      current.renderer,
      signal,
      (n) => (completed.value = n)
    )
    if (token !== step) return
    if (!placePrototype(store, target, result, labels.value.heading))
      throw new Error('Document changed')
    close()
  } catch (error) {
    if (token === step) report(error)
  } finally {
    if (token === step) busy.value = false
    else current.renderer.destroy()
  }
}
watch(selected, preview)
watch(open, (value) => {
  if (!value && controller) close()
})
onDeactivated(close)
onUnmounted(close)
</script>
<template>
  <AppDialog
    v-model:open="open"
    :heading="labels.heading"
    :description="labels.description"
    :ui="{ description: 'pt-1' }"
  >
    <div :class="ui.chooser()" data-test-id="prototype-import">
      <div :class="ui.preview()">
        <p v-if="fault" role="alert" :class="ui.error()">{{ fault }}</p>
        <div v-else-if="busy" :class="ui.status()" role="status">
          <icon-lucide-loader-circle class="size-4 motion-safe:animate-spin" />
          {{ labels.loading }} <span v-if="plan.length">{{ completed }} / {{ plan.length }}</span>
        </div>
        <img
          v-else-if="image"
          :class="ui.picture()"
          :src="image"
          :alt="choices[selected]?.node.name"
        />
      </div>
      <label v-if="choices.length" :class="ui.settings()">
        {{ labels.start }}
        <select
          v-model="selected"
          :class="ui.select()"
          :disabled="busy"
          data-test-id="prototype-start"
        >
          <option v-for="(choice, i) in choices" :key="choice.node.id" :value="i">
            {{ choice.flow ? choice.flow + ' · ' : '' }}{{ choice.page }} / {{ choice.node.name }}
          </option>
        </select>
      </label>
      <div v-if="plan.length" :class="ui.caption()">
        <span>{{ labels.frames }} · {{ plan.length }}</span>
        <span>{{ labels.actions }} · {{ count }}</span>
        <span v-if="!count">{{ labels.static }}</span>
      </div>
    </div>
    <template #footer>
      <button type="button" :class="ui.secondary()" @click="close">{{ common.cancel }}</button>
      <button
        type="button"
        data-test-id="prototype-embed"
        :class="ui.primary()"
        :disabled="busy || !!fault || !plan.length"
        @click="apply"
      >
        {{ labels.embed }}
      </button>
    </template>
  </AppDialog>
</template>

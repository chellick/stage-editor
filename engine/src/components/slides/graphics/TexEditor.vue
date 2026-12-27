<script setup lang="ts">
import { useObjectUrl } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { contrast, type Art, type TexOptions } from '@/app/editor/slides/graphics/art'
import { insertions, examples, symbols } from '@/app/editor/slides/graphics/tex-library'

import ArtColor from './ArtColor.vue'

const options = defineModel<TexOptions>({ required: true })
const result = defineModel<Art | undefined>('result')
const emit = defineEmits<{ submit: [] }>()
const t = useMessages('graphics')
const input = useTemplateRef<HTMLTextAreaElement>('input')
const error = ref('')
const busy = ref(false)
const dark = ref(contrast(options.value.ink, '#FFFFFF') < 4.5)
const shown = ref<Art>()
const url = useObjectUrl(
  computed(() => (shown.value ? new Blob([shown.value.svg], { type: 'image/svg+xml' }) : undefined))
)
function snippet(template: string) {
  const box = input.value
  if (!box) return
  const [before, example = '', after = ''] = template.split('¦')
  const { selectionStart: start, selectionEnd: end } = box
  const chosen = box.value.slice(start, end)
  const middle = example ? chosen || example : ''
  const value = before + middle + after
  if (box.value.length - end + start + value.length > 6000) return
  box.focus()
  box.setRangeText(value, start, end, 'end')
  if (example && !chosen)
    box.setSelectionRange(start + before.length, start + before.length + middle.length)
  options.value.text = box.value
}
function replace(code: string) {
  options.value.text = code
  void nextTick(() => {
    input.value?.focus()
    input.value?.select()
  })
}
const currentExample = computed(
  () => examples.find(([, value]) => value === options.value.text)?.[0]
)
const INPUT_PAUSE_MS = 75
let queued = false
function submit() {
  if (busy.value) queued = true
  else if (result.value) emit('submit')
}
const RENDER_BUDGET_MS = 3500
let worker: Worker | undefined
let version = 0
let timeout: ReturnType<typeof setTimeout> | undefined
function stop() {
  clearTimeout(timeout)
  timeout = undefined
  worker?.terminate()
  worker = undefined
}
function fail(message: string) {
  stop()
  shown.value = undefined
  busy.value = false
  error.value = message
}
type Reply = { id: number; art?: Art; error?: string }
function message({ data }: MessageEvent<Reply>) {
  if (data.id !== version) return
  clearTimeout(timeout)
  timeout = undefined
  busy.value = false
  shown.value = data.art
  if (data.art) {
    result.value = data.art
    if (queued) void nextTick(submit)
    return
  }
  switch (data.error) {
    case 'empty':
      error.value = t.value.texEmpty
      break
    case 'glyph':
      error.value = t.value.texGlyph
      break
    case 'limits':
      error.value = t.value.texLimitError
      break
    case 'unsupported':
      error.value = t.value.texError
      break
    default:
      error.value = data.error || t.value.texError
  }
}
watch(
  options,
  (value, _, cleanup) => {
    const id = ++version
    queued = false
    if (timeout !== undefined) stop()
    result.value = undefined
    error.value = ''
    busy.value = false
    if (!value.text.trim()) {
      shown.value = undefined
      return
    }
    if (!Number.isInteger(value.size) || value.size < 8 || value.size > 400) {
      shown.value = undefined
      error.value = t.value.texLimitError
      return
    }
    busy.value = true
    const timer = setTimeout(() => {
      try {
        worker ??= new Worker('/tex/worker.js')
        worker.onmessage = message
        worker.onerror = () => fail(t.value.texOffline)
        timeout = setTimeout(() => fail(t.value.texLimitError), RENDER_BUDGET_MS)
        worker.postMessage({ id, options: { ...value } })
      } catch {
        fail(t.value.texOffline)
      }
    }, INPUT_PAUSE_MS)
    cleanup(() => clearTimeout(timer))
  },
  { deep: true, immediate: true, flush: 'sync' }
)
watch(
  () => options.value.ink,
  (ink) => {
    dark.value = contrast(ink, '#FFFFFF') < 4.5
  }
)
onMounted(() => {
  input.value?.focus()
  input.value?.select()
})
onBeforeUnmount(stop)
const keyStyle =
  'flex min-w-0 items-center justify-center rounded-md text-[1rem] font-medium hover:bg-hover focus-visible:ring-1 focus-visible:ring-accent'
</script>
<template>
  <div class="grid min-h-0 grid-cols-[minmax(0,1fr)_15rem]">
    <div class="flex min-h-0 min-w-0 flex-col">
      <section
        class="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-8 py-11"
        :style="{ background: dark ? '#15161b' : '#ffffff' }"
      >
        <img
          v-if="url && shown"
          :alt="options.text"
          :src="url"
          data-test-id="art-preview"
          :aria-busy="busy"
          class="max-h-full max-w-full object-contain"
          :style="{ width: shown.w + 'px', height: shown.h + 'px' }"
        />
        <icon-lucide-loader-circle v-else-if="busy" class="size-5 animate-spin text-[#888891]" />
        <span
          v-else-if="error"
          role="alert"
          data-test-id="tex-error"
          class="max-w-full text-center text-xs wrap-anywhere"
          :style="{ color: dark ? '#FFA38E' : '#B53719' }"
          >{{ error }}</span
        >
        <span v-else class="text-sm text-[#888891]">{{ t.texEmpty }}</span>
        <button
          type="button"
          class="absolute end-3 top-3 flex size-7 items-center justify-center rounded-md border border-[#8883] text-[#888891] hover:bg-[#8882]"
          :aria-label="t.texPreview"
          :title="t.texPreview"
          @click="dark = !dark"
        >
          <icon-lucide-contrast class="size-4" />
        </button>
      </section>
      <div
        class="flex shrink-0 items-center gap-1 overflow-x-auto border-y border-border px-3 py-1.5"
      >
        <button
          v-for="[name, symbol, value] in insertions"
          :key="name"
          type="button"
          :class="keyStyle"
          class="h-7 w-9 shrink-0 font-serif"
          :title="t[name]"
          :aria-label="t[name]"
          :data-tex-insert="name"
          @mousedown.prevent
          @click="snippet(value)"
        >
          <span v-if="name === 'texVector'" class="relative italic"
            ><icon-lucide-arrow-right
              class="absolute -top-0.5 left-1/2 size-3 -translate-x-1/2"
            />v</span
          ><template v-else>{{ symbol }}</template>
        </button>
        <span class="ms-auto px-2 font-mono text-2xs text-muted">{{ t.texCode }}</span>
      </div>
      <textarea
        ref="input"
        v-model="options.text"
        :aria-label="t.texCode"
        data-test-id="tex-input"
        maxlength="6000"
        dir="ltr"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        autocorrect="off"
        placeholder="\frac{a}{b}"
        class="h-[min(9rem,20vh)] w-full shrink-0 resize-none bg-panel px-4 py-3 font-mono text-[0.875rem] leading-relaxed text-surface outline-none selection:bg-[#0D99FF44] focus-visible:ring-1 focus-visible:ring-accent focus-visible:ring-inset"
        @keydown.meta.enter.prevent="submit"
        @keydown.ctrl.enter.prevent="submit"
      />
    </div>
    <aside
      class="flex min-h-0 flex-col gap-3 overflow-y-auto border-s border-border p-4 text-2xs [&>*]:shrink-0"
    >
      <div class="flex items-center justify-between">
        <label for="tex-size">{{ t.texSize }}</label>
        <input
          id="tex-size"
          v-model.number="options.size"
          min="8"
          max="400"
          step="1"
          type="number"
          data-test-id="tex-size"
          class="h-7 w-20 rounded-md bg-hover px-2 tabular-nums"
        />
      </div>
      <ArtColor v-model="options.ink" code="tex-ink" :label="t.ink" />
      <div class="flex rounded-lg bg-hover p-0.5" role="group" :aria-label="t.texStyle">
        <button
          v-for="display in [true, false]"
          :key="String(display)"
          type="button"
          :data-tex-style="display ? 'display' : 'inline'"
          :aria-pressed="options.display === display"
          class="h-7 flex-1 rounded-md text-muted aria-pressed:bg-panel aria-pressed:text-surface aria-pressed:shadow-sm"
          @click="options.display = display"
        >
          {{ display ? t.texDisplay : t.texInline }}
        </button>
      </div>
      <div class="grid grid-cols-8 gap-y-1 border-y border-border py-2">
        <button
          v-for="[symbol, code] in symbols"
          :key="code"
          type="button"
          :class="keyStyle"
          class="h-6 font-serif"
          :title="'\\' + code"
          :aria-label="'\\' + code"
          @mousedown.prevent
          @click="snippet('\\' + code + ' ')"
        >
          {{ symbol }}
        </button>
      </div>
      <label class="flex flex-col gap-1.5 text-muted"
        >{{ t.texExamples }}
        <select
          :value="currentExample ?? ''"
          data-test-id="tex-examples"
          class="h-8 w-full rounded-md bg-hover px-2 text-surface"
          @change="
            replace(
              examples.find(([name]) => name === ($event.target as HTMLSelectElement).value)?.[1] ??
                options.text
            )
          "
        >
          <option value="" disabled>—</option>
          <option v-for="[name] in examples" :key="name" :value="name">{{ t[name] }}</option>
        </select>
      </label>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { slideRows, slideSettings } from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { mediaSlide } from '@/app/editor/slides/media/actions'
import { slideRange, printRange } from '@/app/editor/slides/range'
import { useSlideThumbnails } from '@/app/editor/slides/thumbnails'
import { stageError } from '@/app/stage/session'

import SlidesPanelThumbnail from './SlidesPanelThumbnail.vue'

const emit = defineEmits<{ back: []; done: [] }>()
const store = useEditorStore()
const t = useMessages('slideRange')
const { urls, want } = useSlideThumbnails(store, { width: 272 })
const pageSize = 12
const formats = ['pdf', 'pptx', 'png'] as const
const scopes = ['all', 'current', 'selected', 'custom'] as const
const format = ref<(typeof formats)[number]>('pdf')
const slides = useSceneComputed(() =>
  slideRows(store.graph, store.state.currentPageId)
    .flat()
    .map((s, i) => ({
      id: s.id,
      name: s.name,
      number: i + 1,
      skipped: !!slideSettings(s)?.skipped,
      width: s.width,
      height: s.height
    }))
)
const currentId = mediaSlide(store)?.id
const selectedIds = new Set(
  [...store.state.selectedIds].map((id) => store.graph.closest(id, (n) => n.type === 'SLIDE')?.id)
)
const selected = computed(() => slides.value.filter((s) => selectedIds.has(s.id)))
const mode = ref<(typeof scopes)[number]>(selected.value.length > 1 ? 'selected' : 'all')
const custom = ref('')
const hidden = ref(false)
const notes = ref(false)
const scale = ref(1)
const focused = computed(() => slides.value.find((s) => s.id === currentId))
const page = ref(Math.floor(((focused.value?.number ?? 1) - 1) / pageSize))
const count = computed(() => Math.max(1, Math.ceil(slides.value.length / pageSize)))
const group = computed(() => slides.value.slice(page.value * pageSize, (page.value + 1) * pageSize))
const updated = ref(false)
const skipped = computed(() => slides.value.filter((s) => s.skipped).length)
const parsed = computed(() => {
  if (mode.value === 'custom') return slideRange(custom.value, slides.value.length)
  if (mode.value === 'selected') return selected.value.map((s) => s.number)
  if (mode.value === 'current') return focused.value ? [focused.value.number] : []
  return slides.value.map((s) => s.number)
})
const picked = computed(() =>
  (parsed.value ?? [])
    .map((n) => slides.value[n - 1])
    .filter((s) => s && (hidden.value || !s.skipped))
)
const positions = computed(() => new Map(picked.value.map((s, i) => [s.id, i + 1])))
const order = computed(() => printRange(picked.value.map((s) => s.number)))
const large = computed(
  () =>
    format.value === 'png' &&
    picked.value.some((s) => {
      const w = Math.ceil(s.width * scale.value)
      const h = Math.ceil(s.height * scale.value)
      return Math.max(w, h) > 16384 || w * h > 67108864
    })
)
const firstSize = computed(() => {
  const s = picked.value[0]
  if (!s || picked.value.some((x) => x.width !== s.width || x.height !== s.height)) return ''
  return Math.ceil(s.width * scale.value) + ' × ' + Math.ceil(s.height * scale.value)
})
const fingerprint = computed(() => JSON.stringify(slides.value.map((s) => [s.id, s.skipped])))
watch(fingerprint, () => {
  updated.value = true
  page.value = Math.min(page.value, count.value - 1)
})
function pick(n: number) {
  const values = mode.value === 'all' ? [] : [...(parsed.value ?? [])]
  const index = values.indexOf(n)
  if (index < 0) values.push(n)
  else values.splice(index, 1)
  custom.value = printRange(values)
  mode.value = 'custom'
}
function submit() {
  if (!picked.value.length || updated.value || large.value) return
  const ids = picked.value.map((s) => s.id)
  const pageId = store.state.currentPageId
  const width = Math.max(2, String(ids.length).length)
  const job =
    format.value === 'png'
      ? store.exportTargets(
          ids.map((id, i) => ({
            target: { scope: 'node', nodeId: id },
            formatId: 'png',
            options: {
              scale: scale.value,
              orderPrefix: ids.length > 1 ? String(i + 1).padStart(width, '0') + ' · ' : undefined
            }
          }))
        )
      : store.exportTarget({ scope: 'page', pageId }, format.value, {
          slideIds: ids,
          includeNotes: format.value === 'pptx' ? notes.value : undefined
        })
  emit('done')
  void job.catch(stageError)
}
</script>
<template>
  <div class="flex flex-col gap-3 p-2 text-2xs text-surface" data-test-id="range-dialog">
    <div class="flex flex-wrap items-center gap-1">
      <button
        v-for="s in scopes"
        :key="s"
        type="button"
        class="h-7 rounded-md px-2.5 hover:bg-hover disabled:opacity-40 aria-pressed:bg-hover aria-pressed:font-medium"
        :disabled="(s === 'selected' && !selected.length) || (s === 'current' && !focused)"
        :data-range-mode="s"
        :aria-pressed="mode === s"
        @click="mode = s"
      >
        {{ t[s] }}
      </button>
      <button
        type="button"
        data-test-id="range-clear"
        class="ms-auto flex h-7 items-center gap-1 rounded px-2 text-muted hover:bg-hover"
        @click="
          custom = '';
          mode = 'custom'
        "
      >
        {{ t.clear }}
      </button>
    </div>
    <div v-if="mode === 'custom'" class="flex flex-col gap-1">
      <input
        v-model="custom"
        data-test-id="range-input"
        class="h-8 w-full rounded-md border border-border bg-panel px-2 outline-none focus:border-[#0d99ff] aria-invalid:border-red-500"
        :aria-label="t.numbers"
        :aria-invalid="!parsed"
        :placeholder="t.example"
        maxlength="200000"
        dir="ltr"
        spellcheck="false"
      />
      <span v-if="!parsed" class="text-red-500" role="alert">{{ t.invalid }}</span>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-1 text-muted">
      <label v-if="skipped" class="flex h-6 items-center gap-1.5"
        ><input
          v-model="hidden"
          data-test-id="range-hidden"
          class="accent-[#ff5c16]"
          type="checkbox"
        />{{ t.skipped }} ({{ skipped }})</label
      >
      <span v-else>{{ t.slides }} · {{ slides.length }}</span>
      <div v-if="count > 1" class="flex items-center gap-1">
        <button
          type="button"
          :disabled="!page"
          class="flex size-6 items-center justify-center rounded hover:bg-hover disabled:opacity-30"
          :aria-label="t.previous"
          @click="page--"
        >
          <icon-lucide-chevron-left class="size-3.5" />
        </button>
        <span>{{ page + 1 }} / {{ count }}</span>
        <button
          type="button"
          :disabled="page >= count - 1"
          class="flex size-6 items-center justify-center rounded hover:bg-hover disabled:opacity-30"
          :aria-label="t.next"
          @click="page++"
        >
          <icon-lucide-chevron-right class="size-3.5" />
        </button>
      </div>
    </div>
    <div class="grid grid-cols-4 gap-x-3 gap-y-2.5">
      <button
        v-for="s in group"
        :key="s.id"
        class="group flex min-w-0 flex-col gap-1 disabled:opacity-45"
        type="button"
        :data-range-slide="s.number"
        :title="s.name"
        :aria-pressed="positions.has(s.id)"
        :disabled="s.skipped && !hidden"
        @click="pick(s.number)"
      >
        <span
          class="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-md border border-border bg-hover group-aria-pressed:border-[#ff5c16] group-aria-pressed:ring-1 group-aria-pressed:ring-[#ff5c16]"
        >
          <SlidesPanelThumbnail
            :url="() => urls.get(s.id)"
            :width="s.width"
            :height="s.height"
            class="max-h-full max-w-full"
            :class="s.width / s.height > 16 / 9 ? 'w-full' : 'h-full'"
            prefetch
            @visible="want(s.id, $event)"
          />
          <span
            v-if="positions.has(s.id)"
            class="absolute end-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#ff5c16] px-1 text-[10px] font-semibold text-white"
            >{{ positions.get(s.id) }}</span
          >
        </span>
        <span class="flex w-full min-w-0 items-center gap-1 text-start text-muted">
          <span class="shrink-0 font-medium text-surface">{{ s.number }}</span>
          <icon-lucide-eye-off v-if="s.skipped" class="size-3 shrink-0" :aria-label="t.hidden" />
          <span class="truncate">{{ s.name }}</span>
        </span>
      </button>
    </div>
    <div class="flex items-center gap-2 rounded-md bg-hover px-2.5 py-2" aria-live="polite">
      <template v-if="updated">
        <span>{{ t.updated }}</span>
        <button
          type="button"
          class="ms-auto px-2 font-medium hover:underline"
          @click="updated = false"
        >
          {{ t.retry }}
        </button>
      </template>
      <template v-else>
        <span class="shrink-0 font-medium">{{ t.order }}</span>
        <span class="truncate" data-test-id="range-order" :title="order" dir="ltr">{{
          order || t.none
        }}</span>
        <span class="ms-auto shrink-0 tabular-nums">{{ picked.length }} / {{ slides.length }}</span>
      </template>
    </div>
    <div class="flex flex-wrap items-center gap-1">
      <div class="flex gap-0.5 rounded-lg bg-hover p-0.5" role="group" :aria-label="t.format">
        <button
          v-for="f in formats"
          :key="f"
          type="button"
          :aria-pressed="format === f"
          class="h-7 rounded-md px-3 font-medium hover:bg-panel/60 aria-pressed:bg-panel aria-pressed:shadow-sm"
          :data-range-format="f"
          @click="format = f"
        >
          {{ f.toUpperCase() }}
        </button>
      </div>
      <select
        v-if="format === 'png'"
        v-model.number="scale"
        data-test-id="range-scale"
        class="ms-2 h-7 rounded-md border border-border bg-panel px-1"
        :aria-label="t.scale"
      >
        <option v-for="x in [0.5, 1, 1.5, 2, 3, 4]" :key="x" :value="x">{{ x }}×</option>
      </select>
      <span v-if="format === 'png'" class="ms-auto text-muted">{{ firstSize }}</span>
      <label v-if="format === 'pptx'" class="ms-auto flex items-center gap-1.5">
        <input
          v-model="notes"
          data-test-id="range-notes"
          class="accent-[#ff5c16]"
          type="checkbox"
        />{{ t.notes }}
      </label>
    </div>
    <p v-if="large" role="alert" class="text-red-500">{{ t.tooBig }}</p>
    <p v-else-if="format === 'png' && picked.length > 1" class="text-muted">{{ t.zip }}</p>
    <div class="flex items-center justify-between gap-2 border-t border-border pt-3">
      <button
        type="button"
        data-test-id="range-back"
        class="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-hover"
        @click="emit('back')"
      >
        <icon-lucide-chevron-left class="size-4" />{{ t.back }}
      </button>
      <button
        type="button"
        data-test-id="range-export"
        class="flex h-8 items-center gap-2 rounded-md bg-[#ff5c16] px-3 font-medium text-white hover:brightness-95 disabled:opacity-40"
        :disabled="!picked.length || updated || large"
        @click="submit"
      >
        <icon-lucide-download class="size-3.5" />{{ t.exportFile }} {{ format.toUpperCase() }}
      </button>
    </div>
  </div>
</template>

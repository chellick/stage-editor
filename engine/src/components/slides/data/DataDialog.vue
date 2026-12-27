<script setup lang="ts">
import { isEqual } from 'es-toolkit'
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef } from 'vue'

import { parseCells, cellsToText } from '@open-pencil/core/io/tabular'
import { colorToSRGBHex } from '@open-pencil/scene-graph/color'
import { CHART_KINDS } from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { readSheets } from '@/app/editor/slides/data/files'
import {
  chartPalettes,
  dataBounds,
  isRadial,
  seriesColor,
  sliceColor,
  setData,
  type GridDraft
} from '@/app/editor/slides/data/model'
import { columnName } from '@/app/editor/slides/data/ranges'
import { useDataDraft } from '@/app/editor/slides/data/use'
import { mediaSlide } from '@/app/editor/slides/media/actions'
import { toast } from '@/app/shell/ui'
import { stageError } from '@/app/stage/session'
import IconButton from '@/components/ui/button/IconButton.vue'
import { AppDialog } from '@/components/ui/dialog'

import DataGrid from './DataGrid.vue'
import DataPreview from './DataPreview.vue'

const { initial, target } = defineProps<{ initial: GridDraft; target?: string }>()
const emit = defineEmits<{ close: [] }>()
const editor = useEditorStore()
const t = useMessages('slideData')
const common = useMessages('common')
const {
  current,
  rows,
  table,
  merged,
  isTable,
  shape,
  row,
  col,
  sheets,
  sheet,
  sheetIndex,
  range,
  problem,
  result,
  error,
  undo,
  redo,
  past,
  future,
  change,
  resize,
  style,
  tint,
  swap,
  editGrid,
  merge,
  unmerge,
  pickSheet,
  importRange
} = useDataDraft(initial)
const kindOptions = [...CHART_KINDS, 'table'] as const
const chartOptions = ['legend', 'grid', 'values', 'markers'] as const
const optionLabels = {
  legend: 'legend',
  grid: 'gridlines',
  values: 'valueLabels',
  markers: 'markers'
} as const
function chartStyle(part: Partial<GridDraft['chart']>) {
  change({ chart: { ...current.value.chart, ...part } })
}
function categoryColor(index: number, color: string) {
  const colors = rows.value
    .slice(1)
    .map((_, i) => (i === index ? color : sliceColor(current.value, i)))
  chartStyle({ colors })
}
function recolor(colors: readonly string[]) {
  change({ colors: [...colors], chart: { ...current.value.chart, colors: [...colors] } })
}
function example(event: Event) {
  const value = field(event)
  const tdata = t.value
  const samples: Record<string, { kind: GridDraft['kind']; rows: string[][] }> = {
    trend: {
      kind: 'line',
      rows: [
        [tdata.metric, tdata.first, tdata.second],
        ['01', '32', '28'],
        ['02', '42', '35'],
        ['03', '39', '42'],
        ['04', '62', '50'],
        ['05', '74', '60'],
        ['06', '92', '72']
      ]
    },
    share: {
      kind: 'donut',
      rows: [
        [tdata.metric, tdata.first],
        ['A', '42'],
        ['B', '28'],
        ['C', '18'],
        ['D', '12']
      ]
    },
    compare: {
      kind: 'column',
      rows: [
        [tdata.metric, tdata.first, tdata.second],
        ['Q1', '32', '44'],
        ['Q2', '65', '54'],
        ['Q3', '52', '62'],
        ['Q4', '90', '80']
      ]
    }
  }
  const sample = samples[value]
  if (sample) {
    raw.value = null
    resize(sample.rows, '', { kind: sample.kind, office: undefined }, true)
  }
  if (event.target instanceof HTMLSelectElement) event.target.value = ''
}
const preview = computed(() => {
  const slide = mediaSlide(editor)
  const frame = target ? editor.graph.getNode(target) : null
  const paint = slide?.fills[0]
  const paper =
    paint?.type === 'SOLID'
      ? colorToSRGBHex(paint.color, editor.graph.documentColorSpace)
      : '#FFFFFF'
  const box =
    frame ??
    (slide && result.value.block
      ? dataBounds(slide, result.value.block)
      : { width: 1280, height: 720 })
  return { width: box.width, height: box.height, paper }
})
const source = useTemplateRef<HTMLInputElement>('source')
const grid = useTemplateRef<InstanceType<typeof DataGrid>>('grid')
const rawText = useTemplateRef<HTMLTextAreaElement>('rawText')
const raw = ref<string | null>(null)
const busy = ref(false)
const excel = ref(false)
const confirm = ref(false)
const radial = computed(() => isRadial(current.value.kind))
const label = computed(() =>
  target ? t.value.edit : isTable.value ? t.value.addTable : t.value.addChart
)
const rangeWidth = computed(() => grid.value?.range)
const canMerge = computed(() => {
  const region = rangeWidth.value
  return region && (region.x1 !== region.x0 || region.y1 !== region.y0)
})
const css =
  'h-7 min-w-0 rounded-md bg-hover px-2 text-2xs text-surface outline-none focus:ring-1 focus:ring-accent'
const menuItem =
  'flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 hover:bg-hover disabled:opacity-40'
const colorInput =
  'size-5 shrink-0 cursor-pointer appearance-none rounded-md border border-black/10 p-0 [&::-webkit-color-swatch]:rounded-[0.3rem] [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0'
let pending: AbortController | undefined
function field(event: Event) {
  const node = event.target
  return node instanceof HTMLInputElement || node instanceof HTMLSelectElement ? node.value : ''
}
function font(event: Event) {
  const size = Number(field(event))
  if (size >= 1 && size <= 2048) style({ fontSize: size })
  else if (event.target instanceof HTMLInputElement)
    event.target.value = String(table.value.fontSize)
}
function board(event: Event) {
  const value = field(event)
  if (value === 'all' || value === 'rows' || value === 'none') style({ lines: value })
}
function align(event: Event) {
  const value = field(event)
  if (value === 'left' || value === 'right' || value === 'auto' || value === 'center')
    style({ align: value })
}
function text() {
  raw.value = cellsToText(rows.value)
  void nextTick(() => {
    rawText.value?.focus()
    rawText.value?.select()
  })
}
function commitText() {
  if (raw.value === null) return true
  try {
    const values = parseCells(raw.value)
    if (!values.some((r) => r.some((s) => s.trim()))) {
      problem.value = t.value.invalid
      return false
    }
    resize(values, '', {}, true)
    raw.value = null
    void nextTick(() => grid.value?.reset())
    return true
  } catch {
    problem.value = t.value.format
    return false
  }
}
async function load(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  pending?.abort()
  const controller = new AbortController()
  pending = controller
  busy.value = true
  problem.value = ''
  try {
    const values = await readSheets(file, controller.signal)
    if (controller.signal.aborted) return
    raw.value = null
    excel.value = /\.xlsx$/i.test(file.name)
    sheets.value = values
    pickSheet(0)
    void nextTick(() => grid.value?.reset())
  } catch {
    if (!controller.signal.aborted) problem.value = t.value.format
  } finally {
    if (controller === pending) busy.value = false
  }
}
onBeforeUnmount(() => pending?.abort())
async function copy() {
  try {
    await navigator.clipboard.writeText(cellsToText(rows.value))
    toast.info(t.value.copied)
  } catch (error) {
    stageError(error)
  }
}
function close() {
  if (
    !confirm.value &&
    (!isEqual(initial, current.value) ||
      (raw.value !== null && raw.value !== cellsToText(rows.value)))
  )
    confirm.value = true
  else emit('close')
}
function submit() {
  if (!commitText() || !result.value.block || busy.value) return
  try {
    if (setData(editor, result.value.block, target)) emit('close')
    else problem.value = common.value.unavailable
  } catch (error) {
    stageError(error)
  }
}
function shortcut(event: KeyboardEvent) {
  if (!event.metaKey && !event.ctrlKey) return
  if (event.key === 'Enter') {
    event.preventDefault()
    submit()
  }
  if (event.code === 'KeyZ' && raw.value === null) {
    event.preventDefault()
    if (event.shiftKey) redo()
    else undo()
  }
}
function edit(axis: 'row' | 'column', direction: 'add' | 'remove' | 'previous' | 'next') {
  editGrid(axis, direction)
  void nextTick(() => grid.value?.focus(row.value, col.value))
}
</script>
<template>
  <AppDialog
    :open="true"
    size="xl"
    height="tall"
    :heading="label"
    :ui="{ body: 'flex flex-col p-0 text-2xs text-surface', content: 'min-h-[min(31rem,90vh)]' }"
    @update:open="!$event && close()"
    @keydown="shortcut"
  >
    <template #header-actions>
      <div class="me-1 flex items-center gap-1 text-2xs">
        <IconButton :label="t.undo" :disabled="!past.length" class="size-6" @click="undo"
          ><icon-lucide-undo-2 class="size-3.5"
        /></IconButton>
        <IconButton :label="t.redo" :disabled="!future.length" class="size-6" @click="redo"
          ><icon-lucide-redo-2 class="size-3.5"
        /></IconButton>
        <span class="mx-1 h-4 w-px bg-border"></span>
        <button
          type="button"
          class="flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 font-medium hover:bg-hover"
          data-test-id="data-import"
          :disabled="busy"
          @click="source?.click()"
        >
          <icon-lucide-file-spreadsheet class="size-3.5" />{{ t.open }}
        </button>
      </div>
    </template>
    <input
      ref="source"
      type="file"
      class="hidden"
      accept=".csv,.tsv,.xlsx,.txt"
      :aria-label="t.fileHint"
      @change="load"
    />
    <div class="flex min-h-0 flex-1">
      <div class="flex min-w-0 flex-1 flex-col gap-2.5 border-e border-border p-3.5">
        <div class="flex shrink-0 flex-wrap items-center gap-1">
          <button
            type="button"
            :class="menuItem"
            :aria-pressed="raw === null"
            class="font-medium aria-pressed:bg-hover"
            @click="commitText"
          >
            <icon-lucide-sheet class="size-3.5" />{{ t.grid }}
          </button>
          <button
            type="button"
            :class="menuItem"
            :aria-pressed="raw !== null"
            data-test-id="data-paste"
            class="font-medium aria-pressed:bg-hover"
            @click="raw === null && text()"
          >
            <icon-lucide-clipboard-paste class="size-3.5" />{{ t.paste }}
          </button>
          <span class="ms-auto flex items-center gap-1">
            <IconButton :label="t.copy" class="size-7" @click="copy"
              ><icon-lucide-copy class="size-3.5"
            /></IconButton>
            <IconButton
              :label="t.swap"
              data-test-id="transpose-data"
              class="size-7"
              :disabled="raw !== null || merged"
              @click="
                swap();
                grid?.reset()
              "
              ><icon-lucide-repeat-2 class="size-4"
            /></IconButton>
          </span>
        </div>
        <div v-if="sheet && raw === null" class="flex shrink-0 flex-wrap items-center gap-2">
          <select
            :value="sheetIndex"
            :class="css"
            class="min-w-20 flex-1"
            :aria-label="t.sheet"
            data-test-id="data-sheet"
            @change="
              pickSheet(Number(field($event)));
              grid?.reset()
            "
          >
            <option v-for="(entry, i) in sheets" :key="i" :value="i">{{ entry.name }}</option>
          </select>
          <label class="flex items-center gap-1.5"
            ><span>{{ t.range }}</span>
            <input
              v-model="range"
              dir="ltr"
              data-test-id="data-range"
              :class="css"
              class="w-24"
              @keydown.enter.prevent="importRange() && grid?.reset()"
            />
          </label>
          <button
            type="button"
            :class="menuItem"
            class="border border-border"
            data-test-id="data-use"
            @click="importRange() && grid?.reset()"
          >
            {{ t.selectRange }}
          </button>
        </div>
        <template v-if="raw === null">
          <DataGrid
            ref="grid"
            v-model:row="row"
            v-model:col="col"
            :rows="rows"
            :merged="merged"
            :bad="result.bad"
            @change="resize"
            @problem="problem = $event"
          />
          <div class="flex shrink-0 flex-wrap items-center gap-1">
            <span
              class="me-auto min-w-9 rounded-md bg-hover px-2 py-1 text-center font-medium tabular-nums"
              :title="t.select"
              >{{ columnName(col) }}{{ row + 1 }}</span
            >
            <button
              type="button"
              :class="menuItem"
              :disabled="merged"
              data-test-id="data-more-row"
              @click="edit('row', 'add')"
            >
              <icon-lucide-rows-3 class="size-3.5" />{{ t.addRow }}
            </button>
            <IconButton
              :label="t.removeRow"
              class="size-6"
              :disabled="merged || shape.h < 2"
              @click="edit('row', 'remove')"
              ><icon-lucide-minus class="size-3"
            /></IconButton>
            <IconButton
              :label="t.moveUp"
              class="size-6"
              :disabled="merged || row === 0"
              @click="edit('row', 'previous')"
              ><icon-lucide-arrow-up class="size-3.5"
            /></IconButton>
            <IconButton
              :label="t.moveDown"
              class="size-6"
              :disabled="merged || row === shape.h - 1"
              @click="edit('row', 'next')"
              ><icon-lucide-arrow-down class="size-3.5"
            /></IconButton>
            <span class="mx-1 h-4 w-px bg-border"></span>
            <button
              type="button"
              :class="menuItem"
              :disabled="merged"
              data-test-id="data-more-col"
              @click="edit('column', 'add')"
            >
              <icon-lucide-columns-3 class="size-3.5" />{{ t.addColumn }}
            </button>
            <IconButton
              :label="t.removeColumn"
              class="size-6"
              :disabled="merged || shape.w < 2"
              @click="edit('column', 'remove')"
              ><icon-lucide-minus class="size-3"
            /></IconButton>
            <IconButton
              :label="t.moveLeft"
              class="size-6"
              :disabled="merged || col === 0"
              @click="edit('column', 'previous')"
              ><icon-lucide-arrow-left class="size-3.5"
            /></IconButton>
            <IconButton
              :label="t.moveRight"
              class="size-6"
              :disabled="merged || col === shape.w - 1"
              @click="edit('column', 'next')"
              ><icon-lucide-arrow-right class="size-3.5"
            /></IconButton>
          </div>
        </template>
        <template v-else>
          <textarea
            v-model="raw"
            ref="rawText"
            data-test-id="data-text"
            class="min-h-24 flex-1 resize-none rounded-md border border-border bg-hover p-3 font-mono text-xs leading-5 whitespace-pre outline-none focus:border-accent"
            dir="ltr"
            :spellcheck="false"
            :aria-label="t.rawHint"
          />
          <div class="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              class="h-7 rounded-lg bg-hover px-3 text-2xs font-medium"
              data-test-id="data-update"
              @click="commitText"
            >
              {{ t.applyText }}
            </button>
            <button
              type="button"
              :class="menuItem"
              @click="
                raw = null;
                problem = ''
              "
            >
              {{ common.cancel }}
            </button>
          </div>
        </template>
        <div class="shrink-0 text-pretty text-muted">
          <p>
            {{
              raw !== null
                ? t.rawHint
                : merged
                  ? t.merged
                  : isTable
                    ? t.tableRows
                    : radial
                      ? t.radial
                      : t.chartRows
            }}
          </p>
          <p v-if="sheet && excel">{{ t.savedValues }}</p>
        </div>
      </div>
      <div class="flex min-h-0 w-[min(38vw,24rem)] shrink-0 flex-col gap-3 overflow-hidden p-3.5">
        <DataPreview :block="result.block" v-bind="preview" />
        <div class="grid shrink-0 grid-cols-7 gap-0.5 rounded-lg bg-hover p-0.5">
          <IconButton
            v-for="item in kindOptions"
            :key="item"
            :label="t[item]"
            :active="current.kind === item"
            :data-kind="item"
            class="h-7 w-full rounded-md aria-pressed:bg-panel aria-pressed:text-accent aria-pressed:shadow-xs"
            @click="change({ kind: item })"
          >
            <icon-lucide-chart-column v-if="item === 'column'" class="size-3.5" />
            <icon-lucide-chart-bar v-else-if="item === 'bar'" class="size-3.5" />
            <icon-lucide-chart-line v-else-if="item === 'line'" class="size-3.5" />
            <icon-lucide-chart-area v-else-if="item === 'area'" class="size-3.5" />
            <icon-lucide-chart-pie v-else-if="item === 'pie'" class="size-3.5" />
            <icon-lucide-donut v-else-if="item === 'donut'" class="size-3.5" />
            <icon-lucide-table-2 v-else class="size-3.5" />
          </IconButton>
        </div>
        <div class="flex min-h-0 flex-col gap-3 overflow-y-auto pb-2 [&>*]:shrink-0">
          <template v-if="!isTable">
            <select
              :class="css"
              class="w-full"
              :aria-label="t.examples"
              data-test-id="data-examples"
              value=""
              @change="example"
            >
              <option value="" disabled>{{ t.examples }}</option>
              <option value="trend">{{ t.exampleTrend }}</option>
              <option value="share">{{ t.exampleShare }}</option>
              <option value="compare">{{ t.exampleCompare }}</option>
            </select>
            <label class="flex flex-col gap-1.5">
              <span class="font-semibold">{{ t.title }}</span>
              <input
                :value="current.title"
                data-test-id="data-title"
                :class="css"
                :maxlength="2048"
                @input="change({ title: field($event) }, 'title')"
              />
            </label>
            <div class="flex flex-col gap-2.5 border-t border-border pt-3">
              <h4 class="font-semibold">{{ t.appearance }}</h4>
              <div class="grid grid-cols-2 gap-2">
                <label
                  v-for="key in chartOptions"
                  :key="key"
                  v-show="
                    (key !== 'markers' || current.kind === 'line' || current.kind === 'area') &&
                    (key !== 'grid' || !radial)
                  "
                  class="flex items-center gap-2"
                >
                  <input
                    type="checkbox"
                    class="accent-[#ff5c16]"
                    :data-chart-option="key"
                    :checked="current.chart[key]"
                    @change="chartStyle({ [key]: !current.chart[key] })"
                  />{{ t[optionLabels[key]] }}
                </label>
              </div>
              <label class="flex flex-col gap-1.5"
                >{{ t.numberFormat }}
                <select
                  :class="css"
                  :value="current.chart.format"
                  data-test-id="data-number-format"
                  @change="
                    chartStyle({ format: field($event) === 'percent' ? 'percent' : 'number' })
                  "
                >
                  <option value="number">{{ t.plainNumbers }}</option>
                  <option value="percent">{{ t.percentFormat }}</option>
                </select>
              </label>
              <div class="flex flex-col gap-1.5">
                <span>{{ t.palette }}</span>
                <div class="flex gap-2">
                  <button
                    v-for="scheme in chartPalettes"
                    :key="scheme.id"
                    type="button"
                    class="flex flex-1 items-center justify-center gap-0.5 rounded-md border border-border p-2 hover:bg-hover"
                    :title="t[scheme.id]"
                    :aria-label="t[scheme.id]"
                    :data-chart-palette="scheme.id"
                    @click="recolor(scheme.colors)"
                  >
                    <span
                      v-for="color in scheme.colors.slice(0, 4)"
                      :key="color"
                      class="h-4 w-3 rounded-sm"
                      :style="{ backgroundColor: color }"
                    />
                  </button>
                </div>
              </div>
            </div>
            <h4 class="font-semibold">{{ radial ? t.categoryColors : t.data }}</h4>
            <div class="flex flex-col gap-1">
              <label
                v-for="(name, i) in radial
                  ? rows.slice(1).map((row) => row[0])
                  : rows[0].slice(1, 33)"
                :key="i"
                class="flex h-7 items-center gap-2"
              >
                <input
                  type="color"
                  :class="colorInput"
                  :value="radial ? sliceColor(current, i) : seriesColor(current.colors, i)"
                  :aria-label="t.seriesColor + ' ' + (i + 1)"
                  :data-series="i"
                  @change="radial ? categoryColor(i, field($event)) : tint(i, field($event))"
                />
                <span class="truncate">{{ name || t.data + ' ' + (i + 1) }}</span>
              </label>
            </div>
          </template>
          <template v-else>
            <div class="flex flex-col gap-2.5">
              <label class="flex items-center gap-2"
                ><input
                  type="checkbox"
                  class="accent-[#ff5c16]"
                  :checked="table.header"
                  @change="style({ header: !table.header })"
                />{{ t.header }}</label
              >
              <label class="flex items-center gap-2"
                ><input
                  type="checkbox"
                  class="accent-[#ff5c16]"
                  :checked="table.banded"
                  @change="style({ banded: !table.banded })"
                />{{ t.banded }}</label
              >
              <label v-if="table.header" class="flex items-center justify-between gap-2"
                >{{ t.color
                }}<input
                  type="color"
                  :class="colorInput"
                  :value="table.color"
                  @change="style({ color: field($event) })"
              /></label>
              <label class="flex items-center justify-between gap-2"
                >{{ t.fontSize
                }}<input
                  type="number"
                  :class="css"
                  class="w-16"
                  min="1"
                  max="2048"
                  :value="table.fontSize"
                  @change="font"
              /></label>
              <label class="flex items-center justify-between gap-2"
                >{{ t.rule
                }}<select :class="css" class="w-28" :value="table.lines" @change="board">
                  <option value="all">{{ t.all }}</option>
                  <option value="rows">{{ t.horizontal }}</option>
                  <option value="none">{{ t.none }}</option>
                </select></label
              >
              <label class="flex items-center justify-between gap-2"
                >{{ t.align
                }}<select :class="css" class="w-28" :value="table.align" @change="align">
                  <option
                    v-for="key in ['auto', 'left', 'center', 'right'] as const"
                    :key="key"
                    :value="key"
                  >
                    {{ t[key] }}
                  </option>
                </select></label
              >
              <button
                v-if="merged"
                type="button"
                :class="menuItem"
                data-test-id="data-unmerge"
                @click="unmerge"
              >
                {{ t.unmerge }}
              </button>
              <button
                v-else
                type="button"
                :class="menuItem"
                data-test-id="data-merge"
                :disabled="!canMerge"
                @click="rangeWidth && merge(rangeWidth)"
              >
                {{ t.merge }}
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>
    <template #footer-start>
      <p v-if="confirm" class="text-xs font-medium text-surface">{{ t.discard }}</p>
      <p v-else-if="error" role="alert" data-test-id="data-error" class="text-2xs text-red-500">
        {{ error }}
      </p>
      <span v-else class="text-2xs text-muted"
        >{{ t.rows }} {{ shape.h }}　 {{ t.columns }} {{ shape.w }}</span
      >
    </template>
    <template #footer>
      <button
        type="button"
        class="h-8 rounded-md border border-border px-3 text-2xs font-medium hover:bg-hover"
        @click="confirm ? (confirm = false) : close()"
      >
        {{ common.cancel }}
      </button>
      <button
        v-if="confirm"
        type="button"
        class="h-8 rounded-md bg-red-600 px-3 text-2xs font-medium text-white hover:bg-red-700"
        @click="emit('close')"
      >
        {{ t.discardYes }}
      </button>
      <button
        v-else
        type="button"
        data-test-id="data-apply"
        :disabled="busy || (!result.block && raw === null)"
        class="h-8 rounded-md bg-[#ff5c16] px-3 text-2xs font-medium text-white hover:bg-[#e34602] disabled:opacity-40"
        @click="submit"
      >
        {{ target ? common.apply : t.insert }}
      </button>
    </template>
  </AppDialog>
</template>

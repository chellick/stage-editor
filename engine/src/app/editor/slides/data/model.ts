import * as v from 'valibot'

import type { Editor } from '@open-pencil/core'
import {
  PIE_COLORS,
  detachChart,
  detachTable,
  isChartMark,
  isTableCell,
  readChart,
  readTable,
  renderChart,
  renderTable,
  type ChartData
} from '@open-pencil/core/io'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  chartSchema,
  tableSchema,
  TABLE_LIMITS,
  type SlideTable
} from '@open-pencil/scene-graph/slides'
import { messageStores } from '@open-pencil/vue/i18n'

import { canEditMedia, mediaSlide } from '@/app/editor/slides/media/actions'
import { slideTheme } from '@/app/editor/slides/themes'
import { palette } from '@/app/editor/slides/themes/presets'

export type DataKind = 'table' | ChartData['kind']
export interface GridDraft {
  kind: DataKind
  rows: string[][]
  colors: string[]
  title: string
  chart: NonNullable<ChartData['style']>
  office?: ChartData['office']
  table: Omit<SlideTable, 'rows'>
}
export type DataBlock = { type: 'chart'; values: ChartData } | { type: 'table'; values: SlideTable }
export type DataTarget = { node: SceneNode; block: DataBlock }
export const chartPalettes = [
  { id: 'ocean', colors: ['#455ADC', '#249886', '#E9AE57', '#C77F9F', '#7C91AB', '#A191D1'] },
  { id: 'warm', colors: ['#D5663B', '#E7AD52', '#A05F72', '#62877D', '#596C98', '#A09678'] },
  { id: 'mono', colors: ['#35479C', '#697ACB', '#98A6DD', '#BFC5E7', '#8895B0', '#687695'] }
] as const
const cycle = chartPalettes[0].colors
export function seriesColor(colors: string[], index: number) {
  return colors[index] ?? cycle[index % cycle.length]
}
export function sliceColor(model: GridDraft, index: number) {
  const colors = model.chart.colors?.length ? model.chart.colors : model.office?.colors
  return colors?.length
    ? colors[index % colors.length]
    : index
      ? PIE_COLORS[(index - 1) % PIE_COLORS.length]
      : seriesColor(model.colors, 0)
}
export function readData(node: SceneNode): DataBlock | null {
  const chart = readChart(node)
  if (chart) return { type: 'chart', values: chart }
  const table = readTable(node)
  return table ? { type: 'table', values: table } : null
}
export function selectedData(editor: Editor): DataTarget | null {
  const [id, ...others] = editor.state.selectedIds
  if (!id || others.length) return null
  let result: DataTarget | null = null
  const node = editor.graph.closest(id, (n) => n.type === 'FRAME' && !!readData(n))
  const block = node && readData(node)
  if (node && block) result = { node, block }
  return result
}
export function isRadial(kind: DataKind) {
  return kind === 'pie' || kind === 'donut'
}
export function draft(editor: Editor, kind: DataKind, source?: DataBlock): GridDraft {
  const t = messageStores.slideData.get()
  const theme = slideTheme(editor.graph, mediaSlide(editor))
  const colors =
    theme.id === 'local'
      ? [...cycle]
      : ['accent', 'teal', 'flame', 'pink', 'blue', 'orange', 'green', 'purple'].map((key) =>
          palette(theme, key)
        )
  const base: GridDraft = {
    kind,
    colors,
    title: '',
    chart: { legend: true, grid: true, values: false, markers: true, format: 'number' },
    rows: [
      [t.metric, t.first, t.second],
      ['Q1', '32', '44'],
      ['Q2', '65', '54'],
      ['Q3', '52', '62'],
      ['Q4', '90', '80']
    ],
    table: {
      align: 'auto',
      fontSize: 34,
      color: colors[0],
      lines: 'rows',
      header: true,
      banded: true
    }
  }
  if (source?.type === 'table') {
    const { rows, ...table } = source.values
    return { ...base, table, rows: rows.map((row) => [...row]) }
  }
  if (source?.type === 'chart') {
    const { labels, series, title } = source.values
    const rows = [
      [t.metric, ...series.map((row) => row.name)],
      ...labels.map((label, i) => [label, ...series.map((row) => String(row.values[i]))])
    ]
    return {
      ...base,
      rows,
      title,
      colors: series.map((row) => row.color),
      chart:
        source.values.style ??
        (source.values.office
          ? {
              legend: source.values.office.legend !== 'none',
              grid: !!source.values.office.grid,
              values: !!source.values.office.showValues,
              markers: !!source.values.office.marker,
              format: source.values.office.percentAxis ? 'percent' : 'number'
            }
          : base.chart),
      office: source.values.office
    }
  }
  return base
}
export function parseNumber(value: string) {
  let raw = value
    .trim()
    .replaceAll(/[\u00A0\s\u202f]/g, '')
    .replace('−', '-')
    .replace(/%$/, '')
  if (!raw) return null
  if (raw.includes(',') && raw.includes('.')) {
    raw =
      raw.lastIndexOf(',') > raw.lastIndexOf('.')
        ? raw.replaceAll('.', '').replace(',', '.')
        : raw.replaceAll(',', '')
  } else if (/^[-+]?\d{1,3}(,\d{3}){2,}$/.test(raw)) raw = raw.replaceAll(',', '')
  else raw = raw.replace(',', '.')
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) return null
  const number = Number(raw)
  return Number.isFinite(number) && Math.abs(number) <= 1e100 ? number : null
}

export function asBlock(model: GridDraft): { block?: DataBlock; error: string; bad: Set<string> } {
  const t = messageStores.slideData.get()
  const { kind, rows } = model
  const bad = new Set<string>()
  const h = rows.length,
    w = rows[0]?.length ?? 0
  if (rows.some((row) => row.some((value) => value.length > TABLE_LIMITS.characters)))
    return { error: t.fieldLimit, bad }
  if (kind === 'table') {
    const checked = v.safeParse(tableSchema, { ...model.table, rows })
    if (!checked.success) return { error: t.tableLimit, bad }
    return { block: { type: 'table', values: checked.output }, error: '', bad }
  }
  if (w < 2 || h < 2 || h > 1001 || w > 33 || (w - 1) * (h - 1) > 5000)
    return { error: t.chartLimit, bad }
  const series = rows[0].slice(1).map((name, col) => ({
    name: name.trim() || t.data + ' ' + (col + 1),
    color: seriesColor(model.colors, col),
    values: rows.slice(1).map((row, idx) => {
      const value = parseNumber(row[col + 1] ?? '')
      if (value === null || (isRadial(kind) && col === 0 && value < 0))
        bad.add(idx + 1 + ':' + (col + 1))
      return value ?? 0
    })
  }))
  if (isRadial(kind) && !series[0].values.some((value) => value > 0))
    return { error: t.radial, bad }
  if (bad.size) return { error: isRadial(kind) ? t.radial : t.invalid, bad }
  const office = model.office
    ? {
        ...model.office,
        legend: model.chart.legend
          ? model.office.legend === 'none'
            ? 'b'
            : model.office.legend
          : 'none',
        showValues: model.chart.values,
        marker: model.chart.markers,
        percentAxis: model.chart.format === 'percent',
        grid: model.chart.grid ? (model.office.grid ?? '#e9eaf0') : undefined,
        colors: model.chart.colors ?? model.office.colors
      }
    : undefined
  const checked = v.safeParse(chartSchema, {
    kind,
    title: model.title,
    labels: rows.slice(1).map((row) => row[0]),
    series,
    style: model.chart,
    office
  })
  return checked.success
    ? { block: { type: 'chart', values: checked.output }, error: '', bad }
    : { error: t.chartLimit, bad }
}
export function renderData(graph: SceneGraph, node: SceneNode, block: DataBlock) {
  const before = readData(node)
  if (before && before.type !== block.type) {
    if (before.type === 'chart') detachChartAndRemoveMarks(graph, node)
    else detachTableAndRemoveCells(graph, node)
  }
  if (block.type === 'chart') renderChart(graph, node, block.values)
  else renderTable(graph, node, block.values)
}
function detachTableAndRemoveCells(graph: SceneGraph, node: SceneNode) {
  const prior = graph.getChildren(node.id).filter(isTableCell)
  detachTable(graph, node)
  for (const old of prior) graph.deleteNode(old.id)
}
function detachChartAndRemoveMarks(graph: SceneGraph, node: SceneNode) {
  const prior = graph.getChildren(node.id).filter(isChartMark)
  detachChart(graph, node)
  for (const old of prior) graph.deleteNode(old.id)
}
export function dataBounds(slide: Pick<SceneNode, 'width' | 'height'>, block: DataBlock) {
  const ratio = Math.min(slide.width / 1920, slide.height / 1080)
  const width = 1360 * ratio
  const height =
    (block.type === 'chart' ? 740 : Math.min(880, Math.max(260, block.values.rows.length * 106))) *
    ratio
  return { x: (slide.width - width) / 2, y: (slide.height - height) / 2, width, height }
}
export function setData(editor: Editor, block: DataBlock, target?: string) {
  const graph = editor.graph
  const original = target ? graph.getNode(target) : null
  const slide = original
    ? graph.closest(original.id, (n) => n.type === 'SLIDE')
    : mediaSlide(editor)
  if (!canEditMedia(editor, slide) || graph.pageOf(slide.id) !== editor.state.currentPageId)
    return false
  if (target && (!original || !readData(original) || !canEditMedia(editor, original))) return false
  const t = messageStores.slideData.get()
  const name = block.type === 'chart' ? block.values.title || t.chart : t.table
  editor.recordEdit(
    { label: original ? t.edit : name, selection: 'restore', ownStep: true },
    () => {
      const frame =
        original ??
        graph.createNode('FRAME', slide.id, {
          ...dataBounds(slide, block),
          name,
          fills: [],
          clipsContent: false
        })
      renderData(graph, frame, block)
      editor.setTool('SELECT')
      editor.select([frame.id])
    }
  )
  editor.requestRender()
  return true
}
export function detachData(editor: Editor, target: string) {
  const node = editor.graph.getNode(target)
  if (!canEditMedia(editor, node)) return
  const block = readData(node)
  if (!block) return
  editor.recordEdit(
    { label: messageStores.slideData.get().detach, selection: 'keep', ownStep: true },
    () => {
      if (block.type === 'chart') detachChart(editor.graph, node)
      else detachTable(editor.graph, node)
    }
  )
  editor.requestRender()
}

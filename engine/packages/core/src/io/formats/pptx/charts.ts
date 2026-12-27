import type PptxGenJS from 'pptxgenjs'
import * as v from 'valibot'

import type { SceneNode } from '@open-pencil/scene-graph'
import { colorToHex } from '@open-pencil/scene-graph/color'
import { chartSchema } from '@open-pencil/scene-graph/slides'

import { chartSliceColor, readChart, type ChartData } from '#core/io/chart'

import { chartFormat } from './chart-format'
import { nodeBox, type PPTXGeometryContext } from './geometry'
import { officeChartStyle } from './import/chart-format'
import type { SlideContext } from './import/context'
import { color } from './import/theme'
import {
  all,
  EXTRA,
  attr,
  child,
  children,
  find,
  num,
  reference,
  type Element,
  type Parent,
  type Part
} from './opc'
import { objectName, type PowerPointSlide } from './pictures'

const PPTX_CHARTS: Record<ChartData['kind'], PptxGenJS.CHART_NAME> = {
  bar: 'bar',
  column: 'bar',
  line: 'line',
  area: 'area',
  pie: 'pie',
  donut: 'doughnut'
}

export function chartObject(
  ctx: PPTXGeometryContext & { slide: PptxGenJS.Slide; page: PowerPointSlide },
  node: SceneNode
) {
  const data = readChart(node)
  if (!data || node.rotation || node.flipX || node.flipY) return false
  const chartType = PPTX_CHARTS[data.kind]
  const radial = data.kind === 'donut' || data.kind === 'pie'
  const source = radial ? data.series.slice(0, 1) : data.series
  const series = source.map((row) => ({
    name: row.name,
    labels: [...data.labels],
    values: [...row.values]
  }))
  const colors = radial
    ? data.labels.map((_, i) => chartSliceColor(data, i))
    : source.map((row) => row.color)
  ctx.slide.addChart(chartType, series, {
    ...nodeBox(ctx, node),
    objectName: objectName(ctx.page, node),
    chartColors: colors.map((color) => color.slice(1)),
    title: data.title,
    showTitle: !!data.title,
    showLegend: radial || series.length > 1,
    barDir: data.kind === 'bar' ? 'bar' : 'col',
    showPercent: radial,
    holeSize: 60,
    titleFontFace: 'Inter',
    titleFontSize: 22,
    legendFontFace: 'Inter',
    legendFontSize: 12,
    legendPos: radial ? 'r' : 'b',
    catAxisLabelFontFace: 'Inter',
    valAxisLabelFontFace: 'Inter',
    catAxisLabelFontSize: 11,
    valAxisLabelFontSize: 11,
    ...(data.style
      ? {
          showLegend: data.style.legend && (radial || series.length > 1),
          showValue: data.style.values,
          showPercent: radial && !data.style.values,
          lineDataSymbol: data.style.markers ? ('circle' as const) : ('none' as const),
          valGridLine: data.style.grid
            ? { color: 'E9EAF0', size: 0.7 }
            : { style: 'none' as const },
          ...(data.style.format === 'percent'
            ? { valAxisLabelFormatCode: '0%', dataLabelFormatCode: '0%' }
            : {})
        }
      : {}),
    ...(data.office ? chartFormat(ctx, data.office) : {})
  })
  return true
}

function categories(container: Parent) {
  const values: string[] = []
  for (const point of all(container, 'pt')) {
    const index = num(point, 'idx', values.length)
    if (index >= 0 && index < 1000 && Number.isInteger(index))
      values[index] = child(point, 'v')?.textContent ?? ''
  }
  return values
}

function chartKind(node: Element): ChartData['kind'] {
  const type = node.localName ?? ''
  if (type === 'doughnutChart') return 'donut'
  if (type.startsWith('pie')) return 'pie'
  if (type.startsWith('line')) return 'line'
  if (type.startsWith('area')) return 'area'
  if (type.startsWith('bar') && attr(child(node, 'barDir'), 'val') === 'bar') return 'bar'
  return 'column'
}

function readSeries(ctx: SlideContext, element: Element, index: number) {
  const cache = child(element, 'val') ?? child(element, 'yVal')
  const values = categories(cache).map((raw) => {
    const value = Number(raw)
    return Number.isFinite(value) && Math.abs(value) <= 1e100 ? value : 0
  })
  const title = find(child(element, 'tx'), 'v')?.textContent ?? ''
  const paint =
    find(child(element, 'spPr'), 'solidFill') ?? find(child(element, 'dPt'), 'solidFill')
  return {
    name: title.slice(0, 2048),
    values,
    color: colorToHex(color(ctx, paint, 'accent' + ((index % 6) + 1)))
  }
}

/** Office stores the plotted data in the chart XML. No spreadsheet macros, formulas,
 * remote data connections or linked workbooks are opened to draw it. */
export function chartData(ctx: SlideContext, part: Part, shape: Element): ChartData | undefined {
  const ref = reference(find(shape, 'chart'))
  if (!ref) return
  const chart = ctx.archive.read(part.rels.get(ref)?.file)
  const plot = find(chart?.root, 'plotArea')
  const element = children(plot).find((node) => node.localName?.endsWith('Chart'))
  if (!chart || !element) return
  const rows = children(element, 'ser')
  if (!rows.length || rows.length > 32) return
  const series = rows.map((entry, i) => readSeries(ctx, entry, i))
  const count = series.reduce((max, row) => Math.max(max, row.values.length), 0)
  if (!count || count * series.length > 5000) return
  for (const row of series) row.values = Array.from({ length: count }, (_, i) => row.values[i] ?? 0)
  const names = categories(child(rows[0], 'cat') ?? child(rows[0], 'xVal'))
  const labels = Array.from({ length: count }, (_, i) => (names[i] ?? String(i + 1)).slice(0, 2048))
  const titleNode = child(child(chart?.root, 'chart'), 'title')
  const title =
    all(titleNode, 't')
      .map((node) => node.textContent)
      .join('') ||
    find(titleNode, 'v')?.textContent ||
    ''
  const data: ChartData = { kind: chartKind(element), labels, title: title.slice(0, 2048), series }
  const marker = shape.getElementsByTagNameNS(EXTRA, 'chart').item(0)
  if (!marker || attr(marker, 'office') !== '0')
    data.office = officeChartStyle(ctx, chart.root, element, data)
  const storedStyle = marker && attr(marker, 'style')
  if (storedStyle) {
    try {
      const checked = v.safeParse(chartSchema, { ...data, style: JSON.parse(storedStyle) })
      if (checked.success) data.style = checked.output.style
    } catch {
      /* An optional Stage appearance never prevents importing chart values. */
    }
  }
  return data
}

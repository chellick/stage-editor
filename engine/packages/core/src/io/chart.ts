import * as v from 'valibot'

import type { SceneGraph, SceneNode, VectorNetwork } from '@open-pencil/scene-graph'
import { colorToFill, readableForeground } from '@open-pencil/scene-graph/color'
import {
  OPEN_PENCIL_PLUGIN_DATA,
  hasPluginData,
  readPluginData,
  withPluginData
} from '@open-pencil/scene-graph/plugin-data'
import type { Rect as Box, Vector } from '@open-pencil/scene-graph/primitives'
import { chartSchema } from '@open-pencil/scene-graph/slides'

import { drawOfficeChart } from './chart-office'

export type ChartData = v.InferOutput<typeof chartSchema>
const chart = OPEN_PENCIL_PLUGIN_DATA.chart
const mark = OPEN_PENCIL_PLUGIN_DATA.chartMark

export function readChart(node: SceneNode): ChartData | null {
  return node.type === 'FRAME' ? (readPluginData(node.pluginData, chart) ?? null) : null
}

export function isChartMark(node: SceneNode) {
  return hasPluginData(node.pluginData, mark)
}

export function detachChart(graph: SceneGraph, frame: SceneNode) {
  if (!readChart(frame)) return
  graph.updateNode(frame.id, { pluginData: withPluginData(frame.pluginData, chart, undefined) })
  for (const node of graph.getChildren(frame.id)) {
    if (isChartMark(node))
      graph.updateNode(node.id, {
        pluginData: withPluginData(node.pluginData, mark, undefined),
        locked: false
      })
  }
}

function pen(graph: SceneGraph, frame: SceneNode, office?: ChartData['office']) {
  const bg = graph.closest(frame.id, (node) =>
    node.fills.some((f) => f.type === 'SOLID' && f.visible && f.opacity > 0.5)
  )
  const solid = bg?.fills.find((f) => f.type === 'SOLID' && f.visible && f.opacity > 0.5)
  const dark = solid && readableForeground(solid.color).r > 0.5
  const ink = dark ? '#f4f4f5' : '#202124'
  const muted = dark ? '#bcbcc9' : '#737582'
  const grid = dark ? '#393946' : '#e9eaf0'
  const titleWeight = office ? 700 : 650
  const bodyWeight = office ? 400 : 450
  const titleInk = office?.titleColor ?? ink
  const bodyInk = office?.ink ?? muted
  const fill = (color: string) => colorToFill(color, graph.documentColorSpace)
  function layer(type: SceneNode['type'], name: string, props: Partial<SceneNode>) {
    graph.createNode(type, frame.id, {
      name,
      ...props,
      locked: true,
      horizontalConstraint: 'SCALE',
      verticalConstraint: 'SCALE',
      pluginData: withPluginData([], mark, true)
    })
  }
  function rect(name: string, color: string, x: number, y: number, width: number, height: number) {
    if (width > 0 && height > 0)
      layer('RECTANGLE', name, { x, y, width, height, fills: [fill(color)] })
  }
  function text(
    value: string,
    x: number,
    y: number,
    width: number,
    height: number,
    size: number,
    align: SceneNode['textAlignHorizontal'] = 'LEFT',
    bold = false,
    ink?: string
  ) {
    if (!value || width <= 0 || height <= 0) return
    const fontSize = Math.max(
      1,
      Math.max(size * 0.72, Math.min(size, width / (Math.max(1, value.length) * 0.52)))
    )
    layer('TEXT', value, {
      x,
      y,
      width,
      height,
      text: value,
      fontFamily: office?.font || 'Inter',
      fontSize,
      fontWeight: bold ? titleWeight : bodyWeight,
      textAlignHorizontal: align,
      textAlignVertical: 'CENTER',
      textAutoResize: 'NONE',
      fills: [fill(ink ?? (bold ? titleInk : bodyInk))],
      maxLines: 1,
      textTruncation: 'ENDING'
    })
  }
  return { layer, rect, text, fill, grid }
}
export type ChartPen = ReturnType<typeof pen>
type Canvas = ChartPen

function path(points: Vector[], closed: boolean): VectorNetwork {
  const count = points.length - (closed ? 0 : 1)
  const segments = Array.from({ length: count }, (_, index) => ({
    start: index,
    end: (index + 1) % points.length,
    tangentStart: { x: 0, y: 0 },
    tangentEnd: { x: 0, y: 0 }
  }))
  return {
    vertices: points,
    segments,
    regions: closed ? [{ windingRule: 'NONZERO', loops: [segments.map((_, i) => i)] }] : []
  }
}

function curve(
  draw: Canvas,
  box: Box,
  series: ChartData['series'][number],
  points: Vector[],
  baseline: number,
  area: boolean,
  size: number,
  markers: boolean
) {
  const fill = draw.fill(series.color)
  if (area && points.length > 1) {
    const vertices = [...points, { x: box.width, y: baseline }, { x: 0, y: baseline }]
    draw.layer('VECTOR', series.name, {
      ...box,
      vectorNetwork: path(vertices, true),
      fills: [{ ...fill, opacity: 0.14 }]
    })
  }
  if (points.length > 1) {
    draw.layer('VECTOR', series.name, {
      ...box,
      vectorNetwork: path(points, false),
      fills: [],
      strokes: [{ ...fill, weight: size * 0.12, align: 'CENTER', join: 'ROUND', cap: 'ROUND' }]
    })
  }
  if (markers && points.length <= 40)
    for (const [index, point] of points.entries()) {
      const r = size * 0.16
      draw.layer('ELLIPSE', String(series.values[index]), {
        x: box.x + point.x - r,
        y: box.y + point.y - r,
        width: 2 * r,
        height: 2 * r,
        fills: [fill]
      })
    }
}

function numberText(value: number, percent = false): string {
  if (percent) return numberText(value * 100) + '%'
  return Number(value.toPrecision(4)).toLocaleString('en-US', {
    maximumSignificantDigits: 4,
    notation: Math.abs(value) >= 10000 ? 'compact' : 'standard'
  })
}

function plot(draw: Canvas, bounds: Box, data: ChartData, size: number) {
  const horizontal = data.kind === 'bar'
  const line = data.kind === 'line' || data.kind === 'area'
  // Give long category names their own gutter. Short labels leave more room for bars.
  const longest = data.labels.reduce((max, label) => Math.max(max, label.length), 0)
  const values = data.series.flatMap((s) => s.values)
  const negatives = values.some((n) => n < 0)
  const labelsOnLine = line && data.style?.values && values.length <= 40
  const lineGutter = Math.min(bounds.width * 0.1, size * Math.max(1.7, longest * 0.28))
  const left = horizontal
    ? Math.min(bounds.width * 0.33, size * Math.max(3, 0.8 + longest * 0.51)) +
      (data.style?.values && negatives ? size * 3.4 : 0)
    : Math.min(size * 4.4, bounds.width * 0.17)
  const end = line ? lineGutter : size * (data.style?.values && horizontal ? 3.4 : 0.8)
  const topPad = data.style?.values && !horizontal ? size * 1.8 : size * 0.7
  const bottomPad =
    (labelsOnLine && data.series.length > 1) ||
    (!line && !horizontal && data.style?.values && negatives)
      ? size * 1.6
      : 0
  const box = {
    x: bounds.x + left + (labelsOnLine ? lineGutter : 0),
    y: bounds.y + topPad,
    width: bounds.width - left - end - (labelsOnLine ? lineGutter : 0),
    height: Math.max(size, bounds.height - size * 2 - topPad - bottomPad)
  }
  const { x, y, width, height } = box
  const low = values.reduce((lowest, n) => Math.min(lowest, n), 0)
  const high = values.reduce((highest, n) => Math.max(highest, n), 0)
  const spread = high - low || 1
  const magnitude = 10 ** Math.floor(Math.log10(spread / 5))
  const step = [1, 2, 2.5, 5, 10].find((n) => n * magnitude >= spread / 5) ?? 10
  const unit = step * magnitude
  const minimum = Math.floor(low / unit) * unit
  const maximum = high || low ? Math.ceil(high / unit) * unit : unit
  const range = maximum - minimum || 1
  const ratio = (n: number) => (n - minimum) / range
  const baseline = 1 - ratio(0)
  const count = Math.min(12, Math.round(range / unit))
  const style = data.style
  const valueText = (n: number) => numberText(n, style?.format === 'percent')
  for (let i = 0; i <= count; i++) {
    const tick = valueText(minimum + unit * i)
    const at = i / count
    if (horizontal) {
      const px = x + width * at
      if (style?.grid !== false) draw.rect(tick, draw.grid, px, y, 1, height)
      draw.text(
        tick,
        px - size * 1.6,
        y + height + size * 0.3,
        size * 3.2,
        size * 1.4,
        size * 0.8,
        'CENTER'
      )
    } else {
      const py = y + height * (1 - at)
      if (style?.grid !== false) draw.rect(tick, draw.grid, x, py, width, 1)
      draw.text(
        tick,
        bounds.x,
        py - size * 0.7,
        left - size * 0.55,
        size * 1.4,
        size * 0.8,
        'RIGHT'
      )
    }
  }
  // Retain a baseline even with the optional grid hidden.
  if (horizontal) draw.rect('Zero', draw.grid, x + width * ratio(0), y, 1.4, height)
  else draw.rect('Zero', draw.grid, x, y + height * baseline, width, 1.4)
  const span = (horizontal ? height : width) / data.labels.length
  const thickness = (span * 0.72) / data.series.length
  const column = (i: number) =>
    line && data.labels.length > 1 ? (i * width) / (data.labels.length - 1) : span * (i + 0.5)
  const labelStep = Math.max(1, Math.ceil((size * (horizontal ? 1.4 : 3.4)) / span))
  for (let i = 0; i < data.labels.length; i += labelStep) {
    const label = data.labels[i]
    if (horizontal)
      draw.text(
        label,
        bounds.x,
        y + span * (i + 0.5) - size * 0.7,
        left - size * (data.style?.values && negatives ? 3.9 : 0.5),
        size * 1.4,
        size * 0.85,
        'RIGHT'
      )
    else {
      const w = Math.min(span * labelStep, line ? lineGutter * 2 : width * 0.3)
      const l = Math.max(bounds.x, Math.min(bounds.x + bounds.width - w, x + column(i) - w / 2))
      draw.text(label, l, y + height + size * 0.3 + bottomPad, w, size * 1.4, size * 0.85, 'CENTER')
    }
  }
  for (const [j, row] of data.series.entries()) {
    if (line) {
      const points = row.values.map((n, i) => ({ x: column(i), y: height * (1 - ratio(n)) }))
      curve(
        draw,
        box,
        row,
        points,
        height * baseline,
        data.kind === 'area',
        size,
        style?.markers !== false
      )
      continue
    }
    for (const [i, n] of row.values.entries()) {
      const start = span * (i + 0.14) + j * thickness + thickness * 0.04
      const length = Math.abs(n) / range
      const label = data.labels[i] + ' · ' + String(n)
      if (horizontal)
        draw.rect(
          label,
          row.color,
          x + width * Math.min(ratio(n), ratio(0)),
          y + start,
          width * length,
          thickness * 0.92
        )
      else
        draw.rect(
          label,
          row.color,
          x + start,
          y + height * Math.min(1 - ratio(n), baseline),
          thickness * 0.92,
          height * length
        )
      if (style?.values && data.labels.length * data.series.length <= 60) {
        const value = valueText(n)
        if (horizontal) {
          const px = x + width * ratio(n)
          const labelWidth = size * 3.2
          const inside = n >= 0 && px + labelWidth > bounds.x + bounds.width
          draw.text(
            value,
            inside ? px - labelWidth : n < 0 ? px - labelWidth : px + size * 0.2,
            y + start + thickness * 0.46 - size * 0.6,
            labelWidth,
            size * 1.2,
            size * 0.8,
            inside || n < 0 ? 'RIGHT' : 'LEFT'
          )
        } else {
          const py = y + height * (1 - ratio(n))
          draw.text(
            value,
            x + start - thickness * 0.4,
            n < 0 ? py + size * 0.1 : py - size * 1.3,
            thickness * 1.8,
            size * 1.2,
            size * 0.8,
            'CENTER'
          )
        }
      }
    }
  }
  // Place values only after every fill and stroke. At each x, try the side
  // facing away from adjacent series first and skip labels that cannot fit.
  if (!labelsOnLine) return
  const stepX = width / Math.max(1, data.labels.length - 1)
  const labelWidth = Math.min(size * 3.4, stepX * 0.94)
  for (const [i] of data.labels.entries()) {
    const points = data.series
      .map((row) => ({
        value: row.values[i],
        top: y + height * (1 - ratio(row.values[i]))
      }))
      .sort((a, b) => a.top - b.top)
    const placed: number[] = []
    for (const [index, point] of points.entries()) {
      const above = point.top - size * 1.07
      const below = point.top + size * 1.07
      const options = index === 0 ? [above, below] : [below, above]
      const center = options.find(
        (c) =>
          c >= bounds.y + size * 0.6 &&
          c <= y + height + bottomPad - size * 0.6 &&
          points.every((p) => Math.abs(p.top - c) > size * 0.9) &&
          placed.every((other) => Math.abs(other - c) > size * 1.15)
      )
      if (center === undefined) continue
      placed.push(center)
      draw.text(
        valueText(point.value),
        x + column(i) - labelWidth / 2,
        center - size * 0.6,
        labelWidth,
        size * 1.2,
        size * 0.8,
        'CENTER',
        true
      )
    }
  }
}

export const PIE_COLORS = [
  '#e9954f',
  '#42aa96',
  '#d37e9e',
  '#6c94d7',
  '#a18bc6',
  '#d8b25b',
  '#d56f70',
  '#789796'
]

export function chartSliceColor(data: ChartData, index: number) {
  const colors = data.style?.colors?.length ? data.style.colors : data.office?.colors
  return colors?.length
    ? colors[index % colors.length]
    : index
      ? PIE_COLORS[(index - 1) % PIE_COLORS.length]
      : data.series[0].color
}

function radial(draw: Canvas, box: Box, data: ChartData, size: number) {
  const first = data.series[0]
  const sum = first.values.reduce((total, n) => total + Math.abs(n), 0)
  const legend = data.style?.legend !== false
  const portion = legend ? 0.6 : 1
  const diameter = Math.min(box.width * portion, box.height)
  const x = box.x + (box.width * portion - diameter) / 2
  const y = box.y + (box.height - diameter) / 2
  let angle = -Math.PI / 2
  const visible = Math.min(data.labels.length, Math.max(1, Math.floor(box.height / size / 1.6)))
  const gap = Math.min(size * 2, box.height / visible)
  for (const [i, value] of first.values.entries()) {
    const color = chartSliceColor(data, i)
    const share = sum ? Math.abs(value) / sum : 0
    const end = angle + share * 2 * Math.PI
    const innerRadius = data.kind === 'donut' ? 0.6 : 0
    if (share > 0)
      draw.layer('ELLIPSE', data.labels[i] + ' · ' + String(value), {
        x,
        y,
        width: diameter,
        height: diameter,
        fills: [draw.fill(color)],
        arcData: { startingAngle: angle, endingAngle: end, innerRadius }
      })
    if (data.style?.values && share >= 0.055 && data.labels.length <= 20) {
      const middle = (angle + end) / 2
      const radius = diameter * (data.kind === 'donut' ? 0.4 : 0.3)
      const label = numberText(value, data.style.format === 'percent')
      draw.text(
        label,
        x + diameter / 2 + Math.cos(middle) * radius - size * 1.4,
        y + diameter / 2 + Math.sin(middle) * radius - size * 0.6,
        size * 2.8,
        size * 1.2,
        size * 0.8,
        'CENTER',
        true,
        readableForeground(draw.fill(color).color).r > 0.5 ? '#ffffff' : '#202124'
      )
    }
    angle = end
    if (!legend || i >= visible) continue
    const left = box.x + box.width * 0.66
    const top = box.y + (box.height - visible * gap) / 2 + i * gap
    draw.rect(data.labels[i], color, left, top + gap / 2 - size * 0.32, size * 0.64, size * 0.64)
    draw.text(data.labels[i], left + size, top, box.width * 0.22 - size, gap, size * 0.9)
    draw.text(
      data.style?.values
        ? numberText(value, data.style.format === 'percent')
        : numberText(share * 100) + '%',
      left + box.width * 0.22,
      top,
      box.width * 0.12,
      gap,
      size * 0.9,
      'RIGHT',
      true
    )
  }
  if (data.kind === 'donut') {
    draw.text(
      numberText(sum, data.style?.format === 'percent'),
      x + diameter * 0.22,
      y + diameter * 0.37,
      diameter * 0.56,
      diameter * 0.26,
      size * 1.65,
      'CENTER',
      true
    )
  }
}

function drawChart(draw: Canvas, width: number, height: number, data: ChartData) {
  const size = Math.max(1, Math.min(width / 30, height / 19))
  const pie = data.kind === 'pie' || data.kind === 'donut'
  let top = size * 0.9
  if (data.title) {
    draw.text(data.title, size, top, width - size * 2, size * 2, size * 1.42, 'LEFT', true)
    top += size * 2.5
  }
  if (!pie && data.style?.legend !== false && data.series.length > 1) {
    const columns = Math.max(1, Math.min(data.series.length, Math.floor(width / (size * 8))))
    const dx = (width - 2 * size) / columns
    const visible = data.series.slice(0, 12)
    for (const [i, row] of visible.entries()) {
      const x = size + (i % columns) * dx
      const y = top + Math.floor(i / columns) * size * 1.65
      const line = data.kind === 'line' || data.kind === 'area'
      const markerHeight = size * (line ? 0.12 : 0.6)
      draw.rect(
        row.name,
        row.color,
        x,
        y + size * 0.85 - markerHeight / 2,
        size * (line ? 1 : 0.6),
        markerHeight
      )
      draw.text(
        row.name,
        x + size * 1.2,
        y + size * 0.15,
        Math.max(1, dx - size * 1.8),
        size * 1.4,
        size * 0.85
      )
    }
    top += Math.ceil(visible.length / columns) * size * 1.65 + size * 0.45
  }
  const box = { x: size, y: top, width: width - 2 * size, height: height - top - size }
  if (pie) radial(draw, box, data, size)
  else plot(draw, box, data, size)
}

/** The caller records a single edit. Mark only generated layers, leaving author
 * annotations, overlays and any custom frame styling intact. */
export function renderChart(graph: SceneGraph, frame: SceneNode, input: ChartData) {
  if (frame.type !== 'FRAME') throw new Error('A chart needs a frame')
  const data = v.parse(chartSchema, input)
  const previous = readChart(frame)
  if (!data.office && previous?.office && previous.kind === data.kind) data.office = previous.office
  for (const node of graph.getChildren(frame.id)) {
    if (isChartMark(node)) graph.deleteNode(node.id)
  }
  const annotations = graph.getChildren(frame.id)
  graph.updateNode(frame.id, { pluginData: withPluginData(frame.pluginData, chart, data) })
  const draw = pen(graph, frame, data.office)
  const width = Math.max(8, frame.width),
    height = Math.max(8, frame.height)
  if (data.office) drawOfficeChart(draw, width, height, { ...data, office: data.office })
  else drawChart(draw, width, height, data)
  for (const node of annotations) graph.insertChildAt(node.id, frame.id, frame.childIds.length)
}

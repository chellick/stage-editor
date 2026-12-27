import type { VectorNetwork } from '@open-pencil/scene-graph'
import type { Rect as Box, Vector } from '@open-pencil/scene-graph/primitives'

import type { ChartData, ChartPen } from './chart'

type Format = NonNullable<ChartData['office']>
type OfficeData = ChartData & { office: Format }
type Series = ChartData['series'][number]
type Range = { low: number; high: number; ticks: number[]; ratio: (n: number) => number }
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

function label(n: number, percent = false) {
  const value = Number((percent ? n * 100 : n).toPrecision(6))
  const short =
    Math.abs(value) >= 1e6 ? value.toLocaleString('en-US', { notation: 'compact' }) : String(value)
  return short + (percent ? '%' : '')
}

function stacked(data: OfficeData) {
  const first = data.labels.map(() => 0)
  const positive = [...first],
    negative = [...first]
  const totals = [...first]
  const mode = data.office.grouping
  if (mode === 'percentStacked')
    for (const row of data.series)
      for (const [i, n] of row.values.entries()) totals[i] += Math.abs(n)
  return data.series.map((row) =>
    row.values.map((n, i) => {
      const value = mode === 'percentStacked' ? n / (totals[i] || 1) : n
      const sum = n < 0 ? negative : positive
      const from = mode ? sum[i] : 0
      const to = from + value
      sum[i] = to
      return { from, to, value: n }
    })
  )
}

/** Office charts round automatic axis bounds to whole tick intervals. Honour explicit
 * extrema and steps, with a hard upper bound on grid lines for a malformed chart. */
function scale(style: Format, bars: ReturnType<typeof stacked>): Range {
  let lower = 0,
    upper = 0
  for (const row of bars)
    for (const { to } of row) {
      lower = Math.min(lower, to)
      upper = Math.max(upper, to)
    }
  if (lower === upper) upper = 1
  const spread = upper - lower
  const power = 10 ** Math.floor(Math.log10(Math.max(1e-100, spread / 6)))
  const estimate =
    [1, 2, 5, 10].reduce(
      (best, n) =>
        Math.abs(n * power - spread / 6) <= Math.abs(best * power - spread / 6) ? n : best,
      1
    ) * power
  const unit = style.unit ?? estimate
  const padding = style.grouping === 'percentStacked' ? 0 : 0.05 * spread
  let low = style.min ?? (lower < 0 ? Math.floor((lower - padding) / unit) * unit : 0)
  let high = style.max ?? (upper > 0 ? Math.ceil((upper + padding) / unit) * unit : 0)
  if (!Number.isFinite(high - low) || high <= low) {
    low = lower
    high = upper
  }
  const diff = high - low
  const step = diff / unit > 32 ? diff / 8 : unit
  const count = Math.max(1, Math.min(32, Math.floor(diff / step + 1e-7)))
  const ticks = Array.from({ length: count + 1 }, (_, i) => Math.min(high, low + i * step))
  function ratio(n: number) {
    const value = clamp((n - low) / diff, 0, 1)
    return style.reverseValues ? 1 - value : value
  }
  return { low, high, ticks, ratio }
}

function caption(draw: ChartPen, data: OfficeData, bounds: Box, size: number) {
  if (!data.title) return
  const titleSize = clamp(data.office.titleSize, 1, size * 1.9)
  const height = titleSize * 2.24
  draw.text(data.title, bounds.x, bounds.y, bounds.width, height, titleSize, 'CENTER', true)
  bounds.y += height
  bounds.height -= height
}
function color(data: OfficeData, index: number) {
  if (index === 0) return data.series[0].color
  const colors = data.office.colors
  return colors?.[index % colors.length] ?? data.series[0].color
}

function legend(draw: ChartPen, data: OfficeData, bounds: Box, size: number, pie: boolean) {
  const side = data.office.legend
  if (side === 'none') return
  const vertical = side === 'l' || side === 'r'
  const entries = pie
    ? data.labels.map((name, i) => ({ name, color: color(data, i) }))
    : [...data.series]
  if (data.kind === 'bar' && !data.office.reverseCategories) entries.reverse()
  const cap = vertical
    ? Math.floor(bounds.height / (1.3 * size))
    : Math.floor(bounds.width / (2.2 * size))
  const items = entries.slice(0, Math.max(1, cap))
  const sample = data.kind === 'line' ? 2 : 0.6
  const widths = items.map((e) => size * (e.name.length * 0.51 + sample + 1))
  const total = widths.reduce((sum, n) => sum + n, 0)
  const sideWidth = Math.min(
    bounds.width * 0.35,
    widths.reduce((max, n) => Math.max(n, max), 0)
  )
  const strip = 2.2 * size
  let x = bounds.x + (bounds.width - Math.min(total, bounds.width)) / 2
  let y = side === 't' ? bounds.y : bounds.y + bounds.height - strip + size * 0.37
  if (vertical) {
    x = side === 'l' ? bounds.x : bounds.x + bounds.width - sideWidth
    y = bounds.y + (bounds.height - items.length * 1.3 * size) / 2
    bounds.width -= sideWidth
    if (side === 'l') bounds.x += sideWidth
  } else {
    bounds.height -= strip
    if (side === 't') bounds.y += strip
  }
  for (const [i, entry] of items.entries()) {
    const width = vertical ? sideWidth : widths[i] * Math.min(1, bounds.width / total)
    const height = vertical ? size * 1.3 : strip
    const h = data.kind === 'line' ? Math.max(0.5, size * 0.065) : 0.6 * size
    draw.rect(entry.name, entry.color, x, y + (height - h) / 2, sample * size, h)
    const indent = size * (sample + 0.24)
    draw.text(entry.name, x + indent, y, Math.max(0.1, width - indent), height, size)
    if (vertical) y += height
    else x += width
  }
}

function radial(draw: ChartPen, box: Box, data: OfficeData, size: number) {
  const { office, labels, series, kind } = data
  const row = series[0]
  const sum = row.values.reduce((total, n) => total + Math.abs(n), 0)
  const side = Math.max(1, Math.min(box.width, box.height) - 1.12 * size)
  let start = ((office.angle ?? 0) * Math.PI) / 180 - Math.PI / 2
  const innerRadius = kind === 'donut' ? (office.hole ?? 0.5) : 0
  const x = box.x + (box.width - side) / 2
  const y = box.y + (box.height - side) / 2
  for (const [i, n] of row.values.entries()) {
    const share = Math.abs(n) / (sum || 1)
    if (!share) continue
    const end = start + 2 * Math.PI * share
    draw.layer('ELLIPSE', labels[i] + ' · ' + String(n), {
      x,
      y,
      width: side,
      height: side,
      fills: [draw.fill(color(data, i))],
      arcData: { startingAngle: start, endingAngle: end, innerRadius }
    })
    if ((office.showValues || office.showPercent) && share > 0.045) {
      const offset = (side * (1 + innerRadius)) / 4
      const angle = (start + end) / 2
      const content = office.showPercent ? label(share, true) : label(n)
      draw.text(
        content,
        x + side / 2 + offset * Math.cos(angle) - size * 1.6,
        y + side / 2 + offset * Math.sin(angle) - size * 0.7,
        size * 3.2,
        size * 1.4,
        size,
        'CENTER'
      )
    }
    start = end
  }
}

function axisBox(bounds: Box, range: Range, data: OfficeData, size: number, horizontal: boolean) {
  const style = data.office
  const values = range.ticks.map((n) =>
    label(n, style.percentAxis || style.grouping === 'percentStacked')
  )
  const names = horizontal ? data.labels : values
  const leftHidden = horizontal ? style.categoriesHidden : style.valuesHidden
  const bottomHidden = horizontal ? style.valuesHidden : style.categoriesHidden
  const count = names.reduce((max, item) => Math.max(max, item.length), 0)
  const left = leftHidden
    ? 0
    : Math.min(bounds.width * 0.3, size * ((horizontal ? 0.94 : 0.68) + 0.54 * count))
  const right = horizontal ? 0.49 * size : 0
  const y = bounds.y + (horizontal ? 0.1 : 0.55) * size
  const x = bounds.x + left
  const width = Math.max(1, bounds.width - left - right)
  const cross = data.kind === 'line' ? range.ratio(0) : 0
  const bottom = cross > 0.15 && cross < 0.85 ? 0.82 : 2
  const height = Math.max(1, bounds.height - (y - bounds.y) - (bottomHidden ? 0 : size * bottom))
  return { x, y, width, height, left, leftHidden, bottomHidden, cross, values }
}
function axes(
  draw: ChartPen,
  bounds: Box,
  range: Range,
  data: OfficeData,
  size: number,
  horizontal: boolean
) {
  const style = data.office
  const { x, y, width, height, left, leftHidden, bottomHidden, cross, values } = axisBox(
    bounds,
    range,
    data,
    size,
    horizontal
  )
  const stroke = Math.max(0.5, size * 0.065)
  const axis = style.grid ?? style.ink
  for (const [i, n] of range.ticks.entries()) {
    const ratio = range.ratio(n),
      value = values[i]
    if (horizontal) {
      const at = x + width * ratio
      if (style.grid) draw.rect(value, axis, at, y, stroke, height)
      if (!style.valuesHidden)
        draw.text(
          value,
          at - size * 1.55,
          y + height + size * 0.22,
          size * 3.1,
          size * 1.4,
          size,
          'CENTER'
        )
    } else {
      const at = y + height * (1 - ratio)
      if (style.grid) draw.rect(value, axis, x, at, width, stroke)
      if (!style.valuesHidden)
        draw.text(value, bounds.x, at - size * 0.7, left - size * 0.46, size * 1.4, size, 'RIGHT')
    }
  }
  if (!leftHidden) draw.rect('Axis', axis, x, y, stroke, height)
  if (!bottomHidden) draw.rect('Axis', axis, x, y + height * (1 - cross), width, stroke)
  const span = (horizontal ? height : width) / data.labels.length
  const reverse = horizontal !== !!style.reverseCategories
  const pos = (i: number) => span * ((reverse ? data.labels.length - i - 1 : i) + 0.5)
  const step = Math.max(1, Math.ceil((size * (horizontal ? 1.15 : 1.75)) / span))
  if (!style.categoriesHidden)
    for (let i = 0; i < data.labels.length; i += step) {
      if (horizontal)
        draw.text(
          data.labels[i],
          bounds.x,
          y + pos(i) - size * 0.7,
          left - size * 0.46,
          size * 1.4,
          size,
          'RIGHT'
        )
      else
        draw.text(
          data.labels[i],
          x + pos(i) - (span * step) / 2,
          y + height * (1 - cross) + size * 0.45,
          span * step,
          size * 1.45,
          size,
          'CENTER'
        )
    }
  return { x, y, width, height, span, pos }
}
type Axes = ReturnType<typeof axes>
type Values = ReturnType<typeof stacked>[number]

function linePath(points: Vector[], closed: boolean): VectorNetwork {
  const count = closed ? points.length : points.length - 1
  const segments = Array.from({ length: count }, (_, i) => ({
    start: i,
    end: (i + 1) % points.length,
    tangentStart: { x: 0, y: 0 },
    tangentEnd: { x: 0, y: 0 }
  }))
  return {
    vertices: points,
    segments,
    regions: closed ? [{ windingRule: 'NONZERO', loops: [segments.map((_, i) => i)] }] : []
  }
}
function path(
  draw: ChartPen,
  axes: Axes,
  range: Range,
  row: Series,
  values: Values,
  data: OfficeData,
  size: number
) {
  const { x, y, width, height, pos } = axes
  const bounds = { x, y, width, height }
  const at = (n: number) => height * (1 - range.ratio(n))
  const points = values.map(({ to }, i) => ({ x: pos(i), y: at(to) }))
  if (points.length >= 2) {
    if (data.kind === 'area') {
      const bottom = values.map(({ from }, i) => ({ x: pos(i), y: at(from) }))
      draw.layer('VECTOR', row.name, {
        ...bounds,
        fills: [draw.fill(row.color)],
        vectorNetwork: linePath([...points, ...bottom.reverse()], true)
      })
    }
    draw.layer('VECTOR', row.name, {
      ...bounds,
      fills: [],
      strokes: [
        {
          ...draw.fill(row.color),
          weight: size * 0.085,
          align: 'CENTER',
          join: 'ROUND',
          cap: 'ROUND'
        }
      ],
      vectorNetwork: linePath(points, false)
    })
  }
  const r = size * 0.22
  for (const [i, p] of points.entries()) {
    const name = label(values[i].value)
    if (data.office.marker || points.length === 1)
      draw.layer('ELLIPSE', name, {
        x: x + p.x - r,
        y: y + p.y - r,
        width: 2 * r,
        height: 2 * r,
        fills: [draw.fill(row.color)]
      })
    if (data.office.showValues)
      draw.text(
        name,
        x + p.x - size * 1.5,
        y + p.y - size * 1.6,
        size * 3,
        size * 1.25,
        size * 0.86,
        'CENTER'
      )
  }
}

function columns(
  draw: ChartPen,
  axes: Axes,
  range: Range,
  row: Series,
  j: number,
  values: Values,
  data: OfficeData,
  size: number
) {
  const { x, y, width, height, span, pos } = axes
  const horizontal = data.kind === 'bar'
  const clustered = !data.office.grouping
  const count = clustered ? data.series.length : 1
  const thickness = span / (count + (data.office.gap ?? 1.5))
  const order = horizontal && !data.office.reverseCategories ? count - 1 - j : j
  const offset = (clustered ? order : 0) - count / 2
  for (const [i, { from, to, value }] of values.entries()) {
    const start = pos(i) + offset * thickness
    const low = range.ratio(from),
      high = range.ratio(to)
    const length = Math.abs(high - low)
    const name = data.labels[i] + ' · ' + String(value)
    if (horizontal) {
      draw.rect(
        name,
        row.color,
        x + width * Math.min(low, high),
        y + start,
        width * length,
        thickness
      )
      if (data.office.showValues)
        draw.text(label(value), x + width * high, y + start, size * 3, thickness, size * 0.86)
    } else {
      draw.rect(
        name,
        row.color,
        x + start,
        y + height * (1 - Math.max(low, high)),
        thickness,
        height * length
      )
      if (data.office.showValues)
        draw.text(
          label(value),
          x + start,
          y + height * (1 - high) - size * 1.4,
          thickness,
          size * 1.25,
          size * 0.86,
          'CENTER'
        )
    }
  }
}

export function drawOfficeChart(draw: ChartPen, width: number, height: number, data: OfficeData) {
  const size = clamp(data.office.size, 0.5, Math.min(width / 13, height / 11))
  const margin = 0.58 * size
  const bounds = {
    x: margin,
    y: 0.15 * size,
    width: width - 2 * margin,
    height: height - 0.3 * size
  }
  const pie = data.kind === 'pie' || data.kind === 'donut'
  caption(draw, data, bounds, size)
  legend(draw, data, bounds, size, pie)
  if (pie) return radial(draw, bounds, data, size)
  const values = stacked(data)
  const range = scale(data.office, values)
  const grid = axes(draw, bounds, range, data, size, data.kind === 'bar')
  for (const [i, row] of data.series.entries()) {
    if (data.kind === 'line' || data.kind === 'area')
      path(draw, grid, range, row, values[i], data, size)
    else columns(draw, grid, range, row, i, values[i], data, size)
  }
}

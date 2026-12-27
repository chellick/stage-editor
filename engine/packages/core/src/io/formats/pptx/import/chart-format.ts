import { colorToHex } from '@open-pencil/scene-graph/color'
import type { ChartData } from '@open-pencil/scene-graph/slides'

import {
  attr,
  child,
  children,
  find,
  num,
  path,
  yes,
  type Element,
  type Parent
} from '#core/io/formats/pptx/opc'

import type { SlideContext } from './context'
import { color } from './theme'

type Format = NonNullable<ChartData['office']>

function setting(parent: Parent, name: string) {
  const prop = child(parent, name)
  return prop ? yes(prop, 'val', true) : false
}

function legendPlacement(legend: Parent): Format['legend'] {
  if (!legend) return 'none'
  const value = attr(child(legend, 'legendPos'), 'val')
  if (value === 'b' || value === 'l' || value === 't') return value
  return 'r'
}

function limit(element: Parent) {
  const value = num(element, 'val', Number.NaN)
  if (Number.isFinite(value) && Math.abs(value) <= 1e100) return value
}

function axisSettings(ctx: SlideContext, plot: Parent) {
  const cat = child(plot, 'catAx') ?? child(plot, 'dateAx')
  const val = child(plot, 'valAx')
  const scaling = child(val, 'scaling')
  const rules = child(val, 'majorGridlines')
  const stroke = find(rules, 'solidFill')
  const unit = limit(child(val, 'majorUnit'))
  const format: Partial<Format> = {
    min: limit(child(scaling, 'min')),
    max: limit(child(scaling, 'max')),
    unit: unit && unit >= 1e-100 ? unit : undefined,
    reverseCategories: attr(path(cat, 'scaling', 'orientation'), 'val') === 'maxMin',
    reverseValues: attr(child(scaling, 'orientation'), 'val') === 'maxMin',
    categoriesHidden: setting(cat, 'delete') || attr(child(cat, 'tickLblPos'), 'val') === 'none',
    valuesHidden: setting(val, 'delete') || attr(child(val, 'tickLblPos'), 'val') === 'none',
    percentAxis: attr(child(val, 'numFmt'), 'formatCode').includes('%')
  }
  if (rules && !find(rules, 'noFill'))
    format.grid = stroke ? colorToHex(color(ctx, stroke)) : '#888888'
  return format
}

function radialSettings(ctx: SlideContext, element: Element, data: ChartData) {
  const paints = new Map<number, string>()
  for (const point of children(child(element, 'ser'), 'dPt')) {
    const fill = find(child(point, 'spPr'), 'solidFill')
    if (fill) paints.set(num(child(point, 'idx'), 'val'), colorToHex(color(ctx, fill)))
  }
  const colors = data.labels.map(
    (_, i) => paints.get(i) ?? colorToHex(color(ctx, null, 'accent' + (1 + (i % 6))))
  )
  if (colors.length) data.series[0].color = colors[0]
  return {
    hole: Math.max(0.1, Math.min(0.9, num(child(element, 'holeSize'), 'val', 50) / 100)),
    angle: Math.max(0, Math.min(360, num(child(element, 'firstSliceAng'), 'val'))),
    colors
  }
}

/** DrawingML charts inherit a default text run from chartSpace. Use document-space
 * sizes, so a chart still tracks its frame when the deck is reopened at another DPI. */
export function officeChartStyle(
  ctx: SlideContext,
  root: Element,
  element: Element,
  data: ChartData
): Format {
  const chart = child(root, 'chart')
  const plot = child(chart, 'plotArea')
  const tx = find(child(root, 'txPr'), 'defRPr')
  const title = find(child(chart, 'title'), 'rPr') ?? find(child(chart, 'title'), 'defRPr')
  const size = (run: Parent, def: number) =>
    Math.min(10000, Math.max(1, num(run, 'sz', def) * 127 * ctx.scale))
  const labels = child(element, 'dLbls')
  const grouping = attr(child(element, 'grouping'), 'val')
  const font = attr(child(tx, 'latin'), 'typeface')
  const ink = colorToHex(color(ctx, child(tx, 'solidFill')))
  const titleFill = child(title, 'solidFill')
  const format: Format = {
    legend: legendPlacement(child(chart, 'legend')),
    font: (font && !font.startsWith('+')
      ? font
      : attr(path(find(ctx.theme?.root, 'minorFont'), 'latin'), 'typeface', 'Arial')
    ).slice(0, 256),
    size: size(tx, 1100),
    titleSize: size(title, 1500),
    ink,
    titleColor: titleFill ? colorToHex(color(ctx, titleFill)) : ink,
    showValues: setting(labels, 'showVal'),
    showPercent: setting(labels, 'showPercent')
  }
  if (data.kind === 'pie' || data.kind === 'donut')
    return { ...format, ...radialSettings(ctx, element, data) }
  if (grouping === 'stacked' || grouping === 'percentStacked') format.grouping = grouping
  const symbol = attr(path(element, 'ser', 'marker', 'symbol'), 'val')
  return {
    ...format,
    ...axisSettings(ctx, plot),
    marker: !!symbol && symbol !== 'none',
    gap: Math.max(0, Math.min(5, num(child(element, 'gapWidth'), 'val', 150) / 100))
  }
}

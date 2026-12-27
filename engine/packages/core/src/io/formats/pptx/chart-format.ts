import type { Unzipped } from 'fflate'
import type PptxGenJS from 'pptxgenjs'

import type { SceneNode } from '@open-pencil/scene-graph'
import type { ChartData } from '@open-pencil/scene-graph/slides'

import { readChart } from '#core/io/chart'

import { pt, type PPTXGeometryContext } from './geometry'
import {
  add,
  attr,
  bytes,
  child,
  children,
  EXTENSION_ID,
  find,
  path,
  reference,
  xml,
  type Element
} from './opc'

export function chartFormat(
  ctx: PPTXGeometryContext,
  style: NonNullable<ChartData['office']>
): PptxGenJS.IChartOpts {
  const size = pt(ctx, style.size),
    ink = style.ink.slice(1)
  return {
    titleBold: true,
    titleFontFace: style.font,
    titleFontSize: pt(ctx, style.titleSize),
    titleColor: style.titleColor.slice(1),
    legendFontFace: style.font,
    legendFontSize: size,
    legendColor: ink,
    showLegend: style.legend !== 'none',
    legendPos: style.legend === 'none' ? 'b' : style.legend,
    showValue: style.showValues,
    showPercent: style.showPercent,
    holeSize: Math.round((style.hole ?? 0.5) * 100),
    firstSliceAng: style.angle,
    catAxisLabelFontFace: style.font,
    catAxisLabelFontSize: size,
    catAxisLabelColor: ink,
    catAxisHidden: style.categoriesHidden,
    valAxisLabelFontFace: style.font,
    valAxisLabelFontSize: size,
    valAxisLabelColor: ink,
    valAxisHidden: style.valuesHidden,
    valAxisMinVal: style.min,
    valAxisMaxVal: style.max,
    valAxisMajorUnit: style.unit,
    valGridLine: style.grid ? { color: style.grid.slice(1), size: 0.7 } : { style: 'none' },
    barGapWidthPct: Math.round((style.gap ?? 1.5) * 100),
    barGrouping: style.grouping,
    lineDataSymbol: style.marker ? 'circle' : 'none',
    lineSize: 1,
    ...(style.percentAxis ? { valAxisLabelFormatCode: '0%' } : {})
  }
}

/** Keep Stage chart defaults on roundtrip, and write axis direction on Office charts.
 * PptxGenJS exposes only minMax, even though PowerPoint also accepts maxMin. */
export function setChartOptions(files: Unzipped, rels: Element, shape: Element, node: SceneNode) {
  const chart = find(shape, 'chart')
  if (!chart) return
  const data = readChart(node)
  if (!data) return
  const ext = child(shape, 'extLst') ?? add(shape, 'p:extLst')
  add(add(ext, 'p:ext', { uri: EXTENSION_ID }), 'sx:chart', {
    office: data.office ? 1 : 0,
    ...(data.style ? { style: JSON.stringify(data.style) } : {})
  })
  if (!data.office) return
  const id = reference(chart)
  const target = attr(
    children(rels).find((item) => attr(item, 'Id') === id),
    'Target'
  )
  const match = /^(?:\.\.|\/ppt)\/(charts\/chart\d+\.xml)$/.exec(target)
  if (!match) return
  const file = 'ppt/' + match[1]
  if (!files[file]) return
  const root = xml(files[file])
  const plot = find(root, 'plotArea')
  if (data.office.reverseCategories)
    path(plot, 'catAx', 'scaling', 'orientation')?.setAttribute('val', 'maxMin')
  if (data.office.reverseValues)
    path(plot, 'valAx', 'scaling', 'orientation')?.setAttribute('val', 'maxMin')
  files[file] = bytes(root)
}

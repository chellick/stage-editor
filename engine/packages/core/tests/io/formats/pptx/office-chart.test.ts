import { expect, test } from 'bun:test'

import { strFromU8, unzipSync } from 'fflate'
import PptxGenJS from 'pptxgenjs'

import { slideRows, type ChartData } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createDocumentGraph } from '#core/editor/document-settings'
import { readChart, renderChart } from '#core/io/chart'
import { renderNodesToPPTX } from '#core/io/formats/pptx/export'
import { readPPTXDocument } from '#core/io/formats/pptx/import'

const data: ChartData = {
  kind: 'bar',
  title: 'Quarterly field report',
  labels: ['Q1', 'Q2', 'Q3', 'Q4'],
  series: [
    { name: 'West', values: [5, 6, 9, 10], color: '#314796' },
    { name: 'East', values: [5, 6, 7, 8], color: '#19192F' }
  ]
}
const format: NonNullable<ChartData['office']> = {
  legend: 'b',
  font: 'Arial',
  size: 24,
  titleSize: 32,
  titleColor: '#121314',
  ink: '#080808',
  grid: '#AAAAAA',
  gap: 1.5
}

function chartFrame() {
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const [slide] = slideRows(graph, page.id).flat()
  const frame = graph.createNode('FRAME', slide.id, {
    width: 800,
    height: 450,
    x: 50,
    y: 80,
    name: 'Quarterly field report'
  })
  const label = (title: string) =>
    expectDefined(graph.getChildren(frame.id).find((n) => n.text === title))
  return { graph, page, slide, frame, label }
}

test('Office chart settings are optional and separate from the Stage chart defaults', () => {
  const { graph, frame, label } = chartFrame()
  renderChart(graph, frame, data)
  expect(readChart(frame)).toEqual(data)
  expect(label('Q1').y).toBeLessThan(label('Q4').y)
  expect(label('West').y).toBeLessThan(frame.height / 2)
  renderChart(graph, frame, { ...data, office: format })
  expect(label('Q1').y).toBeGreaterThan(label('Q4').y)
  expect(label('West').y).toBeGreaterThan(frame.height / 2)
  expect(label(data.title).textAlignHorizontal).toBe('CENTER')
  renderChart(graph, frame, { ...data, title: 'After editing in the Stage data grid' })
  expect(readChart(frame)?.office).toEqual(format)
  expect(label('Q1').fontFamily).toBe('Arial')
})

test('independent PowerPoint chart legend, axis units, bounds and data survive import and export', async () => {
  const pptx = new PptxGenJS()
  const page = pptx.addSlide()
  page.addChart(
    pptx.ChartType.bar,
    data.series.map((series) => ({ ...series, labels: data.labels })),
    {
      x: 1,
      y: 1,
      w: 6,
      h: 4,
      showTitle: true,
      title: data.title,
      showLegend: true,
      legendPos: 'l',
      barDir: 'bar',
      valAxisMinVal: -5,
      valAxisMaxVal: 20,
      valAxisMajorUnit: 5,
      barGapWidthPct: 76
    }
  )
  const bytes = await pptx.write({ outputType: 'arraybuffer' })
  if (!(bytes instanceof ArrayBuffer)) throw new Error('Missing fixture')
  let doc = readPPTXDocument({ data: new Uint8Array(bytes) })
  for (let i = 0; i < 2; i++) {
    const sheet = doc.getPages()[0]
    const [slide] = slideRows(doc, sheet.id).flat()
    const [frame] = doc.getChildren(slide.id)
    const result = expectDefined(readChart(frame))
    expect(result.office).toMatchObject({ legend: 'l', min: -5, max: 20, unit: 5, gap: 0.76 })
    expect(result.series[0].values).toEqual(data.series[0].values)
    expect(result.labels).toEqual(data.labels)
    if (i === 1) break
    const output = expectDefined(await renderNodesToPPTX(doc, sheet.id, [slide.id]))
    doc = readPPTXDocument({ data: output })
  }
})

test('a reversed category axis is written to the native chart and preserved on reimport', async () => {
  const { graph, frame, slide, page, label } = chartFrame()
  renderChart(graph, frame, { ...data, office: { ...format, reverseCategories: true } })
  expect(label('Q1').y).toBeLessThan(label('Q4').y)
  const output = expectDefined(await renderNodesToPPTX(graph, page.id, [slide.id]))
  const files = unzipSync(output)
  const name = expectDefined(
    Object.keys(files).find((key) => /^ppt\/charts\/chart\d+\.xml$/.test(key))
  )
  expect(strFromU8(files[name]).includes('orientation val="maxMin"')).toBe(true)
  const loaded = readPPTXDocument({ data: output })
  const [restored] = slideRows(loaded, loaded.getPages()[0].id).flat()
  const [chart] = loaded.getChildren(restored.id)
  expect(readChart(chart)?.office?.reverseCategories).toBe(true)
})

test('stacked charts share category baselines and bound extreme tick counts', () => {
  const { graph, frame } = chartFrame()
  renderChart(graph, frame, {
    ...data,
    office: { ...format, grouping: 'stacked', unit: 1e-100, min: -1e100, max: 1e100 }
  })
  expect(graph.getChildren(frame.id).length).toBeLessThan(140)
  renderChart(graph, frame, { ...data, office: { ...format, grouping: 'stacked' } })
  const bars = graph.getChildren(frame.id).filter((n) => n.name === 'Q1 · 5')
  expect(bars).toHaveLength(2)
  expect(bars[0].y).toBeCloseTo(bars[1].y)
  expect(bars[1].x).toBeCloseTo(bars[0].x + bars[0].width)
})

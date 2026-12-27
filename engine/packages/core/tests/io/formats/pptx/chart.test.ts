import { expect, test } from 'bun:test'

import { unzipSync } from 'fflate'

import {
  renderChart,
  readChart,
  detachChart,
  isChartMark,
  renderNodesToPPTX,
  type ChartData
} from '@open-pencil/core/io'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { CHART_KINDS, slideRows } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createDocumentGraph } from '#core/editor/document-settings'
import { readPPTXDocument } from '#core/io/formats/pptx/import'

function sample(kind: ChartData['kind']) {
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const [slide] = slideRows(graph, page.id).flat()
  const frame = graph.createNode('FRAME', slide.id, {
    width: 800,
    height: 450,
    x: 110,
    y: 90,
    name: 'Quarterly'
  })
  const data: ChartData = {
    kind,
    title: 'Summer & autumn',
    labels: ['Jun', 'Jul', 'Aug', 'Sep'],
    series: [{ name: '2026', color: '#3768CC', values: [10, 4, 0, 9] }]
  }
  renderChart(graph, frame, data)
  return { graph, page, slide, frame, data }
}

for (const kind of CHART_KINDS)
  test(
    'an editable ' + kind + ' chart survives native PowerPoint export and reimport',
    async () => {
      const { graph, page, slide, data } = sample(kind)
      const bytes = expectDefined(
        await renderNodesToPPTX(graph, page.id, [slide.id]),
        'presentation'
      )
      expect(
        Object.keys(unzipSync(bytes)).filter(
          (key) => key.startsWith('ppt/charts/chart') && key.endsWith('.xml')
        )
      ).toHaveLength(1)
      const imported = readPPTXDocument({ data: bytes })
      const [s] = slideRows(imported, imported.getPages()[0].id).flat()
      const [frame] = imported.getChildren(s.id)
      const result = readChart(frame)
      expect(result).toMatchObject({ kind, labels: data.labels, title: data.title })
      expect(result?.series[0]).toMatchObject({ name: '2026', values: [10, 4, 0, 9] })
    }
  )

test('chart edits preserve annotations and a .deck roundtrip keeps detachable data', async () => {
  const { graph, frame, data } = sample('line')
  const annotation = graph.createNode('TEXT', frame.id, { text: 'Peak' })
  const old = graph.getChildren(frame.id).filter(isChartMark)
  renderChart(graph, frame, { ...data, kind: 'bar' })
  expect(graph.getChildren(frame.id).at(-1)?.id).toBe(annotation.id)
  expect(old.every((node) => !graph.getNode(node.id))).toBe(true)
  expect(() => renderChart(graph, frame, { ...data, series: [] })).toThrow()
  expect(readChart(frame)?.kind).toBe('bar')
  await initCodec()
  const saved = await parseFigFile((await exportFigFile(graph)).slice().buffer as ArrayBuffer)
  const [s] = slideRows(saved, saved.getPages()[0].id).flat()
  const [loaded] = saved.getChildren(s.id)
  expect(readChart(loaded)).toEqual({ ...data, kind: 'bar' })
  expect(saved.getChildren(loaded.id).some(isChartMark)).toBe(true)
  detachChart(saved, loaded)
  expect(readChart(loaded)).toBeNull()
  expect(saved.getChildren(loaded.id).every((node) => !isChartMark(node) && !node.locked)).toBe(
    true
  )
}, 30000)

test('chart appearance and category palette survive native deck and editable PPTX roundtrips', async () => {
  const { graph, page, slide, frame, data } = sample('donut')
  const style: NonNullable<ChartData['style']> = {
    legend: false,
    grid: false,
    values: true,
    markers: false,
    format: 'percent',
    colors: ['#5267DF', '#43AA96', '#E9AE57', '#C77F9F']
  }
  renderChart(graph, frame, { ...data, style })
  await initCodec()
  const saved = await parseFigFile((await exportFigFile(graph)).slice().buffer as ArrayBuffer)
  const [s] = slideRows(saved, saved.getPages()[0].id).flat()
  expect(readChart(saved.getChildren(s.id)[0])?.style).toEqual(style)
  const bytes = expectDefined(await renderNodesToPPTX(graph, page.id, [slide.id]), 'PPTX')
  const archive = unzipSync(bytes)
  const file = expectDefined(
    Object.keys(archive).find((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n)),
    'chart XML'
  )
  const xml = new TextDecoder().decode(archive[file])
  expect(xml).toContain('5267DF')
  expect(xml).toContain('showVal')
  const loaded = readPPTXDocument({ data: bytes })
  const [loadedSlide] = slideRows(loaded, loaded.getPages()[0].id).flat()
  const loadedChart = readChart(loaded.getChildren(loadedSlide.id)[0])
  expect(loadedChart?.style).toEqual(style)
  expect(loadedChart?.office).toBeUndefined()
}, 30000)

test('horizontal chart labels align with their actual bars inside a non-square frame', () => {
  const { graph, frame } = sample('bar')
  const children = graph.getChildren(frame.id)
  for (const name of ['Jun', 'Jul', 'Sep']) {
    const caption = expectDefined(
      children.find((n) => n.type === 'TEXT' && n.text === name),
      name
    )
    const bar = expectDefined(
      children.find((n) => n.type === 'RECTANGLE' && n.name.startsWith(name + ' · ')),
      name
    )
    expect(Math.abs(caption.y + caption.height / 2 - bar.y - bar.height / 2)).toBeLessThan(2)
    expect(caption.y).toBeGreaterThan(0)
    expect(caption.y + caption.height).toBeLessThan(frame.height)
  }
})

test('area chart values clear the axis and adjacent series, including at the endpoints', () => {
  const { graph, frame, data } = sample('area')
  renderChart(graph, frame, {
    ...data,
    series: [
      { name: 'A', color: '#455ADC', values: [24.5, 30, 34, 39] },
      { name: 'B', color: '#249886', values: [12, 20, 29, 25] }
    ],
    style: { markers: true, values: true, grid: false, legend: true, format: 'number' }
  })
  const layers = graph.getChildren(frame.id)
  const label = (text: string) =>
    expectDefined(layers.find((n) => n.type === 'TEXT' && n.text === text))
  const first = label('24.5')
  const tick = label('40')
  expect(first.x).toBeGreaterThan(tick.x + tick.width)
  const high = label('34'),
    low = label('29')
  expect(high.y + high.height).toBeLessThan(low.y)
  const last = label('Sep')
  const marker = expectDefined(layers.find((n) => n.type === 'ELLIPSE' && n.name === '39'))
  expect(Math.abs(last.x + last.width / 2 - marker.x - marker.width / 2)).toBeLessThan(0.1)
})

test('chart controls remove grid, legend and point markers without discarding data', () => {
  const { graph, frame, data } = sample('line')
  const style: NonNullable<ChartData['style']> = {
    legend: false,
    grid: false,
    values: true,
    markers: false,
    format: 'number'
  }
  renderChart(graph, frame, { ...data, style })
  const children = graph.getChildren(frame.id)
  expect(children.filter((n) => n.type === 'ELLIPSE')).toHaveLength(0)
  expect(children.filter((n) => n.type === 'RECTANGLE').map((n) => n.name)).toEqual(['Zero'])
  expect(children.filter((n) => n.type === 'VECTOR')).toHaveLength(1)
  expect(readChart(frame)?.series).toEqual(data.series)
})

test('chart tick labels stay rounded and retain small nonzero values', () => {
  const { graph, frame, data } = sample('column')
  renderChart(graph, frame, { ...data, series: [{ ...data.series[0], values: [11, 22, 33, 51] }] })
  expect(graph.getChildren(frame.id).some((n) => n.type === 'TEXT' && n.text === '60')).toBe(true)
  renderChart(graph, frame, {
    ...data,
    series: [{ ...data.series[0], values: [0.000001, 0.000002, 0, 0.000003] }]
  })
  expect(
    graph.getChildren(frame.id).some((n) => n.type === 'TEXT' && n.text.includes('0.00000'))
  ).toBe(true)
})

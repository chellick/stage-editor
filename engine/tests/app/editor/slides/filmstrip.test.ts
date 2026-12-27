import { test, expect } from 'bun:test'

import { createDocumentGraph } from '@open-pencil/core'
import { createSlide, createSlideRow, slideRows, slideGrid } from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import {
  filmstripLayout,
  filmstripWindow,
  revealFilmstripItem
} from '@/app/editor/slides/filmstrip'

function deck() {
  const graph = createDocumentGraph('slides', 'light')
  const page = graph.getPages()[0]
  const grid = expectDefined(slideGrid(graph, page.id))
  const [first] = slideRows(graph, page.id).flat()
  const rowId = expectDefined(first.parentId)
  for (let i = 1; i < 80; i++) createSlide(graph, rowId)
  const next = createSlideRow(graph, grid.id)
  for (let i = 0; i < 80; i++) {
    const slide = createSlide(graph, next.id)
    graph.updateNode(
      slide.id,
      i % 2 ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 }
    )
  }
  return { rows: slideRows(graph, page.id), rowId }
}
const size = { width: 223, rem: 16, compact: true }

test('mixed slide sizes keep a stable scroll height, keyboard target and dragged row', () => {
  const { rows } = deck()
  const layout = filmstripLayout(rows, new Set(), size)
  const last = layout.shown.at(-1)
  if (!last) throw new Error('Empty fixture')
  const top = revealFilmstripItem(last, 0, 810)
  expect(top + 810).toBeCloseTo(last.top + last.height)
  const pin = rows[0][3].id
  const sections = filmstripWindow(layout, top, 810, new Set([pin]))
  const items = sections.flatMap((section) => section.items)
  expect(items.length).toBeLessThan(17)
  expect(items[0].slide.id).toBe(pin)
  expect(items.at(-1)?.slide.id).toBe(last.slide.id)
  for (const [index, section] of sections.entries()) {
    const source = layout.sections[index]
    const height = section.items.reduce((sum, item) => sum + item.height + item.gap, section.tail)
    expect(height).toBeCloseTo(source.end - source.top)
  }
})

test('folding a section keeps its disclosure and hides the other entries from arrow navigation', () => {
  const { rows, rowId } = deck()
  const layout = filmstripLayout(rows, new Set([rowId]), size)
  expect(layout.sections[0].count).toBe(80)
  expect(layout.shown).toHaveLength(81)
  expect(layout.shown[1].slide).toBe(rows[1][0])
  expect(layout.byId.has(rows[0][1].id)).toBe(false)
  expect(layout.shown[0].height).toBeCloseTo((183 * 9) / 16 + 18)
  const plain = filmstripLayout(rows, new Set(), { ...size, compact: false })
  expect(plain.shown[1].height).toBeLessThan(plain.shown[0].height)
})

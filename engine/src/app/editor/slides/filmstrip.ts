import type { SceneNode } from '@open-pencil/scene-graph'

// Keep small decks on the regular DOM path, including every row in the
// accessibility tree. Large decks keep the scroller and every section stable.
const VIRTUAL_FROM = 48
export interface FilmItem {
  slide: SceneNode
  column: number
  position: number
  top: number
  height: number
}
interface Section {
  key: string
  count: number
  items: FilmItem[]
  top: number
  end: number
}
interface Dimensions {
  width: number
  rem: number
  compact: boolean
}

/** Matches the number, gaps, border and insets of the panel theme. Variable
 * slide proportions and an indented section can both change a row's height. */
function rowHeight(slide: SceneNode, column: number, { width, rem, compact }: Dimensions) {
  const inset = compact ? 2.375 : 1 + 0.5 + 0.375 + (column ? 2 : 1.25)
  const frameWidth = Math.max(1, width - inset * rem - 2)
  const ratio = slide.width > 0 && slide.height > 0 ? slide.height / slide.width : 9 / 16
  return Math.max(rem, frameWidth * ratio + 2) + (compact ? 1 : 0.75) * rem
}

export function filmstripLayout(
  rows: SceneNode[][],
  collapsed: ReadonlySet<string>,
  size: Dimensions
) {
  const sections: Section[] = []
  const byId = new Map<string, FilmItem>()
  const shown: FilmItem[] = []
  let top = 0
  for (const [index, row] of rows.entries()) {
    if (!row.length) continue
    const key = row[0].parentId ?? 'section-' + index
    if (sections.length) top += size.rem * 0.25 + 1
    const section: Section = { key, top, end: top, items: [], count: row.length }
    for (const [column, slide] of row.entries()) {
      if (column && collapsed.has(key)) break
      const height = rowHeight(slide, column, size)
      const item = { slide, column, position: shown.length + 1, top, height }
      section.items.push(item)
      shown.push(item)
      byId.set(slide.id, item)
      top += height
    }
    section.end = top
    sections.push(section)
    top += size.rem * 0.25
  }
  return { sections, byId, shown, total: top, virtual: shown.length >= VIRTUAL_FROM }
}

type Layout = ReturnType<typeof filmstripLayout>

/** Omit offscreen rows, leaving gaps of exactly the occupied size. A focused
 * or dragged row keeps its DOM identity even on a jump to another section. */
export function filmstripWindow(
  layout: Layout,
  scroll: number,
  height: number,
  pinned: ReadonlySet<string>
) {
  const margin = Math.max(240, height * 0.5)
  const start = Math.max(0, scroll - margin)
  const end = scroll + Math.max(500, height) + margin
  return layout.sections.map((section) => {
    let top = section.top
    const items: Array<FilmItem & { gap: number }> = []
    for (const item of section.items) {
      if (
        layout.virtual &&
        (item.top + item.height < start || item.top > end) &&
        !pinned.has(item.slide.id)
      )
        continue
      items.push({ ...item, gap: Math.max(0, item.top - top) })
      top = item.top + item.height
    }
    return { key: section.key, items, count: section.count, tail: Math.max(0, section.end - top) }
  })
}

export function revealFilmstripItem(item: FilmItem, current: number, height: number) {
  if (item.top < current || item.height > height) return item.top
  return Math.max(current, item.top + item.height - height)
}

import * as v from 'valibot'

import { isChartMark, isTableCell } from '@open-pencil/core/io'
import type { SceneNode } from '@open-pencil/scene-graph'
import { slideRows } from '@open-pencil/scene-graph/slides'

import type { EditorStore } from '@/app/editor/active-store'
import { mediaSlide } from '@/app/editor/slides/media/actions'
import type { Plugin } from '@/app/editor/slides/plugins/interface'
import type { FontScope } from '@/app/editor/slides/themes/replace-fonts'
import { stageHost } from '@/app/stage/host'

export const languages = [
  'auto',
  'ru',
  'en_US',
  'en_GB',
  'en_CA',
  'uk',
  'fr',
  'de',
  'it',
  'es',
  'pt',
  'pl'
] as const
export type Language = (typeof languages)[number]
type Spot = { nodeId: string; slide: string; number: number; pageId: string; text: string }
export type Finding = Spot & {
  start: number
  end: number
  word: string
  guesses: string[]
  color?: string
  key: string
}
export type Review = {
  issues: Finding[]
  partial: boolean
  languages?: string[]
  words: number
  layers: number
}
const index = v.pipe(v.number(), v.integer(), v.minValue(0))
const guesses = v.pipe(v.array(v.pipe(v.string(), v.maxLength(300))), v.maxLength(32))
const report = v.pipe(
  v.string(),
  v.parseJson(),
  v.object({
    languages: v.array(v.string()),
    truncated: v.boolean(),
    issues: v.pipe(v.array(v.object({ index, guesses })), v.maxLength(500))
  })
)
const range = v.object({
  start: index,
  end: index,
  suggestions: guesses,
  color: v.optional(v.string())
})
const reviewed = v.object({ index, issues: v.pipe(v.array(range), v.maxLength(1000)) })
const MAX_WORDS = 20000,
  MAX_FINDINGS = 2000
function canReview(node: SceneNode) {
  return (
    node.visible &&
    !node.locked &&
    !node.internalOnly &&
    node.type !== 'INSTANCE' &&
    !isChartMark(node) &&
    !isTableCell(node)
  )
}
function sources(store: EditorStore, scope: FontScope) {
  const { graph, state } = store
  const active = mediaSlide(store)
  const deck = slideRows(graph, state.currentPageId).flat()
  const targets = state.selectedIds
  const sources: Spot[] = []
  let length = 0,
    partial = false
  for (const [index, s] of deck.entries()) {
    if (scope === 'slide' && s.id !== active?.id) continue
    function visit(node: SceneNode, inScope: boolean) {
      if (!canReview(node)) return
      const selected = inScope || targets.has(node.id)
      if (selected && node.type === 'TEXT' && node.text.trim()) {
        if (length + node.text.length > 1_000_000 || sources.length >= 6000) {
          partial = true
          return
        }
        sources.push({
          nodeId: node.id,
          text: node.text,
          pageId: state.currentPageId,
          slide: s.id,
          number: index + 1
        })
        length += node.text.length
      }
      for (const child of graph.getChildren(node.id)) visit(child, selected)
    }
    visit(s, scope !== 'selection')
  }
  return { sources, partial }
}
function finding(
  spot: Spot,
  start: number,
  end: number,
  guesses: string[],
  color?: string
): Finding {
  return {
    ...spot,
    start,
    end,
    word: spot.text.slice(start, end),
    guesses: guesses.slice(0, 7),
    key: spot.nodeId + '/' + start + '/' + end,
    color
  }
}

async function pluginReview(
  store: EditorStore,
  plugin: Plugin,
  spots: Spot[],
  result: Review,
  signal: AbortSignal
) {
  const { makePlugin } = await import('@/app/editor/slides/plugins/runtime')
  signal.throwIfAborted()
  const texts = spots.map((s) => s.text)
  const run = await makePlugin(
    store,
    { ...plugin, command: 'textreview' },
    {
      log: () => {},
      post: () => {},
      panel: () => {},
      position: () => null
    },
    {
      review: {
        texts,
        accept(value) {
          const parsed = v.safeParse(reviewed, value)
          if (!parsed.success) throw Error('Invalid text review result')
          const spot = spots[parsed.output.index]
          if (!spot) throw Error('Invalid text index')
          for (const issue of parsed.output.issues) {
            if (result.issues.length === MAX_FINDINGS) {
              result.partial = true
              break
            }
            const { start, end, suggestions, color } = issue
            if (start >= end || end > spot.text.length || end - start > 300) continue
            if (
              /[\uDC00-\uDFFF]/u.test(spot.text.charAt(start)) ||
              /[\uD800-\uDBFF]/u.test(spot.text.charAt(end - 1))
            )
              continue
            result.issues.push(finding(spot, start, end, suggestions, color))
          }
        }
      }
    }
  )
  const stop = () => run.close()
  signal.addEventListener('abort', stop, { once: true })
  try {
    signal.throwIfAborted()
    await run.start()
    signal.throwIfAborted()
    if (!run.listens('textreview')) throw Error('Missing text review handler')
  } finally {
    signal.removeEventListener('abort', stop)
    run.close()
  }
}
export async function reviewText(
  store: EditorStore,
  scope: FontScope,
  language: Language,
  plugin: Plugin | undefined,
  signal: AbortSignal
): Promise<Review> {
  const { sources: spots, partial } = sources(store, scope)
  const result: Review = { issues: [], words: 0, partial, layers: spots.length }
  if (!spots.length) return result
  const byWord = new Map<string, Array<[Spot, number]>>()
  const words: string[] = []
  let clipped = false
  for (const spot of spots) {
    const skip = Array.from(spot.text.matchAll(/(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+/giu))
    let url = 0
    for (const match of spot.text.matchAll(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu)) {
      const token = match[0],
        start = match.index
      while (url < skip.length && skip[url].index + skip[url][0].length <= start) url++
      if (skip[url] && skip[url].index <= start) continue
      if (token.length < 2 || token.length > 128 || !/^\p{L}.*\p{L}$/u.test(token)) continue
      result.words++
      if (plugin) continue
      const refs = byWord.get(token)
      if (refs) {
        refs.push([spot, start])
        continue
      }
      if (words.length >= MAX_WORDS) {
        clipped = true
        continue
      }
      words.push(token)
      byWord.set(token, [[spot, start]])
    }
  }
  if (plugin) await pluginReview(store, plugin, spots, result, signal)
  else if (words.length && stageHost) {
    result.partial ||= clipped
    const stop = () => void stageHost?.stopSpelling()
    signal.addEventListener('abort', stop, { once: true })
    try {
      signal.throwIfAborted()
      const data = await stageHost.spelling({ words, language })
      signal.throwIfAborted()
      const parsed = v.safeParse(report, data)
      if (!parsed.success) throw Error('System spell checker unavailable')
      result.languages = parsed.output.languages
      result.partial ||= parsed.output.truncated
      for (const { index, guesses } of parsed.output.issues) {
        const word = words[index]
        for (const [spot, start] of byWord.get(word) ?? []) {
          if (result.issues.length === MAX_FINDINGS) {
            result.partial = true
            break
          }
          result.issues.push(finding(spot, start, start + word.length, guesses))
        }
      }
    } finally {
      signal.removeEventListener('abort', stop)
    }
  } else if (words.length) throw Error('System spell checker unavailable')
  const order = new Map(spots.map((s, i) => [s.nodeId, i]))
  result.issues.sort(
    (a, b) => (order.get(a.nodeId) ?? 0) - (order.get(b.nodeId) ?? 0) || a.start - b.start
  )
  return result
}
export function changeSpelling(store: EditorStore, matches: Finding[], replacement: string) {
  if (store.state.presentation || !matches.length || replacement.length > 300) return false
  const byLayer = new Map<string, number>()
  for (const m of matches) {
    const current = store.graph.getNode(m.nodeId)
    if (
      !current ||
      current.text !== m.text ||
      m.pageId !== store.state.currentPageId ||
      store.graph.closest(m.nodeId, (n) => !canReview(n)) ||
      m.start < (byLayer.get(m.nodeId) ?? 0)
    )
      return false
    byLayer.set(m.nodeId, m.end)
  }
  const n = store.replaceTextMatches(
    matches.map((m) => ({ ...m, field: 'text' as const, kind: 'text' as const })),
    replacement,
    { keepCase: false }
  )
  store.requestRender()
  return n > 0
}

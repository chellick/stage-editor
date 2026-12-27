import type { SceneNode, StyleRun, TextParagraphStyle } from '@open-pencil/scene-graph'
import { textListItems, textParagraphRanges } from '@open-pencil/scene-graph/text'

import { attr, find, num, path, type Element } from '#core/io/formats/pptx/opc'
import { estimateTextSize } from '#core/layout/text/measurement'

import type { SlideContext } from './context'

type Block = { start: number; end: number; clocks: Element[] }

function blockMap(clocks: Element[], paragraphs: number) {
  const blocks: Block[] = []
  for (const clock of clocks) {
    const range = path(find(clock, 'spTgt'), 'txEl', 'pRg')
    if (!range) return
    const start = num(range, 'st', -1),
      end = num(range, 'end', -1)
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end < start ||
      end >= paragraphs
    )
      return
    blocks.push({ start, end, clocks: [clock] })
  }
  blocks.sort((a, b) => a.start - b.start)
  const result: Block[] = []
  let index = 0
  for (const block of blocks) {
    if (block.start < index) return
    if (block.start > index) result.push({ start: index, end: block.start - 1, clocks: [] })
    result.push(block)
    index = block.end + 1
  }
  if (index < paragraphs) result.push({ start: index, end: paragraphs - 1, clocks: [] })
  return result.length > 1 ? result : undefined
}

function runSubset(runs: StyleRun[], start: number, end: number) {
  const clipped: StyleRun[] = []
  for (const run of runs) {
    if (run.start >= end) break
    const left = Math.max(run.start, start)
    const right = Math.min(run.start + run.length, end)
    if (right > left) clipped.push({ start: left - start, length: right - left, style: run.style })
  }
  return clipped
}

function continues(style: TextParagraphStyle | undefined) {
  return !!style?.office?.continuation
}

function blockText(node: SceneNode, blocks: Block[], rows: number[]) {
  const paragraphs = textParagraphRanges(node.text)
  const items = new Map(
    textListItems(node.text, node.textParagraphs).map((item) => [item.paragraph, item])
  )
  return blocks.map((block) => {
    const from = rows[block.start]
    const until = rows[block.end + 1] ?? paragraphs.length
    const first = paragraphs[from].start,
      last = paragraphs[until - 1].end
    const text = node.text.slice(first, last)
    const styleRuns = runSubset(node.styleRuns, first, last)
    const textParagraphs = node.textParagraphs.slice(from, until)
    const head = textParagraphs[0]
    const item = items.get(from)
    if (item?.listType === 'ORDERED' && head?.office)
      textParagraphs[0] = { ...head, office: { ...head.office, startAt: item.ordinal } }
    const gap = textParagraphs.at(-1)?.paragraphSpacing ?? 0
    const style = styleRuns[0]?.start === 0 ? styleRuns[0].style : undefined
    const bounds = estimateTextSize(
      {
        ...node,
        text,
        styleRuns,
        textParagraphs,
        fontSize: style?.fontSize ?? node.fontSize,
        fontFamily: style?.fontFamily ?? node.fontFamily
      },
      Math.max(1, node.width - (head?.office?.margin ?? 0))
    )
    return { text, styleRuns, textParagraphs, height: bounds.height, gap, block }
  })
}

/** Only split explicitly targeted, disjoint paragraph ranges. The original layer's parent,
 * bounds, order, rotation and click action move to a wrapper, while each block stays editable. */
function split(ctx: SlideContext, id: string, clocks: Element[], targets: Map<Element, string>) {
  const { graph } = ctx
  const source = graph.getNode(ctx.shapes.get(id) ?? '')
  if (!source || source.animation) return
  const node =
    source.type === 'TEXT' ? source : graph.getChildren(source.id).find((n) => n.type === 'TEXT')
  const parent = node?.parentId && graph.getNode(node.parentId)
  if (
    !node ||
    !parent ||
    node.animation ||
    node.textParagraphs.length > 2000 ||
    clocks.length > 300
  )
    return
  const rows = node.textParagraphs.flatMap((p, i) => (continues(p) ? [] : [i]))
  const blocks = blockMap(clocks, rows.length)
  if (!blocks) return
  const pieces = blockText(node, blocks, rows)
  const height =
    pieces.reduce((sum, piece) => sum + piece.height + piece.gap, 0) - (pieces.at(-1)?.gap ?? 0)
  const index = parent.childIds.indexOf(node.id)
  const frame = graph.createNode('FRAME', parent.id, {
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    name: node.name,
    visible: node.visible,
    rotation: node.rotation,
    flipX: node.flipX,
    flipY: node.flipY,
    opacity: node.opacity,
    fills: [],
    clipsContent: false,
    pluginData: node.pluginData
  })
  graph.insertChildAt(parent.id, frame.id, index)
  let y = 0
  if (node.textAlignVertical === 'CENTER') y = (node.height - height) / 2
  if (node.textAlignVertical === 'BOTTOM') y = node.height - height
  for (const part of pieces) {
    const child = graph.createNode('TEXT', frame.id, {
      name: part.text.slice(0, 120),
      text: part.text,
      styleRuns: part.styleRuns,
      textParagraphs: part.textParagraphs,
      fontFamily: node.fontFamily,
      fontSize: node.fontSize,
      fontWeight: node.fontWeight,
      textDecoration: node.textDecoration,
      italic: node.italic,
      fills: node.fills,
      letterSpacing: node.letterSpacing,
      lineHeight: node.lineHeight,
      x: 0,
      y,
      width: node.width,
      height: part.height,
      textAlignHorizontal: node.textAlignHorizontal,
      textAlignVertical: 'TOP',
      textAutoResize: 'NONE'
    })
    for (const clock of part.block.clocks) targets.set(clock, child.id)
    y += part.height + part.gap
  }
  if (node === source) ctx.shapes.set(id, frame.id)
  graph.deleteNode(node.id)
}

export function paragraphTargets(ctx: SlideContext, effects: ReadonlyArray<{ clock: Element }>) {
  const groups = new Map<string, Element[]>()
  for (const { clock } of effects) {
    const id = attr(find(clock, 'spTgt'), 'spid')
    if (!id) continue
    const group = groups.get(id) ?? []
    group.push(clock)
    groups.set(id, group)
  }
  const targets = new Map<Element, string>()
  for (const [id, clocks] of groups) if (find(clocks[0], 'pRg')) split(ctx, id, clocks, targets)
  return targets
}

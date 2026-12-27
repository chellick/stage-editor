import type { Editor } from '@open-pencil/core'
import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { BLACK } from '@open-pencil/scene-graph/constants'
import { readPrototype, withPrototype, type SlidePrototype } from '@open-pencil/scene-graph/slides'

import { canEditMedia } from '@/app/editor/slides/media/actions'

import type { Snapshot } from './snapshot'

/** One visible fill at index zero. Hidden, deduplicated fills let every
 * existing document, clipboard and undo path retain just the referenced images. */
export function prototypeFills(data: SlidePrototype): Fill[] {
  const hashes = new Set([data.frames[data.start].poster])
  for (const frame of data.frames) {
    hashes.add(frame.poster)
    hashes.add(frame.image)
    for (const layer of frame.layers ?? []) if (layer.image) hashes.add(layer.image)
  }
  return [...hashes].map((imageHash, i) => ({
    type: 'IMAGE',
    visible: i === 0,
    opacity: 1,
    color: BLACK,
    imageHash,
    imageScaleMode: data.fit
  }))
}

export function placePrototype(
  editor: Editor,
  target: SceneNode,
  snapshot: Snapshot,
  label: string
) {
  const { graph, state } = editor
  const slide = target.type === 'SLIDE'
  const previous = slide ? null : readPrototype(target)
  if (
    !canEditMedia(editor, target) ||
    graph.getNode(target.id) !== target ||
    graph.pageOf(target.id) !== state.currentPageId
  )
    return false
  if (!slide && (!previous || !state.selectedIds.has(target.id))) return false
  if (slide && state.focusedSlideId && state.focusedSlideId !== target.id) return false
  const { data, assets } = snapshot
  const first = data.frames[data.start]
  const factor = Math.min(
    (target.width * 0.78) / first.width,
    (target.height * 0.78) / first.height
  )
  const width = first.width * factor,
    height = first.height * factor
  const next = previous ? { ...data, hints: previous.hints, fit: previous.fit } : data
  editor.recordEdit({ label, selection: 'restore', ownStep: true }, () => {
    for (const [hash, bytes] of assets) if (!graph.images.has(hash)) graph.images.set(hash, bytes)
    const fills = prototypeFills(next)
    if (slide) {
      const node = graph.createNode('RECTANGLE', target.id, {
        width,
        height,
        x: (target.width - width) / 2,
        y: (target.height - height) / 2,
        name: first.name || label,
        fills,
        pluginData: withPrototype({ pluginData: [] }, next)
      })
      editor.setTool('SELECT')
      editor.select([node.id])
    } else {
      graph.updateNode(target.id, { fills, pluginData: withPrototype(target, next) })
    }
  })
  editor.requestRender()
  return true
}

export function editPrototype(
  editor: Editor,
  node: SceneNode,
  patch: Partial<Pick<SlidePrototype, 'start' | 'fit' | 'hints'>>,
  label: string
) {
  if (!canEditMedia(editor, node) || !editor.state.selectedIds.has(node.id)) return
  const previous = readPrototype(node)
  if (!previous) return
  const data = { ...previous, ...patch }
  if (!data.frames[data.start]) return
  editor.recordEdit({ label, selection: 'keep', ownStep: true }, () => {
    editor.graph.updateNode(node.id, {
      fills: prototypeFills(data),
      pluginData: withPrototype(node, data)
    })
  })
  editor.requestRender()
}

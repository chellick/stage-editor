import { isEqual } from 'es-toolkit'

import type { Editor } from '@open-pencil/core'
import type { Fill, SceneNode, Stroke } from '@open-pencil/scene-graph'

export type Match =
  | 'matchType'
  | 'matchFill'
  | 'matchName'
  | 'matchStroke'
  | 'matchFont'
  | 'matchEffect'
  | 'matchText'
  | 'matchInstance'
  | 'matchVariant'
  | 'selectMatching'
export const matches: Match[] = [
  'matchFill',
  'matchStroke',
  'matchEffect',
  'matchText',
  'matchFont',
  'matchInstance',
  'matchVariant',
  'matchType',
  'matchName'
]
export type PaintOperation = 'swap' | 'removeFill' | 'removeStroke'

function comparison(editor: Editor, node: SceneNode, by: Match) {
  switch (by) {
    case 'matchType':
      return node.type
    case 'matchFill':
      return node.fills
    case 'matchStroke':
      return node.strokes
    case 'matchEffect':
      return node.effects
    case 'matchName':
      return node.name
    case 'matchFont':
      return node.type === 'TEXT' ? [node.fontFamily, node.fontWeight, node.italic] : null
    case 'matchText':
      return node.type === 'TEXT'
        ? [
            node.fontFamily,
            node.fontWeight,
            node.italic,
            node.fontSize,
            node.lineHeight,
            node.letterSpacing,
            node.textCase,
            node.textDecoration,
            node.textAlignHorizontal,
            node.textAlignVertical,
            node.textDirection,
            node.paragraphIndent,
            node.paragraphSpacing,
            node.fontVariations
          ]
        : null
    case 'matchInstance':
    case 'matchVariant': {
      if (node.type !== 'INSTANCE' || !node.componentId) return null
      const master = editor.graph.getNode(node.componentId)
      const parent = master?.parentId ? editor.graph.getNode(master.parentId) : null
      if (parent?.type === 'COMPONENT_SET') return by === 'matchVariant' ? master?.id : parent.id
      return by === 'matchInstance' ? node.componentId : null
    }
    default:
      return [
        node.type,
        node.name,
        node.fills,
        node.strokes,
        node.effects,
        node.type === 'TEXT' ? node.fontFamily : null
      ]
  }
}

export function canMatch(editor: Editor, seed: SceneNode | undefined, by: Match) {
  return !!seed && comparison(editor, seed, by) != null
}

export function matchInSlide(editor: Editor, seed: SceneNode, by: Match) {
  const graph = editor.graph
  const root =
    graph.closest(seed.id, (n) => n.type === 'SLIDE') ??
    (seed.parentId && graph.getNode(seed.parentId))
  if (!root) return
  const sample = comparison(editor, seed, by)
  if (!sample) return
  const selected: string[] = []
  const visit = (id: string) => {
    const node = graph.getNode(id)
    if (!node || !node.visible || node.locked || node.internalOnly) return
    if (isEqual(comparison(editor, node, by), sample)) {
      selected.push(node.id)
      return
    }
    if (node.type !== 'INSTANCE') node.childIds.forEach(visit)
  }
  root.childIds.forEach(visit)
  if (selected.length) editor.select(selected)
}

function asFill(stroke: Stroke): Fill {
  const { weight, align, cap, join, dashPattern, ...fill } = stroke
  return fill
}
function asStroke(fill: Fill, own?: Stroke): Stroke {
  return {
    ...fill,
    weight: own?.weight ?? 1,
    align: own?.align ?? 'INSIDE',
    cap: own?.cap,
    join: own?.join,
    dashPattern: own?.dashPattern
  }
}
export function editPaint(
  editor: Editor,
  targets: SceneNode[],
  operation: PaintOperation,
  label: string
) {
  editor.undo.runBatch(label, () => {
    for (const n of targets) {
      const fills = operation === 'swap' ? n.strokes.map(asFill) : []
      const strokes =
        operation === 'swap' ? n.fills.map((fill, i) => asStroke(fill, n.strokes[i])) : []
      const changes: Partial<SceneNode> = {}
      if (operation !== 'removeStroke') {
        changes.fills = fills
        changes.fillStyleId = null
      }
      if (operation !== 'removeFill') {
        changes.strokes = strokes
        changes.strokeStyleId = null
      }
      editor.updateNodeWithUndo(n.id, editor.layerChanges(n.id, changes), label)
    }
  })
  editor.requestRender()
}

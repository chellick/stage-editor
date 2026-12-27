import { getNodeEditCapability, resolveEditorProfile, type Editor } from '@open-pencil/core'
import {
  acceptsVectorOffset,
  hasSeparatePaths,
  offsetContours,
  offsetVector,
  splitVectorNetwork,
  type OffsetContour,
  type VectorOffset
} from '@open-pencil/core/canvas'
import { vectorChangesFromPagePath } from '@open-pencil/core/vector'
import type { SceneGraph, SceneNode, VectorNetwork } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import { cloneNodeProps } from '@open-pencil/scene-graph/copy'
import { fitEnclosingGroups } from '@open-pencil/scene-graph/group-bounds'
import { slotScope } from '@open-pencil/scene-graph/slots'
import {
  transformVectorNetwork,
  validateVectorNetwork
} from '@open-pencil/scene-graph/vector-network'

import { cutPath } from './cut'
import type { VectorDialogMode } from './dialog'
import { simplifyVector } from './simplify'

export function vectorTarget(graph: SceneGraph, node: SceneNode) {
  return Boolean(
    node.parentId &&
    acceptsVectorOffset(node) &&
    !graph.closest(node.id, (n) => n.locked || n.internalOnly) &&
    getNodeEditCapability(graph, node.id).editable &&
    slotScope(graph, node.parentId).kind !== 'locked'
  )
}
export function splitTarget(node: SceneNode) {
  return node.type === 'VECTOR' && node.vectorNetwork && hasSeparatePaths(node.vectorNetwork)
}

interface Target {
  node: SceneNode
  contours: OffsetContour[]
  cut: VectorNetwork | null
  selected?: Set<number>
}
export interface VectorSession {
  graph: SceneGraph
  mode: VectorDialogMode
  targets: Target[]
}
export interface VectorPlan {
  target: SceneNode
  parts: VectorNetwork[]
}
export interface VectorOptions extends VectorOffset {
  keepHoles: boolean
  allPoints?: boolean
}
export type VectorPreview =
  | {
      status: 'ok'
      plans: VectorPlan[]
      simplified?: { before: number; after: number; error: number }
    }
  | {
      status:
        | 'failed'
        | 'empty'
        | 'invalid'
        | 'stale'
        | 'pending'
        | 'invalidTolerance'
        | 'single'
        | 'nothing'
    }

function renderer(editor: Editor) {
  return editor.renderer ?? editor.canvasRenderers.find((r) => !r.destroyed)
}
function editable(editor: Editor) {
  const profile = resolveEditorProfile(editor.state)
  return (
    profile.edits &&
    profile.pathEdits === 'all' &&
    profile.layerEdits === 'all' &&
    !editor.state.presentation &&
    !editor.state.editingTextId &&
    !editor.getNodeEditState()?.keepOpen
  )
}

function selectionForSimplify(
  mode: VectorDialogMode,
  state: ReturnType<Editor['getNodeEditState']>,
  node: SceneNode
) {
  const net = node.vectorNetwork
  const selected =
    mode === 'simplify' && state?.nodeId === node.id
      ? new Set(state.selectedVertexIndices)
      : undefined
  if (selected && state && net)
    for (const edge of state.selectedSegmentIndices) {
      const segment = net.segments[edge]
      if (segment) {
        selected.add(segment.start)
        selected.add(segment.end)
      }
    }
  return selected
}

export function startVectorSession(editor: Editor, mode: VectorDialogMode): VectorSession | null {
  const r = renderer(editor)
  if (!r || !editable(editor)) return null
  const state = editor.getNodeEditState()
  if (state) editor.commitNodeEditChanges()
  const targets: Target[] = []
  const graph = editor.graph
  for (const node of editor.getSelectedNodes()) {
    if (!vectorTarget(graph, node)) return null
    const net = node.vectorNetwork
    if (net && validateVectorNetwork(net).length) return null
    const cuts =
      mode === 'split' && net && state?.nodeId === node.id
        ? cutPath(net, state.selectedVertexIndices, state.selectedSegmentIndices)
        : null
    const contours = offsetContours(r, graph, node)
    if (!contours.length) return null
    const selected = selectionForSimplify(mode, state, node)
    targets.push({ node, contours, cut: cuts, selected })
  }
  return targets.length ? { graph, mode, targets } : null
}
const shapeProperties = [
  'parentId',
  'type',
  'x',
  'y',
  'width',
  'height',
  'rotation',
  'flipX',
  'flipY',
  'vectorNetwork',
  'arcData',
  'pointCount',
  'starInnerRadius',
  'cornerRadius',
  'cornerSmoothing',
  'independentCorners',
  'topLeftRadius',
  'topRightRadius',
  'bottomLeftRadius',
  'bottomRightRadius'
] as const
export function current(editor: Editor, session: VectorSession) {
  const { graph, state } = editor
  if (
    graph !== session.graph ||
    !editable(editor) ||
    state.selectedIds.size !== session.targets.length
  )
    return false
  return session.targets.every(({ node }) => {
    const next = graph.getNode(node.id)
    return (
      next &&
      state.selectedIds.has(node.id) &&
      vectorTarget(graph, next) &&
      shapeProperties.every((key) => next[key] === node[key])
    )
  })
}

function previewSimplify(session: VectorSession, options: VectorOptions): VectorPreview {
  const plans: VectorPlan[] = []
  const tolerance = options.distance
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 1000)
    return { status: 'invalidTolerance' }
  const simplified = { before: 0, after: 0, error: 0 }
  for (const { node, selected } of session.targets) {
    const net = node.vectorNetwork
    if (!net) return { status: 'stale' }
    const result = simplifyVector(net, tolerance, options.allPoints ? undefined : selected)
    simplified.before += net.vertices.length
    simplified.after += result.network.vertices.length
    simplified.error = Math.max(simplified.error, result.error)
    plans.push({ target: node, parts: [result.network] })
  }
  return { status: 'ok', plans, simplified }
}

export function previewVector(
  editor: Editor,
  session: VectorSession,
  options: VectorOptions
): VectorPreview {
  const r = renderer(editor)
  if (!r || !current(editor, session)) return { status: 'stale' }
  const plans: VectorPlan[] = []
  let split = false,
    compound = false
  if (session.mode === 'simplify') return previewSimplify(session, options)
  for (const { node, contours, cut } of session.targets) {
    if (session.mode === 'split') {
      const net = cut ?? node.vectorNetwork
      if (!net) return { status: 'nothing' }
      const parts = splitVectorNetwork(r.ck, net, options.keepHoles)
      compound ||= hasSeparatePaths(net)
      split ||= parts.length > 1 || !!cut
      if (parts.length) plans.push({ target: node, parts })
    } else {
      const offset = offsetVector(r.ck, contours, options)
      if (offset.status !== 'ok') return offset
      plans.push({ target: node, parts: [offset.network] })
    }
  }
  if (session.mode === 'split' && !split) return { status: compound ? 'single' : 'nothing' }
  return { status: 'ok', plans }
}

function patch(graph: SceneGraph, node: SceneNode, part: VectorNetwork): Partial<SceneNode> | null {
  const world = getWorldMatrix(node, graph)
  const props = vectorChangesFromPagePath(graph, node, transformVectorNetwork(world, part))
  if (!props) return null
  return {
    ...props,
    type: 'VECTOR',
    arcData: null,
    independentCorners: false,
    cornerRadius: 0,
    cornerSmoothing: 0
  }
}

/** Preserve the original layer's identity for links, animations and comments.
 * New fragments are inserted directly above it in source path order. */
export function applyVector(
  editor: Editor,
  session: VectorSession,
  preview: VectorPreview,
  copy: boolean,
  label: string
) {
  if (preview.status !== 'ok' || !current(editor, session)) return false
  if (preview.simplified && preview.simplified.before === preview.simplified.after) return false
  const { graph } = editor
  const staged: { node: SceneNode; parentId: string; patches: Partial<SceneNode>[] }[] = []
  for (const { target, parts } of preview.plans) {
    const node = graph.getNode(target.id)
    if (!node || !node.parentId) return false
    const parentId = node.parentId
    const patches: Partial<SceneNode>[] = []
    for (const part of parts) {
      const props = patch(graph, node, part)
      if (!props) return false
      if (session.mode !== 'offset') {
        props.cornerRadius = node.cornerRadius
        props.cornerSmoothing = node.cornerSmoothing
      }
      patches.push(props)
    }
    staged.push({ node, parentId, patches })
  }
  if (!staged.length) return false
  editor.undo.runBatch(label, () => {
    if (editor.getNodeEditState()) editor.exitNodeEditMode(true)
    editor.recordEdit({ label, selection: 'restore' }, () => {
      const ids: string[] = []
      const parents = new Set<string>()
      for (const { node, parentId, patches } of staged) {
        const index = graph.getNode(parentId)?.childIds.indexOf(node.id) ?? -1
        const original = cloneNodeProps(node, null)
        delete original.source
        parents.add(parentId)
        for (const [i, changes] of patches.entries()) {
          if (i === 0 && !copy) {
            graph.updateNode(node.id, changes)
            ids.push(node.id)
            continue
          }
          const piece = graph.createNode('VECTOR', parentId, {
            ...original,
            ...changes,
            animation: null
          })
          graph.insertChildAt(piece.id, parentId, index + i + Number(copy))
          ids.push(piece.id)
        }
      }
      const fit = fitEnclosingGroups(graph, parents)
      for (const id of fit?.after.keys() ?? []) {
        const parent = graph.getNode(id)?.parentId
        if (parent) parents.add(parent)
      }
      for (const id of parents)
        if (graph.getNode(id)?.layoutMode !== 'NONE') editor.runLayoutForNode(id)
      editor.select(ids)
    })
  })
  editor.requestRender()
  return true
}

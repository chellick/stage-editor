import type { SkiaRenderer } from '@open-pencil/core/canvas'
import { extractExportGraph } from '@open-pencil/core/io'
import { exportBounds, renderNodesToImage } from '@open-pencil/core/io/formats/raster'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { toExtendedSRGB } from '@open-pencil/scene-graph/color'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'
import type { PrototypeLayer } from '@open-pencil/scene-graph/slides'

import { PrototypeLimitError } from './plan'

/** A name is matched inside its matching parent, including duplicate sibling names. */
export function smartSlots() {
  const slots = new Map<string, number>([['root', 0]])
  return (key: string) => {
    let slot = slots.get(key)
    if (slot === undefined) {
      slot = slots.size
      slots.set(key, slot)
    }
    return slot
  }
}

const unit = (value: number) => Math.max(0, Math.min(1, value))
const containers = new Set(['FRAME', 'COMPONENT', 'INSTANCE', 'GROUP', 'SECTION', 'SLIDE'])

/** Rasterize an independent copy. Reparenting removes ancestor clipping and opacity. */
function texture(
  source: SceneGraph,
  node: SceneNode,
  renderer: SkiaRenderer,
  save: (bytes: Uint8Array) => string,
  descendants: boolean
): Pick<PrototypeLayer, 'image' | 'inset'> {
  const { graph, pageId } = extractExportGraph(
    source,
    { scope: 'selection', nodeIds: [node.id] },
    { shareNodes: true }
  )
  if (!pageId) throw new Error('Missing layer page')
  const page = graph.getNode(pageId)
  if (!page) throw new Error('Missing layer page')
  // The selected layer and page are copied by extractExportGraph. Nested paint data is read-only.
  graph.nodes.set(pageId, { ...page, childIds: [node.id] })
  graph.nodes.set(node.id, {
    ...node,
    parentId: pageId,
    childIds: descendants ? node.childIds : [],
    x: 0,
    y: 0,
    rotation: node.type === 'LINE' ? node.rotation : 0,
    opacity: 1
  })
  graph.clearAbsPosCache()
  renderer.invalidateAllPictures()
  const bounds = exportBounds(graph, [node.id])
  if (!bounds) return {}
  const width = bounds.maxX - bounds.minX
  const height = bounds.maxY - bounds.minY
  if (width <= 0 || height <= 0) return {}
  const bytes = renderNodesToImage(renderer.ck, renderer, graph, pageId, [node.id], {
    format: 'PNG',
    preview: true,
    scale: Math.min(2, 2048 / Math.max(width, height), Math.sqrt(2_000_000 / (width * height)))
  })
  if (!bytes) throw new Error('Could not render animation layer')
  return { image: save(bytes), inset: [bounds.minX, bounds.minY, width, height] }
}

function isComposite(node: SceneNode, children: SceneNode[]) {
  return (
    node.type === 'BOOLEAN_OPERATION' ||
    node.effects.some((effect) => effect.visible) ||
    children.some((child) => child.isMask) ||
    (node.blendMode !== 'NORMAL' && node.blendMode !== 'PASS_THROUGH') ||
    node.skew !== 0 ||
    node.flipX ||
    node.flipY
  )
}

function isPrimitive(
  node: SceneNode,
  composite: boolean,
  recurse: boolean,
  fills: SceneNode['fills']
) {
  return (
    !composite &&
    !node.strokes.some((stroke) => stroke.visible) &&
    node.cornerSmoothing === 0 &&
    (recurse || node.type === 'RECTANGLE' || (node.type === 'ELLIPSE' && !node.arcData)) &&
    fills.length <= 1 &&
    fills.every((fill) => fill.type === 'SOLID' && (!fill.blendMode || fill.blendMode === 'NORMAL'))
  )
}

/** Flatten a frame into local layer transforms while keeping the parent tree and paint order. */
export function smartLayers(
  graph: SceneGraph,
  root: SceneNode,
  renderer: SkiaRenderer,
  slotFor: ReturnType<typeof smartSlots>,
  save: (bytes: Uint8Array) => string,
  signal: AbortSignal
): PrototypeLayer[] {
  const layers: PrototypeLayer[] = []
  function visit(node: SceneNode, parent: number, key: string, depth: number) {
    signal.throwIfAborted()
    if (depth > 128 || layers.length >= 4096) throw new PrototypeLimitError()
    const children = graph.getChildren(node.id)
    const composite = isComposite(node, children)
    const recurse = containers.has(node.type) && !composite
    const fills = node.fills.filter((fill) => fill.visible)
    const primitive = isPrimitive(node, composite, recurse, fills)
    const radius = node.independentCorners
      ? [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius]
      : [node.cornerRadius, node.cornerRadius, node.cornerRadius, node.cornerRadius]
    const layer: PrototypeLayer = {
      slot: slotFor(key),
      parent,
      x: parent < 0 ? 0 : node.x,
      y: parent < 0 ? 0 : node.y,
      w: Math.max(0, node.width),
      h: Math.max(0, node.height),
      angle: parent < 0 || node.type === 'LINE' ? 0 : (node.rotation * Math.PI) / 180,
      alpha: unit(node.opacity),
      radii: [radius[0], radius[1], radius[2], radius[3]],
      oval: node.type === 'ELLIPSE' && !node.arcData,
      clip: clipsChildren(node)
    }
    if (primitive) {
      const fill = fills[0]
      if (fill) {
        const color = toExtendedSRGB(fill.color, graph.documentColorSpace)
        layer.fill = [unit(color.r), unit(color.g), unit(color.b), unit(color.a * fill.opacity)]
      }
    } else Object.assign(layer, texture(graph, node, renderer, save, !recurse))
    const index = layers.length
    layers.push(layer)
    if (!recurse) return
    const occurrences = new Map<string, number>()
    for (const child of children) {
      const name = JSON.stringify([child.type, child.name])
      const occurrence = occurrences.get(name) ?? 0
      occurrences.set(name, occurrence + 1)
      if (!child.visible || child.opacity <= 0) continue
      visit(child, index, `${layer.slot}/${name}/${occurrence}`, depth + 1)
    }
  }
  visit(root, -1, 'root', 0)
  renderer.invalidateAllPictures()
  return layers
}

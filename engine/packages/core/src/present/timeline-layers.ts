import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { hasMotion } from '@open-pencil/scene-graph/motion'

/** One shared index per document, independent of how many previews are opened.
 * Rendered frames only re-evaluate animated layers. Keep the list live for edits
 * made during playback, including changes to nested layers and their parents. */
interface PlaybackIndex {
  timeline: readonly string[]
  media: readonly string[]
}

const roots = new WeakMap<SceneGraph, Map<string, PlaybackIndex>>()

function observe(graph: SceneGraph) {
  const cache = new Map<string, PlaybackIndex>()
  function invalidate() {
    if (cache.size) cache.clear()
  }
  function update(_id: string, fields: Partial<SceneNode>) {
    if (
      'keyframeTracks' in fields ||
      'fills' in fields ||
      'motionPresets' in fields ||
      'childIds' in fields ||
      'parentId' in fields
    )
      invalidate()
  }
  graph.onNodeEvents({
    updated: update,
    previewUpdated: update,
    created: invalidate,
    deleted: invalidate,
    reordered: invalidate,
    reparented: invalidate
  })
  roots.set(graph, cache)
  return cache
}

function playbackLayers(graph: SceneGraph, id: string): PlaybackIndex {
  const cache = roots.get(graph) ?? observe(graph)
  const known = cache.get(id)
  if (known) return known
  const timeline: string[] = []
  const media: string[] = []
  const seen = new Set<string>()
  const pending = [id]
  for (let key = pending.pop(); key !== undefined; key = pending.pop()) {
    if (seen.has(key)) continue
    seen.add(key)
    const node = graph.getNode(key)
    if (!node) continue
    if (hasMotion(node)) timeline.push(key)
    // Keep image candidates even before their bytes arrive from a lazy archive.
    if (node.fills.some((paint) => paint.type === 'VIDEO' || paint.type === 'IMAGE'))
      media.push(key)
    for (let i = node.childIds.length - 1; i >= 0; i--) pending.push(node.childIds[i])
  }
  const result = { timeline, media }
  cache.set(id, result)
  return result
}

export function timelineLayers(graph: SceneGraph, id: string) {
  return playbackLayers(graph, id).timeline
}

/** Ordered candidate layers that may contain video, audio or an animated GIF. */
export function mediaLayers(graph: SceneGraph, id: string) {
  return playbackLayers(graph, id).media
}

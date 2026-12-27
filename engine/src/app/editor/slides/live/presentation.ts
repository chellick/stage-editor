import { shallowRef, type CSSProperties } from 'vue'

import { layerMotionMatrix, placeSlide, type PlayerScene } from '@open-pencil/core/present'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getNodeLocalMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'
import type { Size } from '@open-pencil/scene-graph/primitives'

import { interactionLayout, readInteraction, type LiveData } from './index'

interface Control {
  id: string
  data: LiveData
  ancestors: SceneNode[]
}

interface Panel {
  id: string
  data: LiveData
  style: CSSProperties
}

export interface LivePage {
  id: string
  style: CSSProperties
  content: CSSProperties
  panels: Panel[]
}

function controlsIn(graph: SceneGraph, slide: SceneNode, motion?: PlayerScene['motion']) {
  const controls: Control[] = []
  const path: SceneNode[] = []
  function visit(parent: SceneNode) {
    // Smart Animate can temporarily include children of the departing slide.
    for (const id of motion?.get(parent.id)?.fields.childIds ?? parent.childIds) {
      const node = graph.getNode(id)
      if (!node || !node.visible) continue
      path.push(node)
      const data = readInteraction(node)
      if (data) controls.push({ id, data, ancestors: path.slice() })
      else if (node.childIds.length || motion?.get(id)?.fields.childIds?.length) visit(node)
      path.pop()
    }
  }
  visit(slide)
  return controls
}

function panelAt(control: Control, scene: PlayerScene): Panel {
  const { id, data, ancestors } = control
  const overlays = { layerMotion: scene.layers, motion: scene.motion }
  let matrix = Matrix.identity()
  let opacity = 1
  let node = ancestors[0]
  for (const original of ancestors) {
    const animated = scene.motion?.get(original.id)
    node = animated ? { ...original, ...animated.fields } : original
    opacity *= node.opacity * (scene.layers.get(node.id)?.opacity ?? 1)
    const motion = layerMotionMatrix(node, overlays)
    matrix = motion
      ? Matrix.multiply(
          matrix,
          Matrix.translated(node.x, node.y),
          motion,
          getNodeLocalMatrix(node, { x: 0, y: 0 })
        )
      : Matrix.multiply(matrix, getNodeLocalMatrix(node))
  }
  const { scale, width, height, padding } = interactionLayout(data, node)
  const [a, c, x, b, d, y] = matrix
  const style: CSSProperties = {
    width: width + 'px',
    height: height + 'px',
    padding,
    opacity,
    visibility: opacity > 0 && width > 0 && height > 0 ? 'visible' : 'hidden',
    transform: 'matrix(' + [a * scale, b * scale, c * scale, d * scale, x, y].join(',') + ')'
  }
  return { id, data, style }
}

function position(slide: SceneNode, frame: PlayerScene['slides'][number]['frame'], viewport: Size) {
  const { width, height } = slide
  const { x, y, scale } = placeSlide(width, height, viewport.width, viewport.height)
  return { x, y, scale, width, height, frame }
}
type Position = ReturnType<typeof position>

// A moving slide above this one hides the covered part of its controls.
// In a dissolve the upper slide covers the whole lower slide with varying alpha.
function pageStyle(p: Position, above?: Position): CSSProperties {
  const { x, y, width, height, scale, frame } = p
  const style: CSSProperties = {
    width: width + 'px',
    height: height + 'px',
    transform: `translate(${x}px,${y}px) scale(${scale})`,
    opacity: frame.opacity,
    filter: frame.dim ? `brightness(${1 - frame.dim})` : undefined
  }
  if (!above || !above.frame.opacity || !scale) return style
  if (above.frame.opacity < 1) {
    style.opacity = frame.opacity * (1 - above.frame.opacity)
    return style
  }
  const left = (above.x - x + Math.max(0, above.frame.x) * above.width * above.scale) / scale
  const top = (above.y - y + Math.max(0, above.frame.y) * above.height * above.scale) / scale
  const right = (above.x - x + Math.min(1, 1 + above.frame.x) * above.width * above.scale) / scale
  const bottom = (above.y - y + Math.min(1, 1 + above.frame.y) * above.height * above.scale) / scale
  if (right > left && bottom > top) {
    style.clipPath = `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${left}px ${top}px,${right}px ${top}px,${right}px ${bottom}px,${left}px ${bottom}px,${left}px ${top}px,0 0)`
  }
  return style
}

/** Use the exact frame that Skia is painting, including both sides of a
 * transition. Only the controls are delegated to the DOM, never their posters. */
export function useLivePresentation() {
  const pages = shallowRef<LivePage[]>([])
  // Smart Animate supplies a stable temporary list for the transition.
  // Cache that tree separately and let it go when the transition finishes.
  let cache = new WeakMap<readonly string[], Control[]>()
  let revision = -1
  let hadControls = false
  let still:
    | {
        id: string
        width: number
        height: number
        ids: ReadonlySet<string>
        islands: ReadonlySet<string>
      }
    | undefined
  function sync(
    graph: SceneGraph,
    version: number,
    scene: PlayerScene,
    viewport: Size,
    islands: ReadonlySet<string>
  ) {
    if (revision !== version) {
      cache = new WeakMap()
      still = undefined
      revision = version
    }
    // Video frames can repaint a stationary slide at 60 fps. Keep the current
    // control tree and don't trigger a Vue update for each video frame.
    const only = scene.slides.length === 1 ? scene.slides[0] : undefined
    const steady =
      only &&
      !scene.layers.size &&
      !scene.motion?.size &&
      only.frame.opacity === 1 &&
      !only.frame.x &&
      !only.frame.y &&
      !only.frame.dim
    if (
      steady &&
      still &&
      still.id === only.id &&
      still.width === viewport.width &&
      still.height === viewport.height &&
      still.islands === islands
    )
      return still.ids
    still = undefined
    const next: LivePage[] = []
    let ids: Set<string> | undefined
    let above: Position | undefined
    for (const { id, frame } of scene.slides.toReversed()) {
      const slide = graph.getNode(id)
      if (!slide) continue
      const children = scene.motion?.get(id)?.fields.childIds ?? slide.childIds
      let controls = cache.get(children)
      if (!controls) {
        controls = controlsIn(graph, slide, scene.motion)
        cache.set(children, controls)
      }
      const p = position(slide, frame, viewport)
      if (controls.length) {
        ids ??= new Set(islands)
        for (const control of controls) ids.add(control.id)
        next.unshift({
          id,
          style: pageStyle(p, above),
          content: {
            transform: `translate(${frame.x * slide.width}px,${frame.y * slide.height}px)`
          },
          panels: controls.map((control) => panelAt(control, scene))
        })
      }
      above = p
    }
    if (hadControls || next.length) pages.value = next
    hadControls = next.length > 0
    if (steady) still = { id: only.id, ...viewport, ids: ids ?? islands, islands }
    return ids ?? islands
  }
  return { pages, sync }
}

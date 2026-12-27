import type { SkiaRenderer } from '@open-pencil/core/canvas'
import {
  buildMatrix,
  createSlidePlayer,
  createTransitionPreview,
  drawPresentation,
  type PlayerScene
} from '@open-pencil/core/present'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  getParentWorldMatrix,
  getAxisAlignedWorldBounds
} from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'
import { animatesUnder, motionTimeline } from '@open-pencil/scene-graph/motion'
import {
  layerFrameAt,
  resolveSlideTransition,
  timedBuild,
  transitionFrames
} from '@open-pencil/scene-graph/slides'
import { easingPosition, easingSeconds, resolveMotion } from '@open-pencil/scene-graph/variables'

import type { Assets } from './assets'
import type { Build, OfflineSlide, Sequence } from './schema'

function samples<T>(seconds: number, read: (time: number) => T) {
  const count = Math.max(2, Math.min(120, Math.ceil(seconds * 60)))
  return Array.from({ length: count + 1 }, (_, i) => read((seconds * i) / count))
}

export function builds(graph: SceneGraph, slide: SceneNode) {
  const groups = new Map<string, number>()
  const origin = getAxisAlignedWorldBounds(slide, graph)
  const base = Matrix.translated(-origin.x, -origin.y)
  const steps: Build[] = timedBuild(graph, slide.id).map((step) => ({
    seconds: step.seconds,
    onClick: step.onClick,
    layers: step.layers.map((layer) => {
      const group = groups.size
      groups.set(layer.id, group)
      const animation = layer.step.animation
      const node = graph.getNode(layer.id)
      const parent = node?.parentId ? graph.getNode(node.parentId) : undefined
      const corner = Matrix.multiply(
        base,
        getParentWorldMatrix(parent, graph),
        Matrix.translated(node?.x ?? 0, node?.y ?? 0)
      )
      const inverse = Matrix.invert(corner)
      const { easing } = resolveMotion(graph, animation, layer.id)
      return {
        group,
        start: layer.start,
        seconds: layer.seconds,
        enter: animation.phase === 'IN',
        frames: samples(layer.seconds, (time) => {
          const value = layerFrameAt(animation, easing, time, layer.seconds)
          const { opacity } = value
          if (!node || !inverse || animation.style === 'FADE') return { opacity }
          // Conjugate the editor's exact local transform into slide coordinates.
          // CSS then composes parent and child groups in the same order as Skia.
          const [a, c, x, b, d, y] = Matrix.multiply(corner, buildMatrix(node, value), inverse)
          return { opacity, matrix: [a, b, c, d, x, y].map((n) => Math.round(n * 1e6) / 1e6) }
        })
      }
    })
  }))
  return { groups, steps }
}

interface Capture {
  assets: Assets
  renderer: SkiaRenderer
  graph: SceneGraph
  slide: SceneNode
}

/** Render Smart Animate using the editor's actual matching and interpolation, so
 * nested vectors, color changes, effects and springs survive a self-contained export. */
async function sequence(
  ctx: Capture,
  sceneAt: (time: number) => PlayerScene,
  seconds: number,
  loop: boolean
): Promise<Sequence | undefined> {
  const { renderer, graph, slide, assets } = ctx
  const scale = Math.min(1, 1280 / slide.width, 900 / slide.height)
  const width = Math.max(1, Math.round(slide.width * scale))
  const height = Math.max(1, Math.round(slide.height * scale))
  const surface = renderer.ck.MakeSurface(width, height)
  if (!surface) return
  renderer.replaceSurface(surface)
  renderer.viewportWidth = width
  renderer.viewportHeight = height
  renderer.dpr = 1
  const frames: number[] = []
  const count = Math.max(2, Math.min(120, Math.ceil(24 * seconds)))
  for (let i = 0; i < count; i++) {
    drawPresentation(renderer, graph, sceneAt((seconds * i) / count))
    const snapshot = renderer.surface.makeImageSnapshot()
    try {
      const bytes = snapshot.encodeToBytes(renderer.ck.ImageFormat.JPEG, 90)
      if (!bytes) return
      frames.push(assets.add(bytes, 'image/jpeg'))
    } finally {
      snapshot.delete()
    }
    if (i % 6 === 5)
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve())
      })
  }
  return { frames, seconds, loop }
}

export async function timing(ctx: Capture, output: OfflineSlide, hasNext: boolean) {
  const { graph, slide } = ctx
  if (
    animatesUnder(graph, slide.id) &&
    !output.build.length &&
    output.items.every((item) => item.kind === 'image' || item.kind === 'link')
  ) {
    const timeline = motionTimeline(slide)
    if (timeline.autoplay && timeline.duration > 0) {
      const player = createSlidePlayer(graph, [slide.id])
      player.start(0)
      output.timeline = await sequence(ctx, player.sceneAt, timeline.duration, timeline.loop)
    }
  }
  const motion = hasNext ? resolveSlideTransition(graph, slide) : null
  if (!motion) return
  output.delay = motion.delay
  const seconds = easingSeconds(motion.easing, motion.duration)
  if (motion.style === 'NONE' || !seconds) return
  output.transition = {
    seconds,
    frames: samples(seconds, (time) =>
      transitionFrames(motion.style, easingPosition(motion.easing, time, motion.duration))
    )
  }
  if (motion.style === 'SMART_ANIMATE') {
    const preview = createTransitionPreview(graph, slide.id)
    if (preview && preview.matched)
      output.transition.preview = await sequence(ctx, preview.sceneAt, seconds, false)
  }
}

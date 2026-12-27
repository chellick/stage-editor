import { createOffscreenRenderer, type SkiaRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { drawPresentation, placeSlide } from '@open-pencil/core/present'
import type { SceneNode } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'
import { strokeWidth, svgPath, type Mark } from '@/app/editor/present/ink'

function drawMarks(renderer: SkiaRenderer, slide: SceneNode, marks: readonly Mark[]) {
  const { ck } = renderer
  const screen = renderer.surface.getCanvas()
  const paint = new ck.Paint()
  const place = placeSlide(
    slide.width,
    slide.height,
    renderer.viewportWidth,
    renderer.viewportHeight
  )
  screen.save()
  try {
    screen.translate(place.x, place.y)
    screen.scale(place.scale, place.scale)
    paint.setStyle(ck.PaintStyle.Stroke)
    paint.setStrokeCap(ck.StrokeCap.Round)
    paint.setStrokeJoin(ck.StrokeJoin.Round)
    paint.setAntiAlias(true)
    for (const mark of marks) {
      const path = ck.Path.MakeFromSVGString(svgPath(mark))
      if (!path) continue
      try {
        const rgb = Number.parseInt(mark.color.slice(1), 16)
        paint.setColor(
          ck.Color(rgb >>> 16, (rgb >>> 8) & 255, rgb & 255, mark.highlight ? 0.48 : 1)
        )
        paint.setStrokeWidth(strokeWidth(mark, slide.width))
        screen.drawPath(path, paint)
      } finally {
        path.delete()
      }
    }
  } finally {
    screen.restore()
    paint.delete()
  }
}

/** Render just the settled slide and its active build. Screen capture would expose
 * the presenter controls, invitations, speaker notes or another application. */
export async function makeSnapshotRenderer() {
  const renderer = await createOffscreenRenderer(await getCanvasKit())
  if (!renderer) throw new Error('Could not render the audience view')
  return renderer
}

export function snapshot(
  renderer: SkiaRenderer,
  store: EditorStore,
  slide: SceneNode,
  marks?: readonly Mark[]
) {
  const ratio = Math.min(1280 / Math.max(1, slide.width), 960 / Math.max(1, slide.height))
  const width = Math.max(1, Math.round(slide.width * ratio))
  const height = Math.max(1, Math.round(slide.height * ratio))
  if (renderer.viewportWidth !== width || renderer.viewportHeight !== height) {
    const surface = renderer.ck.MakeSurface(width, height)
    if (!surface) throw new Error('Could not allocate the audience view')
    renderer.replaceSurface(surface)
    renderer.viewportWidth = width
    renderer.viewportHeight = height
    renderer.dpr = 1
  }
  drawPresentation(renderer, store.graph, store.presentationScene())
  if (marks?.length) drawMarks(renderer, slide, marks)
  const image = renderer.surface.makeImageSnapshot()
  try {
    const bytes = image.encodeToBytes(renderer.ck.ImageFormat.JPEG, 84)
    if (!bytes) throw new Error('Could not encode the audience view')
    return bytes
  } finally {
    image.delete()
  }
}

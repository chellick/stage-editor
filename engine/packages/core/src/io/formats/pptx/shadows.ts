import type PptxGenJS from 'pptxgenjs'

import type { SceneNode } from '@open-pencil/scene-graph'

import {
  inch,
  nodeScale,
  transformNodeVector,
  type PPTXGeometryContext,
  type SlideBox
} from './geometry'
import { effectiveRadius, type getSolidOffsetShadow, hex, isRounded, transparency } from './style'
/**
 * Solid offset shadows (blur 0) cannot be represented crisply with PPT shadow
 * properties (viewers render them soft), so draw a same-shaped solid shape at
 * the offset position instead.
 */
export function addSolidShadowShape(
  ctx: PPTXGeometryContext & { slide: PptxGenJS.Slide },
  node: SceneNode,
  box: SlideBox,
  opacity: number,
  shadow: NonNullable<ReturnType<typeof getSolidOffsetShadow>>
): void {
  const sp = shadow.spread
  const offset = transformNodeVector(ctx, node, shadow.offset)
  const scale = nodeScale(ctx, node)
  const spreadX = inch(ctx, sp * scale.x)
  const spreadY = inch(ctx, sp * scale.y)
  let shapeType: 'roundRect' | 'ellipse' | 'rect' = 'rect'
  if (isRounded(node)) shapeType = 'roundRect'
  else if (node.type === 'ELLIPSE') shapeType = 'ellipse'
  ctx.slide.addShape(shapeType, {
    x: box.x + offset.x - spreadX,
    y: box.y + offset.y - spreadY,
    w: box.w + spreadX * 2,
    h: box.h + spreadY * 2,
    rotate: box.rotate,
    flipH: box.flipH,
    fill: {
      color: hex(shadow.color),
      transparency: transparency(opacity * shadow.color.a)
    },
    line: { color: 'FFFFFF', transparency: 100, width: 0 },
    ...(shapeType === 'roundRect'
      ? {
          rectRadius: Math.min(
            inch(ctx, effectiveRadius(node) * Math.min(scale.x, scale.y)),
            Math.min(box.w, box.h) / 2
          )
        }
      : {})
  })
}

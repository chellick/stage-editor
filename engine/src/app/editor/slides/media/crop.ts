import { clamp } from 'es-toolkit/math'

import type { Fill } from '@open-pencil/scene-graph'
import { coverImageTransform } from '@open-pencil/scene-graph/images'
import Matrix from '@open-pencil/scene-graph/matrix'
import type { Size } from '@open-pencil/scene-graph/primitives'

export type Crop = NonNullable<Fill['imageTransform']>

/** Figma's crop is a window in normalized source coordinates. Keep the
 * source aspect ratio fixed and the window inside the decoded frame. */
export function cover(box: Size, source: Size): Crop {
  return coverImageTransform(
    Math.max(1, box.width),
    Math.max(1, box.height),
    Math.max(1, source.width),
    Math.max(1, source.height)
  )
}

export function zoomFor(base: Crop, crop: Crop) {
  return clamp(base.m00 / Math.max(1e-8, crop.m00), 1, 12)
}

export function moveCrop(crop: Crop, x: number, y: number): Crop {
  return {
    ...crop,
    m02: clamp(crop.m02 - x * crop.m00, 0, Math.max(0, 1 - crop.m00)),
    m12: clamp(crop.m12 - y * crop.m11, 0, Math.max(0, 1 - crop.m11))
  }
}

export function zoomCrop(base: Crop, previous: Crop, zoom: number, x = 0.5, y = 0.5): Crop {
  const scale = clamp(zoom, 1, 12)
  const m00 = base.m00 / scale
  const m11 = base.m11 / scale
  const m02 = previous.m02 + (previous.m00 - m00) * x
  const m12 = previous.m12 + (previous.m11 - m11) * y
  return moveCrop({ ...base, m00, m11, m02, m12 }, 0, 0)
}

/** Replacing a portrait film with a landscape one should keep the selected
 * subject in frame, while the new film keeps its own pixel proportions. */
export function reframe(crop: Crop, box: Size, from: Size, to: Size) {
  if (from.width * to.height === from.height * to.width) return { ...crop }
  return zoomCrop(cover(box, to), crop, zoomFor(cover(box, from), crop))
}

/** The CSS fallback and offline player use the same normalized source
 * window as the editor's GPU renderer. */
export function cropTransform(crop: Crop | undefined, width: number, height: number) {
  if (!crop || width <= 0 || height <= 0) return
  const inverse = Matrix.invert(Matrix.fromAffine(crop))
  if (!inverse) return
  const [a, c, x, b, d, y] = inverse
  return (
    'matrix(' +
    [a, (b * height) / width, (c * width) / height, d, x * width, y * height].join(',') +
    ')'
  )
}

import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import { withMediaAppearance, type MediaAppearance } from '@open-pencil/scene-graph/slides'

import { TRANSPARENT } from '#core/constants'

import type { SlideContext } from './import/context'
import { color } from './import/theme'
import { restorePictureMesh, savePictureMesh } from './mesh'
import { add, attr, child, children, EXTRA, num, path, type Element } from './opc'
import type { Picture } from './pictures'
import { clamp01, hex } from './style'

const adjustments = [
  'exposure',
  'contrast',
  'saturation',
  'temperature',
  'tint',
  'highlights',
  'shadows'
] as const
const fraction = (value: number) => Math.round(value * 100000)
const normalized = (value: number) => Math.max(-1, Math.min(1, value))

/** Keep the original media part replaceable, independent of the receiving app's
 * poster effects support. DrawingML applies blur and tint after the source crop. */
export function writePictureStyle(pic: Element, props: Element, picture: Picture) {
  const { appearance, cornerRatio, fitRatio, fill } = picture
  if (picture.mesh) savePictureMesh(props, picture.mesh, picture.bytes)
  const geometry = path(pic, 'spPr', 'prstGeom')
  if (geometry && cornerRatio > 0) {
    geometry.setAttribute('prst', 'roundRect')
    const list = child(geometry, 'avLst') ?? add(geometry, 'a:avLst')
    add(list, 'a:gd', { name: 'adj', fmla: 'val ' + String(fraction(cornerRatio)) })
  }
  if (fitRatio) {
    props.setAttribute('frameX', String(fitRatio.x))
    props.setAttribute('frameY', String(fitRatio.y))
  }
  const blip = path(pic, 'blipFill', 'blip')
  if (!blip) return
  const trailing = child(blip, 'extLst')
  const filter = fill.filters
  if (filter) {
    for (const field of adjustments) {
      const value = filter[field]
      if (value && Number.isFinite(value)) props.setAttribute(field, String(normalized(value)))
    }
    if (filter.exposure || filter.contrast)
      add(blip, 'a:lum', {
        bright: fraction(normalized(filter.exposure ?? 0)),
        contrast: fraction(normalized(filter.contrast ?? 0))
      })
    if (filter.saturation === -1) add(blip, 'a:grayscl')
  }
  if (appearance) {
    const { overlay, blur } = appearance
    if (blur) {
      props.setAttribute('blur', String(blur))
      add(blip, 'a:blur', { rad: Math.round(blur * picture.emus), grow: 0 })
    }
    if (overlay.a > 0) {
      props.setAttribute('overlay', [overlay.r, overlay.g, overlay.b, overlay.a].join(','))
      const tint = add(
        add(add(blip, 'a:fillOverlay', { blend: 'over' }), 'a:solidFill'),
        'a:srgbClr',
        { val: hex(overlay) }
      )
      add(tint, 'a:alpha', { val: fraction(overlay.a) })
    }
  }
  if (trailing) blip.appendChild(trailing)
}

function readFilters(blip: Element, props: Element | null | undefined) {
  const filters: NonNullable<Fill['filters']> = {}
  const lum = child(blip, 'lum')
  for (const field of adjustments) {
    const value = num(props, field)
    if (value) filters[field] = normalized(value)
  }
  if (lum) {
    filters.exposure ??= normalized(num(lum, 'bright') / 100000)
    filters.contrast ??= normalized(num(lum, 'contrast') / 100000)
  }
  if (child(blip, 'grayscl')) filters.saturation = -1
  return filters
}
function appearanceOf(hash: string, props: Element | undefined): MediaAppearance | null {
  if (!props) return null
  const blur = Math.min(100, Math.max(0, num(props, 'blur')))
  const values = attr(props, 'overlay').split(',').map(Number)
  const [r, g, b, a] =
    values.length === 4 && values.every(Number.isFinite) ? values.map(clamp01) : [0, 0, 0, 0]
  return blur || a ? { hash, blur, overlay: { r, g, b, a } } : null
}

function nativeAppearance(ctx: SlideContext, hash: string, blip: Element): MediaAppearance | null {
  const blur = Math.min(100, Math.max(0, num(child(blip, 'blur'), 'rad') * ctx.scale))
  const source = child(blip, 'fillOverlay')
  const solid = child(source, 'solidFill')
  const tint = solid && attr(source, 'blend', 'over') === 'over' ? color(ctx, solid) : TRANSPARENT
  return blur || tint.a ? { hash, blur, overlay: tint } : null
}
export function readPictureStyle(
  ctx: SlideContext,
  shape: Element,
  paint: Pick<SceneNode, 'pluginData' | 'fills'>
) {
  const saved =
    shape.getElementsByTagNameNS(EXTRA, 'playback').item(0) ??
    shape.getElementsByTagNameNS(EXTRA, 'picture').item(0)
  const blip = path(shape, 'blipFill', 'blip')
  const fill = paint.fills[0]
  if (!blip || !fill) return
  if (saved && !child(child(shape, 'blipFill'), 'srcRect')) restorePictureMesh(paint, fill, saved)
  const filters = readFilters(blip, saved)
  if (Object.keys(filters).length) fill.filters = filters
  const hash = fill.videoHash ?? fill.imageHash
  const effect = hash
    ? (appearanceOf(hash, saved ?? undefined) ?? nativeAppearance(ctx, hash, blip))
    : null
  if (effect) paint.pluginData = withMediaAppearance(paint, effect)
}

export function pictureBounds<T extends Rect>(shape: Element, base: T) {
  const props =
    shape.getElementsByTagNameNS(EXTRA, 'playback').item(0) ??
    shape.getElementsByTagNameNS(EXTRA, 'picture').item(0)
  const factor = (key: string) => Math.min(100, Math.max(1, num(props, key, 1)))
  const width = base.width * factor('frameX'),
    height = base.height * factor('frameY')
  const geometry = path(shape, 'spPr', 'prstGeom')
  const adjustment = children(child(geometry, 'avLst'), 'gd').find((n) => attr(n, 'name') === 'adj')
  const raw = /^val\s+([-+.\d]+)$/.exec(attr(adjustment, 'fmla'))
  const ratio =
    raw && Number.isFinite(Number(raw[1]))
      ? Math.min(0.5, Math.max(0, Number(raw[1]) / 100000))
      : 1 / 6
  const cornerRadius = attr(geometry, 'prst') === 'roundRect' ? Math.min(width, height) * ratio : 0
  return {
    ...base,
    width,
    height,
    x: base.x + (base.width - width) / 2,
    y: base.y + (base.height - height) / 2,
    cornerRadius
  }
}

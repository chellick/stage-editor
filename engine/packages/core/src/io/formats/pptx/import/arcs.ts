import type { Vector } from '@open-pencil/scene-graph/primitives'

import { attr, num, type Element } from '#core/io/formats/pptx/opc'

const turn = 2 * Math.PI
function angle(element: Element, field: string) {
  const token = /^(\d*)cd(2|4|8|16|32)$/.exec(attr(element, field))
  if (token) return (turn * Number(token[1] || 1)) / Number(token[2])
  return (num(element, field) * Math.PI) / 10800000
}

/** A DrawingML arc begins at the preceding point. Convert its polar bearings to
 * ellipse parameters before scaling the path into the shape's coordinate system. */
export function arcTo(
  command: Element,
  origin: Vector,
  sx: number,
  sy: number,
  line: (endpoint: Vector, a: Vector, b: Vector) => void
) {
  const width = num(command, 'wR'),
    height = num(command, 'hR')
  const start = angle(command, 'stAng'),
    sweep = angle(command, 'swAng')
  if (!(width > 0 && height > 0 && Math.abs(sweep) > 0 && Math.abs(sweep) <= turn + 0.00001)) return
  const rx = width * sx,
    ry = height * sy
  const param = (v: number) => Math.atan2(width * Math.sin(v), height * Math.cos(v))
  const first = param(start)
  const delta = param(start + sweep) - first
  const span = sweep > 0 && delta <= 0 ? delta + turn : delta
  const full = Math.abs(Math.abs(sweep) - turn) < 1e-8
  const signed = sweep < 0 && span >= 0 ? span - turn : span
  const count = full ? 4 : Math.max(1, Math.ceil(Math.abs(signed) / (Math.PI / 2)))
  const step = (full ? sweep : signed) / count
  const k = (4 * Math.tan(step / 4)) / 3
  const cx = origin.x - rx * Math.cos(first),
    cy = origin.y - ry * Math.sin(first)
  const point = (a: number) => ({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) })
  for (let i = 0; i < count; i++) {
    const a = first + i * step,
      b = a + step
    const from = point(a),
      to = full && i === count - 1 ? origin : point(b)
    line(
      to,
      { x: from.x - k * rx * Math.sin(a), y: from.y + k * ry * Math.cos(a) },
      { x: to.x + k * rx * Math.sin(b), y: to.y - k * ry * Math.cos(b) }
    )
  }
}

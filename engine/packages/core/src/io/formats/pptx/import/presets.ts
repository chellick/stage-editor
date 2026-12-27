import type { VectorNetwork } from '@open-pencil/scene-graph'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { attr, child, children, type Parent } from '#core/io/formats/pptx/opc'

/** One vertex of a closed DrawingML outline, followed by its optional incoming Bézier controls. */
type Knot = [number, number, number?, number?, number?, number?]
type Ring = Knot[]

function ring(outer: Ring, width: number, height: number, hole?: Ring) {
  const shape: VectorNetwork = { vertices: [], segments: [], regions: [] }
  const point = (x: number, y: number) => ({ x: x * width, y: y * height })
  const tangent = (origin: Vector, x?: number, y?: number) =>
    x === undefined || y === undefined
      ? { x: 0, y: 0 }
      : { x: x * width - origin.x, y: y * height - origin.y }
  const loops = [outer, ...(hole ? [hole] : [])].map((vertices) => {
    const offset = shape.vertices.length
    for (const [x, y] of vertices) shape.vertices.push(point(x, y))
    return vertices.map((_, i) => {
      const next = (i + 1) % vertices.length
      const [, , ax, ay, bx, by] = vertices[next]
      const start = offset + i,
        end = offset + next
      const id = shape.segments.length
      shape.segments.push({
        start,
        end,
        tangentStart: tangent(shape.vertices[start], ax, ay),
        tangentEnd: tangent(shape.vertices[end], bx, by)
      })
      return id
    })
  })
  shape.regions.push({ windingRule: hole ? 'EVENODD' : 'NONZERO', loops })
  return shape
}

function ellipse(rx: number, ry: number): Ring {
  const k = (4 * (Math.SQRT2 - 1)) / 3
  const x = 0.5 + rx,
    y = 0.5 + ry,
    a = 0.5 - rx,
    b = 0.5 - ry
  const dx = rx * k,
    dy = ry * k
  return [
    [0.5, b, a, 0.5 - dy, 0.5 - dx, b],
    [x, 0.5, 0.5 + dx, b, x, 0.5 - dy],
    [0.5, y, x, 0.5 + dy, 0.5 + dx, y],
    [a, 0.5, 0.5 - dx, y, a, 0.5 + dy]
  ]
}

function radial(sides: number, ratio?: number): Ring {
  const points = ratio === undefined ? sides : sides * 2
  const start = sides % 2 === 0 && !ratio ? Math.PI / sides : 0
  const rays = Array.from({ length: points }, (_, i) => {
    const radius = i % 2 && ratio !== undefined ? ratio : 1
    const a = (i * 2 * Math.PI) / points + start
    return { x: radius * Math.sin(a), y: -radius * Math.cos(a) }
  })
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const { x, y } of rays) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  const width = right - left,
    height = bottom - top
  return rays.map((p) => [(p.x - left) / width, (p.y - top) / height])
}

/** The shaft and head adjustments use different coordinate systems. A head is relative to
 * the shortest edge. A shaft is relative to its own thickness, even for vertical arrows. */
function arrow(kind: string, width: number, height: number, shaft: number, tip: number): Ring {
  const vertical = kind === 'upArrow' || kind === 'downArrow' || kind === 'upDownArrow'
  const double = kind === 'upDownArrow' || kind === 'leftRightArrow'
  const a = (1 - Math.min(1, shaft)) / 2
  const cut = Math.min(
    double ? 0.5 : 1,
    (tip * Math.min(width, height)) / (vertical ? height : width)
  )
  const end = 1 - cut
  const right: Ring = [
    [end, a],
    [end, 0],
    [1, 0.5],
    [end, 1],
    [end, 1 - a]
  ]
  const left: Ring = double
    ? [
        [cut, 1 - a],
        [cut, 1],
        [0, 0.5],
        [cut, 0],
        [cut, a]
      ]
    : [
        [0, 1 - a],
        [0, a]
      ]
  return [...right, ...left].map(([x, y]) => {
    if (kind === 'upArrow') return [y, 1 - x]
    if (kind === 'leftArrow') return [1 - x, y]
    if (vertical) return [y, x]
    return [x, y]
  })
}

const STAR_INNER = new Map([
  [4, 0.25],
  [5, 0.38196],
  [6, 0.57736],
  [7, 0.69398],
  [8, 0.75],
  [10, 0.78886],
  [12, 0.75],
  [16, 0.75],
  [24, 0.75],
  [32, 0.75]
])
const REGULAR = new Map([
  ['pentagon', 5],
  ['heptagon', 7],
  ['decagon', 10],
  ['dodecagon', 12]
])
const ARROWS = new Set([
  'upArrow',
  'leftArrow',
  'downArrow',
  'rightArrow',
  'leftRightArrow',
  'upDownArrow'
])
const FIXED = new Map<string, Ring>([
  [
    'diamond',
    [
      [0.5, 0],
      [1, 0.5],
      [0.5, 1],
      [0, 0.5]
    ]
  ],
  [
    'flowChartDecision',
    [
      [0.5, 0],
      [1, 0.5],
      [0.5, 1],
      [0, 0.5]
    ]
  ],
  [
    'rtTriangle',
    [
      [0, 0],
      [1, 1],
      [0, 1]
    ]
  ],
  [
    'flowChartExtract',
    [
      [0.5, 0],
      [1, 1],
      [0, 1]
    ]
  ],
  [
    'flowChartMerge',
    [
      [0, 0],
      [1, 0],
      [0.5, 1]
    ]
  ],
  [
    'flowChartOffpageConnector',
    [
      [0, 0],
      [1, 0],
      [1, 0.8],
      [0.5, 1],
      [0, 0.8]
    ]
  ],
  [
    'flowChartInputOutput',
    [
      [0.2, 0],
      [1, 0],
      [0.8, 1],
      [0, 1]
    ]
  ],
  [
    'flowChartManualOperation',
    [
      [0, 0],
      [1, 0],
      [0.8, 1],
      [0.2, 1]
    ]
  ],
  [
    'flowChartPreparation',
    [
      [0.25, 0],
      [0.75, 0],
      [1, 0.5],
      [0.75, 1],
      [0.25, 1],
      [0, 0.5]
    ]
  ],
  [
    'flowChartManualInput',
    [
      [0, 0.2],
      [1, 0],
      [1, 1],
      [0, 1]
    ]
  ],
  [
    'flowChartDocument',
    [
      [0, 0],
      [1, 0],
      [1, 0.82],
      [0, 0.93, 0.66, 0.52, 0.34, 1.24]
    ]
  ],
  [
    'heart',
    [
      [0.5, 0.25, 0.01, -0.08, 0.38, -0.085],
      [1, 0.25, 0.62, -0.085, 0.99, -0.08],
      [0.5, 1, 1, 0.58, 0.72, 0.84],
      [0, 0.25, 0.28, 0.84, 0, 0.58]
    ]
  ]
])

export function presetOutline(props: Parent, kind: string, width: number, height: number) {
  if (!kind || width <= 0 || height <= 0) return
  const fixed = FIXED.get(kind)
  if (fixed) return ring(fixed, width, height)
  const adjustments = new Map<string, number>()
  for (const item of children(child(child(props, 'prstGeom'), 'avLst'), 'gd')) {
    const value = /^val\s+([-+]?\d+)$/.exec(attr(item, 'fmla').trim())
    if (value) adjustments.set(attr(item, 'name'), Number(value[1]) / 100000)
  }
  function adj(fallback: number, name = 'adj', max = 1) {
    return Math.max(0, Math.min(max, adjustments.get(name) ?? fallback))
  }
  const make = (outer: Ring, hole?: Ring) => ring(outer, width, height, hole)
  const ss = Math.min(width, height)
  const cutX = (ratio: number) => Math.min(1, (ratio * ss) / width)
  const cutY = (ratio: number) => Math.min(1, (ratio * ss) / height)
  const star = Number(/^star(\d{1,2})$/.exec(kind)?.[1])
  const radius = STAR_INNER.get(star)
  if (radius) return make(radial(star, 2 * adj(radius / 2, 'adj', 0.5)))
  const sides = REGULAR.get(kind)
  if (sides) return make(radial(sides))
  if (ARROWS.has(kind))
    return make(
      arrow(kind, width, height, adj(0.5, 'adj1'), adj(0.5, 'adj2', width / ss + height / ss))
    )
  if (kind === 'donut' || kind === 'frame') {
    const amount = adj(kind === 'donut' ? 0.25 : 0.125, 'adj', 0.5)
    const x = cutX(amount),
      y = cutY(amount)
    if (kind === 'donut') return make(ellipse(0.5, 0.5), ellipse(0.5 - x, 0.5 - y))
    return make(
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1]
      ],
      [
        [x, y],
        [1 - x, y],
        [1 - x, 1 - y],
        [x, 1 - y]
      ]
    )
  }
  return polygon({ kind, adj, make, cutX, cutY, horizontal: width / ss })
}

function polygon({
  kind,
  adj,
  make,
  cutX,
  cutY,
  horizontal
}: {
  kind: string
  adj: (fallback: number, name?: string, max?: number) => number
  make: (outer: Ring) => VectorNetwork
  cutX: (ratio: number) => number
  cutY: (ratio: number) => number
  horizontal: number
}) {
  if (kind === 'chevron' || kind === 'homePlate') {
    const a = cutX(adj(0.5, 'adj', horizontal))
    const result: Ring = [
      [0, 0],
      [1 - a, 0],
      [1, 0.5],
      [1 - a, 1],
      [0, 1]
    ]
    if (kind === 'chevron') result.push([a, 0.5])
    return make(result)
  }
  if (kind === 'triangle')
    return make([
      [adj(0.5), 0],
      [1, 1],
      [0, 1]
    ])
  if (kind === 'hexagon') {
    const a = Math.min(0.5, cutX(adj(0.25, 'adj', horizontal)))
    return make([
      [a, 0],
      [1 - a, 0],
      [1, 0.5],
      [1 - a, 1],
      [a, 1],
      [0, 0.5]
    ])
  }
  if (kind === 'octagon') {
    const a = adj(1 - 1 / Math.SQRT2, 'adj', 0.5),
      x = cutX(a),
      y = cutY(a)
    return make([
      [x, 0],
      [1 - x, 0],
      [1, y],
      [1, 1 - y],
      [1 - x, 1],
      [x, 1],
      [0, 1 - y],
      [0, y]
    ])
  }
  if (kind === 'parallelogram') {
    const x = cutX(adj(0.25, 'adj', horizontal))
    return make([
      [x, 0],
      [1, 0],
      [1 - x, 1],
      [0, 1]
    ])
  }
  if (kind === 'trapezoid' || kind === 'nonIsoscelesTrapezoid') {
    const left = kind === 'trapezoid' ? adj(0.25) : adj(0.25, 'adj1')
    const right = kind === 'trapezoid' ? left : adj(0.25, 'adj2')
    return make([
      [cutX(left), 0],
      [1 - cutX(right), 0],
      [1, 1],
      [0, 1]
    ])
  }
  if (kind === 'plus' || kind === 'mathPlus') {
    const a = adj(0.25, 'adj', 0.5),
      x = cutX(a),
      y = cutY(a)
    return make([
      [x, 0],
      [1 - x, 0],
      [1 - x, y],
      [1, y],
      [1, 1 - y],
      [1 - x, 1 - y],
      [1 - x, 1],
      [x, 1],
      [x, 1 - y],
      [0, 1 - y],
      [0, y],
      [x, y]
    ])
  }
}

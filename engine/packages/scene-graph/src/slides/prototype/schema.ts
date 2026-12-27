import * as v from 'valibot'

import { curves, triggers, modes, directions, transitions } from './flow'

const triggerSchema = v.picklist(triggers)
export const flowSchema = v.object({
  kind: v.picklist(modes),
  trigger: v.optional(triggerSchema),
  key: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(255))),
  target: v.optional(v.pipe(v.string(), v.maxLength(1024))),
  effect: v.picklist(transitions),
  direction: v.picklist(directions),
  easing: v.optional(v.picklist(curves)),
  seconds: v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(10)),
  delay: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0.1), v.maxValue(600)))
})
export const flowsSchema = v.pipe(v.array(flowSchema), v.minLength(1), v.maxLength(512))
export type Flow = v.InferOutput<typeof flowSchema>

/** References are indices into this one self-contained snapshot. Never store a
 * source file path, a source node identifier, an executable action or a URL. */
export const PROTOTYPE_LIMITS = {
  frames: 80,
  actions: 512,
  dimension: 65536,
  inputBytes: 128 * 1024 * 1024,
  outputBytes: 64 * 1024 * 1024
} as const

const dimensionSchema = v.pipe(
  v.number(),
  v.finite(),
  v.minValue(1),
  v.maxValue(PROTOTYPE_LIMITS.dimension)
)
const coordinateSchema = v.pipe(v.number(), v.finite(), v.minValue(-131072), v.maxValue(131072))
const labelSchema = v.pipe(v.string(), v.maxLength(160))
const indexSchema = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(0),
  v.maxValue(PROTOTYPE_LIMITS.frames - 1)
)
const imageSchema = v.pipe(v.string(), v.regex(/^[0-9a-f]{40}$/))
const actionSchema = v.object({
  zone: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(512))),
  trigger: v.optional(triggerSchema),
  key: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(255))),
  kind: v.picklist(['go', 'back', 'open', 'close', 'swap', 'scroll']),
  target: indexSchema,
  label: labelSchema,
  points: v.pipe(
    v.array(coordinateSchema),
    v.maxLength(128),
    v.check((p) => p.length % 2 === 0)
  ),
  delay: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0.1), v.maxValue(600))),
  effect: v.picklist(['cut', 'fade', 'push', 'slide', 'out', 'smart']),
  direction: v.picklist(['left', 'right', 'top', 'bottom']),
  easing: v.picklist(curves),
  seconds: v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(10)),
  x: v.optional(coordinateSchema),
  y: v.optional(coordinateSchema),
  preserveScroll: v.optional(v.boolean())
})
export const overlayPositionSchema = v.picklist([
  'CENTER',
  'TOP_LEFT',
  'TOP_CENTER',
  'TOP_RIGHT',
  'BOTTOM_LEFT',
  'BOTTOM_CENTER',
  'BOTTOM_RIGHT',
  'MANUAL'
])
const unitSchema = v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(1))
const layerSchema = v.object({
  slot: v.pipe(v.number(), v.integer(), v.minValue(0)),
  parent: v.pipe(v.number(), v.integer(), v.minValue(-1)),
  x: coordinateSchema,
  y: coordinateSchema,
  w: coordinateSchema,
  h: coordinateSchema,
  angle: coordinateSchema,
  alpha: unitSchema,
  radii: v.tuple([coordinateSchema, coordinateSchema, coordinateSchema, coordinateSchema]),
  oval: v.boolean(),
  clip: v.boolean(),
  fill: v.optional(v.tuple([unitSchema, unitSchema, unitSchema, unitSchema])),
  image: v.optional(imageSchema),
  inset: v.optional(
    v.tuple([coordinateSchema, coordinateSchema, coordinateSchema, coordinateSchema])
  )
})
export type PrototypeLayer = v.InferOutput<typeof layerSchema>
function validTree(layers: PrototypeLayer[]) {
  const depths: number[] = []
  const slots = new Set<number>()
  return layers.every((layer, i) => {
    const depth = layer.parent < 0 ? 0 : depths[layer.parent] + 1
    depths.push(depth)
    if (layer.parent >= i || depth > 128 || slots.has(layer.slot) || layer.w < 0 || layer.h < 0)
      return false
    slots.add(layer.slot)
    return true
  })
}
const frameSchema = v.object({
  name: labelSchema,
  width: dimensionSchema,
  height: dimensionSchema,
  contentWidth: dimensionSchema,
  contentHeight: dimensionSchema,
  poster: imageSchema,
  image: imageSchema,
  dismiss: v.boolean(),
  position: overlayPositionSchema,
  layers: v.optional(v.pipe(v.array(layerSchema), v.maxLength(4096), v.check(validTree))),
  actions: v.pipe(v.array(actionSchema), v.maxLength(PROTOTYPE_LIMITS.actions))
})

export const prototypeSchema = v.pipe(
  v.object({
    version: v.literal(1),
    fit: v.picklist(['FIT', 'FILL']),
    hints: v.boolean(),
    start: indexSchema,
    frames: v.pipe(v.array(frameSchema), v.minLength(1), v.maxLength(PROTOTYPE_LIMITS.frames))
  }),
  v.check(
    ({ frames, start }) =>
      start < frames.length &&
      frames.every(
        (f) =>
          f.contentWidth >= f.width &&
          f.contentHeight >= f.height &&
          f.actions.every(
            (a) => a.target < frames.length && (a.delay !== undefined || a.points.length >= 6)
          )
      ) &&
      frames.reduce((sum, f) => sum + f.actions.length, 0) <= PROTOTYPE_LIMITS.actions
  )
)

export type SlidePrototype = v.InferOutput<typeof prototypeSchema>
export type PrototypeFrame = SlidePrototype['frames'][number]
export type PrototypeAction = PrototypeFrame['actions'][number]

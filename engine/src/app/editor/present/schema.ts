import * as v from 'valibot'

import { speakerNotesFormatSchema } from '@open-pencil/scene-graph/slides'

import {
  engagementStatusSchema,
  engagementCommandSchema
} from '@/app/editor/slides/audience/engagement/schema'

const numberSchema = v.pipe(v.number(), v.finite())
const pointSchema = v.object({ x: numberSchema, y: numberSchema })
export const tools = ['pointer', 'laser', 'spot', 'pen', 'highlighter', 'eraser'] as const
export const pigments = [
  '#ff5c16',
  '#ffcb2f',
  '#58d37b',
  '#328aff',
  '#c666ec',
  '#ffffff',
  '#18181b'
] as const
const toolSchema = v.picklist(tools)
const pigmentSchema = v.picklist(pigments)
const lineSchema = v.object({
  color: pigmentSchema,
  highlight: v.boolean(),
  points: v.pipe(v.array(pointSchema), v.maxLength(3000))
})
export const boardSchema = v.object({
  type: v.literal('board'),
  id: v.string(),
  width: numberSchema,
  height: numberSchema,
  tool: toolSchema,
  color: pigmentSchema,
  blank: v.nullable(v.picklist(['black', 'white'])),
  paused: v.boolean(),
  strokes: v.pipe(v.array(lineSchema), v.maxLength(100)),
  pointer: v.nullable(pointSchema)
})
export const deltaSchema = v.object({
  ...boardSchema.entries,
  type: v.literal('delta'),
  keep: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(100))
})
export type InkDelta = v.InferOutput<typeof deltaSchema>
export const inkCommandSchema = v.variant('type', [
  v.object({ type: v.literal('tool'), tool: toolSchema }),
  v.object({ type: v.literal('color'), color: pigmentSchema }),
  v.object({ type: v.literal('blank'), color: v.picklist(['black', 'white']) }),
  v.object({
    type: v.literal('gesture'),
    id: v.string(),
    phase: v.picklist(['down', 'move', 'up', 'leave']),
    point: pointSchema
  }),
  v.object({ type: v.literal('clear') }),
  v.object({ type: v.literal('undo') }),
  v.object({ type: v.literal('pause') })
])
export type InkCommand = v.InferOutput<typeof inkCommandSchema>
export type Board = v.InferOutput<typeof boardSchema>
export type Tool = Board['tool']
export type Mark = Board['strokes'][number]
export type Point = Mark['points'][number]

/** The channel a presentation and its presenter's window talk on, by the presentation's ID. */
export function presenterChannelName(presentationId: string): string {
  return `openpencil-presenter:${presentationId}`
}

const slideSchema = v.object({
  id: v.string(),
  /** Its number among the slides presented. */
  number: v.number(),
  thumbnail: v.nullable(v.string()),
  notes: v.string(),
  notesFormat: v.optional(speakerNotesFormatSchema)
})

/** Where the presentation is, as the window presenting it tells its presenter. */
export const presenterStatusSchema = v.object({
  type: v.literal('status'),
  title: v.string(),
  slides: v.array(slideSchema),
  index: v.number(),
  played: v.number(),
  steps: v.number(),
  startedAt: v.number()
})
export type PresenterStatus = v.InferOutput<typeof presenterStatusSchema>
export type PresenterSlide = v.InferOutput<typeof slideSchema>

/** What the presenting window tells its presenter: where it is, or that it ended. */
export const presenterUpdateSchema = v.variant('type', [
  presenterStatusSchema,
  engagementStatusSchema,
  boardSchema,
  deltaSchema,
  v.object({ type: v.literal('thumbnail'), id: v.string(), thumbnail: v.nullable(v.string()) }),
  v.object({ type: v.literal('current'), id: v.string(), thumbnail: v.string() }),
  v.object({ type: v.literal('ended') })
])
export type PresenterUpdate = v.InferOutput<typeof presenterUpdateSchema>

/** What the presenter asks of the presenting window. */
export const presenterCommandSchema = v.variant('type', [
  inkCommandSchema,
  engagementCommandSchema,
  v.object({ type: v.literal('hello') }),
  v.object({ type: v.literal('bye') }),
  v.object({
    type: v.literal('thumbnail'),
    index: v.pipe(v.number(), v.integer(), v.minValue(0)),
    visible: v.boolean()
  }),
  v.object({ type: v.literal('next') }),
  v.object({ type: v.literal('previous') }),
  v.object({ type: v.literal('slide'), index: v.pipe(v.number(), v.integer(), v.minValue(0)) }),
  v.object({ type: v.literal('stop') })
])
export type PresenterCommand = v.InferOutput<typeof presenterCommandSchema>

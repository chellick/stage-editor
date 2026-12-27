import * as v from 'valibot'

export const reactions = ['heart', 'clap', 'sparkle', 'laugh', 'wow', 'curious'] as const
export type Reaction = (typeof reactions)[number]
export const glyphs: Record<Reaction, string> = {
  heart: '❤️',
  clap: '👏',
  sparkle: '✨',
  laugh: '😂',
  wow: '😮',
  curious: '🤔'
}
const countSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(0))
const guestSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(600))
const questionSchema = v.object({
  number: countSchema,
  slide: countSchema,
  guest: guestSchema,
  text: v.pipe(v.string(), v.maxLength(240)),
  state: v.picklist(['pending', 'featured', 'answered', 'dismissed'])
})
const requestSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(1))
const spotlightSchema = v.object({
  request: requestSchema,
  guest: guestSchema,
  accepted: v.boolean()
})
const controlsSchema = v.object({
  spotlight: v.nullable(spotlightSchema),
  questions: v.boolean(),
  reactions: v.boolean(),
  blocked: v.pipe(v.array(guestSchema), v.maxLength(600)),
  feature: v.nullable(countSchema)
})
export const engagementStatusSchema = v.object({
  type: v.literal('engagement'),
  room: v.string(),
  live: v.boolean(),
  failed: v.boolean(),
  paused: v.boolean(),
  controls: controlsSchema,
  notice: v.nullable(
    v.object({
      guest: guestSchema,
      kind: v.picklist(['declined', 'released', 'ended', 'expired'])
    })
  ),
  questions: v.pipe(v.array(questionSchema), v.maxLength(300)),
  active: v.pipe(v.array(guestSchema), v.maxLength(600)),
  visitors: countSchema,
  peak: countSchema,
  slides: v.array(
    v.object({
      slide: countSchema,
      visits: countSchema,
      milliseconds: countSchema,
      viewers: countSchema,
      submissions: countSchema,
      questions: countSchema,
      counts: v.object({
        heart: countSchema,
        clap: countSchema,
        sparkle: countSchema,
        laugh: countSchema,
        wow: countSchema,
        curious: countSchema
      })
    })
  )
})
export const engagementCommandSchema = v.object({
  type: v.literal('moderate'),
  room: v.string(),
  edit: v.variant('kind', [
    v.object({ kind: v.literal('export') }),
    v.object({ kind: v.literal('invite'), guest: guestSchema }),
    v.object({ kind: v.literal('revoke'), request: requestSchema }),
    v.object({ kind: v.literal('questions'), allow: v.boolean() }),
    v.object({ kind: v.literal('reactions'), allow: v.boolean() }),
    v.object({ kind: v.literal('block'), guest: guestSchema, block: v.boolean() }),
    v.object({
      kind: v.literal('question'),
      number: countSchema,
      state: questionSchema.entries.state
    })
  ])
})
export type AudienceQuestion = v.InferOutput<typeof questionSchema>
export type AudienceSettings = v.InferOutput<typeof controlsSchema>
export type EngagementStatus = v.InferOutput<typeof engagementStatusSchema>
export type Moderation = v.InferOutput<typeof engagementCommandSchema>
export type SlideReport = EngagementStatus['slides'][number]

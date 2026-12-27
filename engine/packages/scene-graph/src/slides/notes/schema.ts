import * as v from 'valibot'

const indexSchema = v.pipe(v.number(), v.integer(), v.minValue(0))
const listSchema = v.object({
  row: indexSchema,
  kind: v.picklist(['bullet', 'number']),
  depth: v.pipe(indexSchema, v.maxValue(8))
})
const noteMarkSchema = v.object({
  start: indexSchema,
  length: v.pipe(indexSchema, v.minValue(1)),
  format: v.pipe(indexSchema, v.minValue(1), v.maxValue(255))
})
export const speakerNotesFormatSchema = v.object({
  marks: v.array(noteMarkSchema),
  lists: v.array(listSchema)
})
export type SpeakerNotesFormat = v.InferOutput<typeof speakerNotesFormatSchema>

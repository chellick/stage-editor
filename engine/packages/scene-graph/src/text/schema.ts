import * as v from 'valibot'

/** A line height or letter spacing as files carry it: pixels, or a percent of the font size. */
export const textLengthSchema = v.object({
  value: v.number(),
  unit: v.picklist(['PIXELS', 'PERCENT'])
})

const drawingDistanceSchema = v.pipe(v.number(), v.finite(), v.minValue(-1e7), v.maxValue(1e7))

/** Details DrawingML sets independently of list depth, a distinction Figma lines omit. */
export const officeParagraphSchema = v.object({
  margin: drawingDistanceSchema,
  indent: drawingDistanceSchema,
  bullet: v.optional(v.pipe(v.string(), v.maxLength(16))),
  numbering: v.optional(
    v.pipe(
      v.string(),
      v.regex(/^(?:arabic|alphaLc|alphaUc|romanLc|romanUc)(?:Period|Plain|ParenR|ParenBoth)$/)
    )
  ),
  startAt: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(32767))),
  alignment: v.optional(v.picklist(['LEFT', 'CENTER', 'RIGHT', 'JUSTIFIED'])),
  continuation: v.optional(v.boolean())
})
export type OfficeParagraph = v.InferOutput<typeof officeParagraphSchema>

export const savedOfficeParagraphsSchema = v.pipe(
  v.array(
    v.object({
      row: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(100000)),
      style: officeParagraphSchema
    })
  ),
  v.maxLength(100000)
)

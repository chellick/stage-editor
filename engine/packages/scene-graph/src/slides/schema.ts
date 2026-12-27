import * as v from 'valibot'

const timeSchema = v.pipe(v.number(), v.finite(), v.minValue(0))

/** All times are seconds. A zero end means the natural end, including for clips of unknown duration. */
const unit = v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(1))

/** Backdrop adjustments apply to the media fill alone. A clip keeps its look across poster changes. */
export const mediaAppearanceSchema = v.object({
  hash: v.pipe(v.string(), v.regex(/^[a-f0-9]{40}$/i)),
  blur: v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100)),
  overlay: v.object({ r: unit, g: unit, b: unit, a: unit })
})
export type MediaAppearance = v.InferOutput<typeof mediaAppearanceSchema>

export const slideMediaSchema = v.pipe(
  v.object({
    hash: v.pipe(v.string(), v.regex(/^[a-f0-9]{40}$/)),
    kind: v.picklist(['video', 'audio']),
    mime: v.pipe(v.string(), v.regex(/^(?:(?:audio|video)\/[a-z0-9.+-]{1,60})?$/)),
    duration: timeSchema,
    start: timeSchema,
    end: timeSchema,
    autoplay: v.boolean(),
    controls: v.boolean(),
    loop: v.boolean(),
    muted: v.boolean(),
    volume: v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(1)),
    rate: v.pipe(v.number(), v.finite(), v.minValue(0.25), v.maxValue(4))
  }),
  v.check(
    ({ start, end, duration }) =>
      (!end || end > start) && (!duration || (start < duration && end <= duration))
  )
)

export type SlideMedia = v.InferOutput<typeof slideMediaSchema>

export const CHART_KINDS = ['column', 'bar', 'line', 'area', 'pie', 'donut'] as const
const chartLabelSchema = v.pipe(v.string(), v.maxLength(2048))
const chartAmountsSchema = v.pipe(
  v.array(v.pipe(v.number(), v.finite(), v.minValue(-1e100), v.maxValue(1e100))),
  v.minLength(1),
  v.maxLength(1000)
)
const chartColor = v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/i))
const chartBound = v.pipe(v.number(), v.finite(), v.minValue(-1e100), v.maxValue(1e100))
const chartTextSize = v.pipe(v.number(), v.finite(), v.minValue(1), v.maxValue(10000))

/** Optional settings from a native PowerPoint chart. Keep these out of new Stage charts. */
const officeChart = v.object({
  legend: v.picklist(['none', 'b', 'r', 't', 'l']),
  font: v.pipe(v.string(), v.maxLength(256)),
  size: chartTextSize,
  titleSize: chartTextSize,
  titleColor: chartColor,
  ink: chartColor,
  grid: v.optional(chartColor),
  min: v.optional(chartBound),
  max: v.optional(chartBound),
  unit: v.optional(v.pipe(chartBound, v.minValue(1e-100))),
  reverseCategories: v.optional(v.boolean()),
  reverseValues: v.optional(v.boolean()),
  showValues: v.optional(v.boolean()),
  showPercent: v.optional(v.boolean()),
  percentAxis: v.optional(v.boolean()),
  categoriesHidden: v.optional(v.boolean()),
  valuesHidden: v.optional(v.boolean()),
  gap: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(5))),
  grouping: v.optional(v.picklist(['stacked', 'percentStacked'])),
  marker: v.optional(v.boolean()),
  hole: v.optional(unit),
  angle: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(360))),
  colors: v.optional(v.pipe(v.array(chartColor), v.maxLength(1000)))
})
const chartSeriesSchema = v.object({
  name: chartLabelSchema,
  color: chartColor,
  values: chartAmountsSchema
})
export const chartSchema = v.pipe(
  v.object({
    kind: v.picklist(CHART_KINDS),
    style: v.optional(
      v.object({
        legend: v.boolean(),
        grid: v.boolean(),
        values: v.boolean(),
        markers: v.boolean(),
        format: v.picklist(['number', 'percent']),
        colors: v.optional(v.pipe(v.array(chartColor), v.maxLength(1000)))
      })
    ),
    office: v.optional(officeChart),
    title: chartLabelSchema,
    labels: v.pipe(v.array(chartLabelSchema), v.minLength(1), v.maxLength(1000)),
    series: v.pipe(v.array(chartSeriesSchema), v.minLength(1), v.maxLength(32))
  }),
  v.check(
    (data) =>
      data.series.length * data.labels.length <= 5000 &&
      data.series.every((row) => row.values.length === data.labels.length)
  )
)
export type ChartData = v.InferOutput<typeof chartSchema>

/** The native record stores slide and fade effects. Preserve extended build
 * settings alongside that fallback without storing a second copy of the build. */
export const slideBuildOptionsSchema = v.object({
  delay: v.optional(timeSchema),
  together: v.optional(v.literal(true)),
  style: v.optional(v.picklist(['ZOOM', 'SPIN']))
})

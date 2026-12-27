import type { Fill } from '@open-pencil/scene-graph'

// An exported page cannot use the editor's runtime shader. Sample its neutral
// ramp as three SVG tables, retaining channel temperature, tint and both
// luminance ranges without evaluating JavaScript on each video frame.
type Adjustments = NonNullable<Fill['filters']>
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const pivot = 0.5 ** 2.2
function exposure(y: number, values: Adjustments) {
  const white = Math.max(0, (y - pivot) / (1 - pivot))
  const black = Math.max(0, 1 - y / pivot)
  const lights =
    white * (0.58594 + white * (0.02724 + white * (-0.98021 + white * (1.04097 - 0.35904 * white))))
  const darks = 0.14945 * black * (1 + 0.09266 * (1 - black ** 1.79578))
  return (values.exposure ?? 0) + (values.highlights ?? 0) * lights + (values.shadows ?? 0) * darks
}
function channels(input: number, values: Adjustments) {
  const y = input ** 2.2
  const strength = exposure(y, values)
  const scale = 1 + Math.min(0, strength) / 16
  const gain = 100 ** strength
  // A neutral D65 pixel has the same f(X), f(Y), f(Z). Temperature
  // displaces b* and tint displaces a* by 30 at maximum strength.
  const root = Math.cbrt(y)
  const x = 0.95047 * (root + 0.06 * (values.tint ?? 0)) ** 3
  const z = 1.08883 * (root - 0.15 * (values.temperature ?? 0)) ** 3
  const rgb = [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z
  ]
  return rgb.map((component) => {
    const channel = clamp(component) * scale
    const value = clamp((gain * channel) / (1 + (gain - 1) * channel))
    return Math.round(value ** (1 / 2.2) * 10000) / 10000
  })
}
export function toneCurves(values?: Adjustments) {
  if (
    !values ||
    !(values.temperature || values.tint || values.highlights || values.shadows || values.exposure)
  )
    return
  const steps = Array.from({ length: 33 }, (_, i) => channels(i / 32, values))
  return [0, 1, 2].map((channel) => steps.map((step) => step[channel]).join(' '))
}

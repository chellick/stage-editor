import * as v from 'valibot'

import type { PreparedMedia } from '@/app/editor/slides/media/files'

import type { Plugin } from './interface'
import { badKey } from './surface'

const short = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))
const parameter = v.object({
  name: short,
  key: v.pipe(
    short,
    v.check((key) => !badKey(key) && key !== '__stage')
  ),
  optional: v.optional(v.boolean()),
  description: v.optional(v.pipe(v.string(), v.maxLength(512))),
  allowFreeform: v.optional(v.boolean()),
  stageType: v.optional(v.picklist(['media', 'image', 'video', 'audio']))
})
const inputs = v.pipe(
  v.array(parameter),
  v.maxLength(32),
  v.check((rows) => new Set(rows.map((p) => p.key)).size === rows.length)
)
export const parameterFields = {
  parameters: v.optional(inputs),
  parameterOnly: v.optional(v.boolean())
}
export const inputConfig = v.object(parameterFields)
export type ParameterConfig = v.InferOutput<typeof inputConfig>
export type Parameter = v.InferOutput<typeof parameter>
export interface Suggestion {
  name: string
  data: unknown
  description?: string
  icon?: string
}
export interface InputQuery {
  key: string
  query: string
  parameters: Record<string, unknown>
}
export interface InputResult {
  choices: Suggestion[]
  error?: string
  hint?: string
}
export interface Startup {
  review?: { texts: string[]; accept: (value: unknown) => void }
  parameters?: Record<string, unknown>
  media?: Map<string, PreparedMedia>
  query?: InputQuery
  result?: InputResult
}
export function configOf(plugin: Plugin): ParameterConfig {
  const action = plugin.commands?.find((item) => item.command === plugin.command)
  return {
    parameters: action?.parameters ?? plugin.parameters,
    parameterOnly: action?.parameterOnly ?? plugin.parameterOnly
  }
}
const suggestion = v.union([
  v.string(),
  v.object({
    name: v.string(),
    data: v.optional(v.unknown()),
    icon: v.optional(v.string()),
    description: v.optional(v.string())
  })
])
export function fillResult(result: InputResult, method: unknown, content: unknown) {
  if (method === 'setError' && typeof content === 'string') {
    result.error = content.slice(0, 320)
    return
  }
  if (method === 'setLoadingMessage' && typeof content === 'string') {
    result.hint = content.slice(0, 320)
    return
  }
  if (method !== 'setSuggestions' || !Array.isArray(content))
    throw TypeError('Expected an array of suggestions.')
  const list = v.parse(v.array(suggestion), content.slice(0, 200))
  result.choices = list.map((value) =>
    typeof value === 'string'
      ? { name: value.slice(0, 160), data: value }
      : {
          name: value.name.slice(0, 160),
          data: value.data === undefined ? value.name : value.data,
          description: value.description?.slice(0, 240),
          icon:
            value.icon && value.icon.length < 65536 && /^\s*<svg[\s>]/i.test(value.icon)
              ? 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(value.icon)
              : undefined
        }
  )
  result.error = undefined
}
export function parseConfig(text: string) {
  const parsed = v.safeParse(
    v.pipe(v.string(), v.maxLength(65536), v.parseJson(), inputConfig),
    text
  )
  if (!parsed.success) return null
  return parsed.output
}

import * as v from 'valibot'

import type { SceneNode } from '../types'
import { remapLayerLink } from './link'
import { flowsSchema } from './prototype/schema'

type Holder = Pick<SceneNode, 'pluginData'>
type Rename = (id: string) => string
interface SlideReferences {
  layer?: Rename
  variable?: Rename
  collection?: Rename
  style?: Rename
}

const refSchema = v.looseObject({ ref: v.optional(v.string()) })
const themeSchema = v.looseObject({
  collection: v.optional(v.string()),
  paints: v.array(refSchema),
  styles: v.array(refSchema)
})
const prototypeSchema = v.looseObject({
  kind: v.literal('prototype'),
  choices: v.array(v.string())
})

function field<T>(node: Holder, key: string, schema: v.GenericSchema<unknown, T>) {
  const entry = node.pluginData.find((row) => row.pluginId === 'stage-slides' && row.key === key)
  if (!entry || entry.value.length > 1_500_000) return null
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson(), schema), entry.value)
  return parsed.success ? { entry, value: parsed.output } : null
}

/** A palette includes styles and colors that the current slide has not used yet. */
export function slideThemeDependencies(node: Holder) {
  const data = field(node, 'theme-v1', themeSchema)?.value
  if (!data) return null
  return {
    collection: data.collection,
    variables: data.paints.flatMap((item) => (item.ref ? [item.ref] : [])),
    styles: data.styles.flatMap((item) => (item.ref ? [item.ref] : []))
  }
}

export function designActions(node: Holder) {
  return field(node, 'flow-v2', flowsSchema)?.value
}

function remapFlow(node: Holder, rename: Rename) {
  const multiple = field(node, 'flow-v2', flowsSchema)
  if (multiple) {
    let changed = false
    const actions = multiple.value.map((row) => {
      if (!row.target) return row
      const target = rename(row.target)
      if (target !== row.target) changed = true
      return { ...row, target }
    })
    if (!changed) return node.pluginData
    const value = JSON.stringify(actions)
    return node.pluginData.map((row) => (row === multiple.entry ? { ...row, value } : row))
  }
  let data = node.pluginData
  const flow = field(node, 'flow-v1', v.looseObject({ target: v.optional(v.string()) }))
  if (flow?.value.target) {
    const target = rename(flow.value.target)
    if (target !== flow.value.target) {
      const value = JSON.stringify({ ...flow.value, target })
      data = data.map((row) => (row === flow.entry ? { ...row, value } : row))
    }
  }
  return data
}

/** Only explicit references change. Questions and poll answers can be arbitrary strings. */
export function remapSlideReferences(node: Holder, refs: SlideReferences): SceneNode['pluginData'] {
  if (!node.pluginData.length) return node.pluginData
  let data = refs.layer ? remapLayerLink(node, refs.layer) : node.pluginData
  if (refs.layer) {
    data = remapFlow({ pluginData: data }, refs.layer)
    const live = field(node, 'live-v1', prototypeSchema)
    if (live) {
      const choices = live.value.choices.map(refs.layer)
      if (choices.some((id, i) => id !== live.value.choices[i])) {
        const value = JSON.stringify({ ...live.value, choices })
        data = data.map((row) => (row === live.entry ? { ...row, value } : row))
      }
    }
  }
  if (refs.variable || refs.collection || refs.style) {
    const palette = field(node, 'theme-v1', themeSchema)
    if (palette) {
      const updated = palette.value
      let changed = false
      const replace = (id: string, map: Rename) => {
        const value = map(id)
        if (id !== value) changed = true
        return value
      }
      if (refs.collection && updated.collection)
        updated.collection = replace(updated.collection, refs.collection)
      if (refs.variable)
        for (const paint of updated.paints)
          if (paint.ref) paint.ref = replace(paint.ref, refs.variable)
      if (refs.style)
        for (const style of updated.styles)
          if (style.ref) style.ref = replace(style.ref, refs.style)
      if (changed) {
        const value = JSON.stringify(updated)
        data = data.map((row) => (row === palette.entry ? { ...row, value } : row))
      }
    }
  }
  return data
}

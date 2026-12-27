import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { SlideTargets } from '#core/io/formats/pptx/links'
import {
  attr,
  child,
  children,
  path,
  type Element,
  type Part,
  type PresentationPackage
} from '#core/io/formats/pptx/opc'

/** Geometry in DrawingML is expressed in EMUs. A group can define its own coordinate system. */
export interface Scope {
  parentId: string
  left: number
  top: number
  sx: number
  sy: number
  inherited?: boolean
}

export interface SlideContext {
  targets: SlideTargets
  graph: SceneGraph
  archive: PresentationPackage
  source: Part
  slide: SceneNode
  layout?: Part
  master?: Part
  theme?: Part
  presentation: Part
  colorMap: Map<string, string>
  palette: Map<string, string>
  assets: Map<string, string>
  timing: Map<string, Element>
  shapes: Map<string, string>
  viewport?: { x: number; y: number; width: number; height: number; backgroundShape: string }
  scale: number
}

export function tree(part: Part | undefined) {
  return path(part?.root, 'cSld', 'spTree')
}

export function nonVisual(shape: Element) {
  return children(shape).find((candidate) => candidate.localName?.startsWith('nv'))
}

export function placeholder(shape: Element) {
  return path(nonVisual(shape), 'nvPr', 'ph')
}

function lookupPlaceholder(part: Part | undefined, ph: Element, master: boolean) {
  const index = attr(ph, 'idx', '0')
  const type = attr(ph, 'type', 'obj')
  const shapes = children(tree(part), 'sp')
  if (!master) {
    const indexed = shapes.find((shape) => {
      const match = placeholder(shape)
      return match && attr(match, 'idx', '0') === index
    })
    if (indexed) return indexed
  }
  const body = ['obj', 'subTitle'].includes(type) ? 'body' : type
  const normalized = type === 'ctrTitle' ? 'title' : body
  return shapes.find((shape) => attr(placeholder(shape), 'type') === normalized)
}

export function sources(ctx: SlideContext, shape: Element) {
  const ph = placeholder(shape)
  if (!ph) return [shape]
  const layout = lookupPlaceholder(ctx.layout, ph, false)
  const master = lookupPlaceholder(ctx.master, (layout && placeholder(layout)) ?? ph, true)
  return [shape, ...(layout ? [layout] : []), ...(master ? [master] : [])]
}

export function properties(shape: Element) {
  return child(shape, 'spPr') ?? child(shape, 'grpSpPr')
}

export function inheritedAttr(elements: Array<Element | undefined>, name: string, fallback = '') {
  for (const element of elements) if (element?.hasAttribute(name)) return attr(element, name)
  return fallback
}

export function inheritedNumber(elements: Array<Element | undefined>, name: string, fallback = 0) {
  const value = Number(inheritedAttr(elements, name, String(fallback)))
  return Number.isFinite(value) ? value : fallback
}

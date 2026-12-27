import type { SceneNode } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { withLayerLink } from '@open-pencil/scene-graph/slides'

import { renderChart } from '#core/io/chart'
import { chartData } from '#core/io/formats/pptx/charts'
import { hyperlink } from '#core/io/formats/pptx/links'
import {
  attr,
  child,
  children,
  find,
  path,
  yes,
  type Element,
  type Part
} from '#core/io/formats/pptx/opc'
import { pictureBounds, readPictureStyle } from '#core/io/formats/pptx/picture-format'

import {
  nonVisual,
  placeholder,
  properties,
  sources,
  tree,
  type Scope,
  type SlideContext
} from './context'
import { box, groupScope, outline, transform } from './geometry'
import { mediaPicture, picture } from './media'
import { table } from './tables'
import { textBox, textLayer } from './text'
import { shapeStyle } from './theme'

type Bounds = ReturnType<typeof box>
type Base = Bounds & Pick<SceneNode, 'name' | 'locked' | 'visible'>

function shapeLayer(
  ctx: SlideContext,
  scope: Scope,
  part: Part,
  shape: Element,
  chain: Element[],
  base: Base
) {
  const { graph } = ctx
  const style = shapeStyle(ctx, chain, base)
  const props = properties(shape)
  const preset = attr(child(props, 'prstGeom'), 'prst')
  const poster = picture(ctx, part, child(props, 'blipFill'))
  if (poster) style.fills = [poster]
  const line = shape.localName === 'cxnSp' || preset === 'line' || preset === 'straightConnector1'
  if (line) return lineNode(ctx, scope, base, style)
  const vectorNetwork = outline(props, preset, base.width, base.height)
  const rounded = preset.startsWith('round')
  const cornerRadius = rounded ? nativeCorner(props, base.width, base.height) : 0
  const simple = preset === 'ellipse' ? 'ELLIPSE' : 'RECTANGLE'
  const kind = vectorNetwork ? 'VECTOR' : simple
  const body = child(shape, 'txBody')
  const text = body ? textLayer(ctx, chain, body, base) : undefined
  if (!text) {
    if (!style.fills.length && !style.strokes.length && placeholder(shape)) return
    return graph.createNode(kind, scope.parentId, {
      ...base,
      ...style,
      cornerRadius,
      vectorNetwork: vectorNetwork ?? null
    })
  }
  const bounds = textBox(base.width, base.height, text.insets)
  if (!style.fills.length && !style.strokes.length && !style.effects.length) {
    return graph.createNode('TEXT', scope.parentId, {
      ...base,
      ...text.props,
      ...bounds,
      x: base.x + bounds.x,
      y: base.y + bounds.y
    })
  }
  const framePaint = kind === 'RECTANGLE' ? { ...style, cornerRadius } : { fills: [] }
  const frame = graph.createNode('FRAME', scope.parentId, {
    ...base,
    clipsContent: false,
    ...framePaint
  })
  if (kind !== 'RECTANGLE')
    graph.createNode(kind, frame.id, {
      ...style,
      width: base.width,
      height: base.height,
      name: base.name,
      vectorNetwork: vectorNetwork ?? null
    })
  graph.createNode('TEXT', frame.id, { ...text.props, ...bounds, name: text.props.text })
  return frame
}

function layer(ctx: SlideContext, scope: Scope, part: Part, shape: Element, depth: number) {
  const kind = shape.localName ?? ''
  if (!['sp', 'grpSp', 'pic', 'graphicFrame', 'cxnSp'].includes(kind)) return
  if (scope.inherited && placeholder(shape)) return
  const chain = sources(ctx, shape)
  const xfrm = transform(chain)
  if (!xfrm) return
  const bounds = box(scope, xfrm)
  if (!bounds.width && !bounds.height) return
  const nv = child(nonVisual(shape), 'cNvPr')
  const base = {
    ...bounds,
    name: attr(nv, 'name') || kind,
    visible: !yes(nv, 'hidden'),
    locked: !!scope.inherited
  }
  if (kind === 'grpSp') {
    const group = ctx.graph.createNode('FRAME', scope.parentId, {
      ...base,
      fills: [],
      clipsContent: false
    })
    walk(ctx, part, shape, groupScope(scope, bounds, xfrm, group.id), depth + 1)
    return group
  }
  if (kind === 'graphicFrame') return graphicFrame(ctx, scope, part, shape, base)
  if (kind === 'pic') {
    const picture = mediaPicture(ctx, part, shape)
    if (!picture) return
    readPictureStyle(ctx, shape, picture)
    const { background, ...paint } = picture
    if (background && scope.parentId === ctx.slide.id && !scope.inherited) {
      ctx.graph.updateNode(ctx.slide.id, paint)
      return
    }
    return ctx.graph.createNode(presetEllipse(shape) ? 'ELLIPSE' : 'RECTANGLE', scope.parentId, {
      ...pictureBounds(shape, base),
      ...paint
    })
  }
  return shapeLayer(ctx, scope, part, shape, chain, base)
}

function presetEllipse(shape: Element) {
  return attr(path(shape, 'spPr', 'prstGeom'), 'prst') === 'ellipse'
}

function walk(ctx: SlideContext, part: Part, parent: Element, scope: Scope, depth: number) {
  if (depth > 100) throw new Error('Presentation contains excessively nested groups')
  for (const shape of children(parent)) {
    if (shape.localName === 'AlternateContent') {
      const fallback = child(shape, 'Fallback') ?? child(shape, 'Choice')
      if (fallback) walk(ctx, part, fallback, scope, depth + 1)
      continue
    }
    const meta = child(nonVisual(shape), 'cNvPr')
    const id = attr(meta, 'id')
    if (
      !scope.inherited &&
      id &&
      id === ctx.viewport?.backgroundShape &&
      shape.localName === 'sp'
    ) {
      ctx.graph.updateNode(ctx.slide.id, shapeStyle(ctx, [shape], ctx.slide))
      continue
    }
    const node = layer(ctx, scope, part, shape, depth)
    const link = hyperlink(ctx, child(meta, 'hlinkClick'))
    if (node && link) ctx.graph.updateNode(node.id, { pluginData: withLayerLink(node, link) })
    if (node && id && !scope.inherited) ctx.shapes.set(id, node.id)
  }
}

export function readShapes(ctx: SlideContext, part: Part | undefined) {
  const content = tree(part)
  if (part && content)
    walk(
      ctx,
      part,
      content,
      {
        parentId: ctx.slide.id,
        left: ctx.viewport?.x ?? 0,
        top: ctx.viewport?.y ?? 0,
        sx: ctx.scale,
        sy: ctx.scale,
        inherited: part !== ctx.source
      },
      0
    )
}

function lineNode(
  { graph }: SlideContext,
  scope: Scope,
  base: Base,
  style: ReturnType<typeof shapeStyle>
) {
  const { x, y, width, height } = base
  const angle = (Math.atan2(height, width) * 180) / Math.PI
  return graph.createNode('LINE', scope.parentId, {
    ...base,
    ...style,
    x,
    y: base.flipX !== base.flipY ? y + height : y,
    width: Math.hypot(width, height),
    height: 0,
    rotation: base.rotation + (base.flipX !== base.flipY ? -angle : angle),
    flipX: false,
    flipY: false,
    strokes: style.strokes.length
      ? style.strokes
      : [{ ...colorToFill('#333333'), weight: 1, align: 'CENTER' }]
  })
}

function graphicFrame(ctx: SlideContext, scope: Scope, part: Part, shape: Element, base: Base) {
  const tbl = find(shape, 'tbl')
  const chart = chartData(ctx, part, shape)
  if (!tbl && !chart) return
  const frame = ctx.graph.createNode('FRAME', scope.parentId, {
    ...base,
    fills: [],
    clipsContent: false
  })
  if (chart) renderChart(ctx.graph, frame, chart)
  else if (tbl) table(ctx, frame, tbl)
  return frame
}

function nativeCorner(props: Element | undefined, width: number, height: number) {
  const adjustment = children(child(child(props, 'prstGeom'), 'avLst'), 'gd').find(
    (n) => attr(n, 'name') === 'adj'
  )
  const raw = /^val\s+([-+.\d]+)$/.exec(attr(adjustment, 'fmla'))
  const ratio = raw ? Math.min(0.5, Math.max(0, Number(raw[1]) / 100000)) : 1 / 6
  return Math.min(width, height) * (Number.isFinite(ratio) ? ratio : 1 / 6)
}

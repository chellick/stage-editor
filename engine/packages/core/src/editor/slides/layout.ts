import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'

/** Geometry in fractions of the slide, with type sized against its shorter edge. */
interface LayoutBox {
  x: number
  y: number
  width: number
  height: number
  color: string
}

type LayoutLayer = LayoutBox &
  ({ type: 'TEXT'; text: string; size: number; weight: number } | { type: 'RECTANGLE' })

/** A starter layout. Each part becomes an ordinary, independently editable layer. */
export interface SlideLayout {
  background: string
  layers: readonly LayoutLayer[]
  /** A host may expand a more complex local template inside this same edit.
   * The undo step only retains the resulting scene nodes, never this function. */
  instantiate?: (graph: SceneGraph, slide: SceneNode) => void
}

export function applySlideLayout(graph: SceneGraph, slide: SceneNode, layout: SlideLayout): void {
  if (layout.instantiate) return layout.instantiate(graph,slide)
  const { width, height } = slide
  graph.updateNode(slide.id, { fills: [colorToFill(layout.background, graph.documentColorSpace)] })
  for (const layer of layout.layers) {
    const box = {
      x: layer.x * width,
      y: layer.y * height,
      width: layer.width * width,
      height: layer.height * height,
      fills: [colorToFill(layer.color, graph.documentColorSpace)]
    }
    if (layer.type === 'TEXT') {
      graph.createNode('TEXT', slide.id, {
        ...box,
        name: layer.text,
        text: layer.text,
        fontSize: layer.size * Math.min(width, height),
        fontWeight: layer.weight,
        textAutoResize: 'HEIGHT'
      })
    } else {
      graph.createNode(layer.type, slide.id, box)
    }
  }
}

import * as v from 'valibot'

import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import {
  meshGradientSchema,
  meshOfPaint,
  withMeshPaints,
  type MeshGradient
} from '@open-pencil/scene-graph/mesh'
import { stillFramePixels } from '@open-pencil/scene-graph/paints'

import { drawMeshFrame, isMeshFrameStored } from '#core/canvas/mesh/frame'
import { getCanvasKit } from '#core/canvaskit'

import { attr, type Element } from './opc'

/** The ordinary DrawingML picture must show the current mesh even if the editor
 * has not finished updating its thumbnail. Do not edit the source or its undo history. */
export async function pictureMesh(graph: SceneGraph, node: SceneNode, fill: Fill) {
  const stored = meshOfPaint(node, fill)
  if (!stored) return
  const mesh = stored.mesh
  if (isMeshFrameStored(graph, node, stored)) return { mesh, bytes: graph.images.get(stored.image) }
  const bytes = drawMeshFrame(await getCanvasKit(), mesh, stillFramePixels(node))
  return { mesh, bytes: bytes ?? undefined }
}

export function savePictureMesh(props: Element, mesh: MeshGradient, bytes: Uint8Array) {
  props.setAttribute('meshImage', computeImageHash(bytes))
  props.setAttribute('mesh', JSON.stringify(mesh))
}

/** A replaced, cropped, or recompressed picture in an Office editor wins over stale controls. */
export function restorePictureMesh(
  paint: Pick<SceneNode, 'pluginData' | 'fills'>,
  fill: Fill,
  props: Element
) {
  const image = fill.imageHash
  if (
    !image ||
    fill.type !== 'IMAGE' ||
    fill.imageScaleMode !== 'FILL' ||
    image !== attr(props, 'meshImage')
  )
    return
  const value = attr(props, 'mesh')
  if (!value || value.length > 400000) return
  const result = v.safeParse(v.pipe(v.string(), v.parseJson(), meshGradientSchema), value)
  if (result.success)
    paint.pluginData = withMeshPaints(paint, paint.fills, [{ image, mesh: result.output }])
}

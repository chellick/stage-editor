import { afterEach, describe, test, expect } from 'bun:test'

import { createEditor, createDocumentGraph, type Editor } from '@open-pencil/core'
import { createOffscreenRenderer, type SkiaRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import { parseSVGPath } from '@open-pencil/scene-graph/parse-path'
import { transformVectorNetwork } from '@open-pencil/scene-graph/vector-network'
import { expectDefined } from '@open-pencil/test-support/assert'

import { mediaSlide } from '@/app/editor/slides/media/actions'
import { startVectorSession, previewVector, applyVector } from '@/app/editor/slides/vector/actions'
import { previewScene } from '@/app/editor/slides/vector/preview'

const sessions: { editor: Editor; renderer: SkiaRenderer }[] = []
async function setup() {
  const editor = createEditor()
  const ck = await getCanvasKit(),
    renderer = expectDefined(await createOffscreenRenderer(ck))
  sessions.push({ editor, renderer })
  editor.replaceGraph(createDocumentGraph('slides', 'light'))
  editor.setCanvasKit(ck, renderer)
  const slide = expectDefined(mediaSlide(editor))
  editor.focusSlide(slide.id)
  return { editor, slide, graph: editor.graph }
}
afterEach(() => {
  for (const { editor, renderer } of sessions.splice(0)) {
    editor.removeCanvasRenderer(renderer)
    editor.dispose()
    renderer.destroy()
  }
})
const options = { distance: 18, miterLimit: 4, join: 'ROUND', keepHoles: true } as const
const ring = 'M0 0H120V80H0Z M30 30h60v20 H30Z'
describe('Vector edit transactions', () => {
  test('shape conversion previews without mutation, preserves rotation and original id, undoes and redoes in one step', async () => {
    const { editor, graph, slide } = await setup()
    const rect = graph.createNode('RECTANGLE', slide.id, {
      x: 240,
      y: 160,
      width: 180,
      height: 240,
      rotation: 30,
      cornerRadius: 18
    })
    editor.select([rect.id])
    const session = expectDefined(startVectorSession(editor, 'offset'))
    const preview = previewVector(editor, session, options)
    expect(preview.status).toBe('ok')
    expect(previewScene(session, preview).piece).toBe(1)
    expect(graph.getNode(rect.id)?.type).toBe('RECTANGLE')
    expect(applyVector(editor, session, preview, false, 'Offset')).toBe(true)
    const result = expectDefined(graph.getNode(rect.id))
    expect(result.type).toBe('VECTOR')
    expect(result.x).toBeCloseTo(222)
    expect(result.y).toBeCloseTo(142)
    expect(result.width).toBeCloseTo(216)
    expect(result.height).toBeCloseTo(276)
    expect(result.rotation).toBe(30)
    expect(result.cornerRadius).toBe(0)
    editor.undo.undo()
    expect(graph.getNode(rect.id)).toMatchObject({
      type: 'RECTANGLE',
      width: 180,
      height: 240,
      rotation: 30,
      cornerRadius: 18
    })
    editor.undo.redo()
    expect(graph.getNode(rect.id)?.type).toBe('VECTOR')
  })
  test('split in a mirrored rotated parent preserves world coordinates and selected children', async () => {
    const { editor, graph, slide } = await setup()
    const frame = graph.createNode('FRAME', slide.id, {
      x: 140,
      y: 100,
      width: 700,
      height: 540,
      rotation: 30,
      flipX: true
    })
    const net = parseSVGPath(ring + 'M140 0h80v80H140Z', 'EVENODD')
    const node = graph.createNode('VECTOR', frame.id, {
      x: 60,
      y: 40,
      width: 220,
      height: 80,
      rotation: 23,
      flipY: true,
      vectorNetwork: net
    })
    editor.select([node.id])
    const expected = transformVectorNetwork(getWorldMatrix(node, graph), net).vertices
    const session = expectDefined(startVectorSession(editor, 'split'))
    const preview = previewVector(editor, session, options)
    expect(previewScene(session, preview).piece).toBe(2)
    expect(applyVector(editor, session, preview, false, 'Split')).toBe(true)
    const pieces = editor.getSelectedNodes()
    expect(pieces).toHaveLength(2)
    expect(pieces[0].id).toBe(node.id)
    const points = pieces.flatMap(
      (part) =>
        transformVectorNetwork(getWorldMatrix(part, graph), expectDefined(part.vectorNetwork))
          .vertices
    )
    expect(points).toHaveLength(expected.length)
    points.forEach(({ x, y }, i) => {
      expect(x).toBeCloseTo(expected[i].x, 3)
      expect(y).toBeCloseTo(expected[i].y, 3)
    })
    editor.undo.undo()
    expect(graph.getNode(frame.id)?.childIds).toEqual([node.id])
    expect(editor.getSelectedNodes().map((n) => n.id)).toEqual([node.id])
    editor.undo.redo()
    expect(graph.getNode(frame.id)?.childIds).toEqual(pieces.map((p) => p.id))
  })
  test('a locked or edited path invalidates a preview without altering the document', async () => {
    const { editor, graph, slide } = await setup()
    const node = graph.createNode('VECTOR', slide.id, {
      vectorNetwork: parseSVGPath(ring, 'EVENODD'),
      width: 120,
      height: 80
    })
    editor.select([node.id])
    const session = expectDefined(startVectorSession(editor, 'offset'))
    const preview = previewVector(editor, session, options)
    expect(preview.status).toBe('ok')
    graph.updateNode(node.id, { locked: true })
    expect(previewVector(editor, session, options)).toEqual({ status: 'stale' })
    expect(applyVector(editor, session, preview, true, 'Offset')).toBe(false)
    expect(graph.getNode(slide.id)?.childIds).toEqual([node.id])
    graph.updateNode(node.id, { locked: false, vectorNetwork: parseSVGPath('M0 0H120V80Z') })
    expect(applyVector(editor, session, preview, false, 'Offset')).toBe(false)
  })
  test('cut one anchor in an open cubic network without flattening adjacent curves', async () => {
    const { editor, graph, slide } = await setup()
    const original = parseSVGPath('M0 0 C0 80 100 80 100 0 C100 -80 200 -80 200 0')
    const node = graph.createNode('VECTOR', slide.id, {
      vectorNetwork: original,
      width: 200,
      height: 120,
      x: 300,
      y: 200
    })
    editor.select([node.id])
    editor.enterNodeEditMode(node.id)
    const edit = expectDefined(editor.getNodeEditState())
    edit.selectedVertexIndices = new Set([1])
    const session = expectDefined(startVectorSession(editor, 'split'))
    const preview = previewVector(editor, session, options)
    expect(preview.status).toBe('ok')
    expect(applyVector(editor, session, preview, false, 'Split')).toBe(true)
    expect(editor.getSelectedNodes()).toHaveLength(2)
    expect(
      editor.getSelectedNodes().map((n) => n.vectorNetwork?.segments[0].tangentStart.y)
    ).toEqual([80, -80])
    editor.undo.undo()
    expect(graph.getNode(slide.id)?.childIds).toEqual([node.id])
    expect(graph.getNode(node.id)?.vectorNetwork?.segments).toEqual(original.segments)
  })
})

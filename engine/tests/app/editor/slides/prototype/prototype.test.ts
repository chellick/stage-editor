import { afterEach, beforeAll, describe, expect, test } from 'bun:test'

import { unzipSync } from 'fflate'
import * as v from 'valibot'

import { createDocumentGraph, createEditor, type Editor } from '@open-pencil/core'
import { createOffscreenRenderer } from '@open-pencil/core/canvas'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { SceneGraph } from '@open-pencil/scene-graph'
import {
  PROTOTYPE_LIMITS,
  prototypeSchema,
  readPrototype,
  slideRows,
  withLayerLink
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { mediaSlide } from '@/app/editor/slides/media/actions'
import { editPrototype, placePrototype, prototypeFills } from '@/app/editor/slides/prototype/edit'
import { ancestorClip, box, clipPolygon } from '@/app/editor/slides/prototype/geometry'
import {
  inspectPrototype,
  planPrototype,
  PrototypeLimitError
} from '@/app/editor/slides/prototype/plan'
import { reactions } from '@/app/editor/slides/prototype/reactions'
import {
  readPrototypeFile,
  renderPrototype,
  type Snapshot
} from '@/app/editor/slides/prototype/snapshot'

import { prototypeBytes } from '#tests/helpers/export/prototype-fig'

const sessions: Editor[] = []
function setup() {
  const editor = createEditor()
  sessions.push(editor)
  editor.replaceGraph(createDocumentGraph('slides', 'light'))
  const slide = expectDefined(mediaSlide(editor))
  editor.focusSlide(slide.id)
  return { editor, slide, graph: editor.graph }
}
afterEach(() => {
  for (const session of sessions.splice(0)) session.dispose()
})

let snapshot: Snapshot
beforeAll(async () => {
  const graph = await parseFigFile(await prototypeBytes(), { populate: 'all' })
  const source = inspectPrototype(graph)
  const renderer = expectDefined(await createOffscreenRenderer(await getCanvasKit()))
  try {
    await renderer.prepareForExport(graph, graph.getPages()[0].id, [graph.getPages()[0].id])
    const frames = planPrototype(source, source.choices[0].node)
    snapshot = await renderPrototype(source, frames, renderer, new AbortController().signal)
  } finally {
    renderer.destroy()
  }
})

describe('local prototype snapshot', () => {
  test('traces reachable native screens only and excludes external links', async () => {
    const source = inspectPrototype(await parseFigFile(await prototypeBytes()))
    expect(source.choices.length).toBe(4)
    expect(source.choices[0].flow).toBe('Explore walks')
    const { frames } = snapshot.data
    expect(frames.map((f) => f.name)).toEqual(['Browse', 'Pine Ridge', 'Added to trips'])
    expect(JSON.stringify(frames)).not.toContain('example.invalid')
    expect(frames[0].actions).toHaveLength(2)
    expect(frames[0].actions[0]).toMatchObject({
      kind: 'go',
      effect: 'push',
      direction: 'right',
      target: 1,
      points: [22, 207, 368, 207, 368, 587, 22, 587]
    })
    expect(frames[1].actions.map((a) => a.kind)).toEqual(['back', 'open', 'scroll', 'back'])
    expect(frames[1].actions[2].y).toBe(830)
    expect(frames[1].contentHeight).toBeGreaterThan(1100)
    expect(frames[1].poster).not.toEqual(frames[1].image)
    expect(frames[2].actions[0].kind).toBe('close')
    expect(frames[2].dismiss).toBe(true)
    expect(snapshot.assets.size).toBe(4)
  })

  test('retains the independent settings of duplicates through undo and a patched .deck save', async () => {
    const { editor, slide, graph } = setup()
    expect(placePrototype(editor, slide, snapshot, 'Place')).toBe(true)
    const [original] = graph.getChildren(slide.id)
    expect(original.width / original.height).toBeCloseTo(0.5)
    editor.duplicateSelected()
    const [copy] = editor.getSelectedNodes()
    expect(copy.id).not.toEqual(original.id)
    editPrototype(editor, copy, { start: 1, hints: false, fit: 'FILL' }, 'First screen')
    expect(readPrototype(expectDefined(graph.getNode(copy.id)))?.start).toBe(1)
    expect(expectDefined(graph.getNode(copy.id)).fills[0].imageHash).toBe(
      snapshot.data.frames[1].poster
    )
    editor.undo.undo()
    expect(readPrototype(expectDefined(graph.getNode(copy.id)))?.start).toBe(0)
    editor.undo.redo()
    const saved = await exportFigFile(graph)
    const images = Object.keys(unzipSync(saved)).filter(
      (k) => k.startsWith('images/') && k.length > 7
    )
    expect(images.length).toBe(4)
    const loaded = await parseFigFile(saved, { populate: 'first-page' })
    const [first] = slideRows(loaded, loaded.getPages()[0].id).flat()
    const [a, b] = loaded.getChildren(first.id)
    expect(readPrototype(a)).toEqual(snapshot.data)
    expect(readPrototype(b)).toEqual({ ...snapshot.data, fit: 'FILL', start: 1, hints: false })
    loaded.updateNode(b.id, { name: 'Edited' })
    const reopened = await parseFigFile(await exportFigFile(loaded))
    expect(readPrototype(expectDefined(reopened.getNode(b.id)))?.start).toBe(1)
    for (const [hash, bytes] of snapshot.assets) expect(reopened.images.get(hash)).toEqual(bytes)
  })

  test('copies all images between documents and rolls back replacement', async () => {
    const { editor, slide } = setup()
    placePrototype(editor, slide, snapshot, 'Place')
    const copy = expectDefined((await editor.prepareCopy()).snapshot)
    const target = setup()
    await target.editor.pasteSnapshot(copy)
    const [node] = target.graph.getChildren(target.slide.id)
    expect(readPrototype(node)).toEqual(snapshot.data)
    for (const hash of snapshot.assets.keys()) expect(target.graph.images.has(hash)).toBe(true)
    expect(
      placePrototype(
        target.editor,
        node,
        { ...snapshot, data: { ...snapshot.data, start: 2 } },
        'Replace'
      )
    ).toBe(true)
    expect(readPrototype(node)?.start).toBe(2)
    target.editor.undo.undo()
    expect(readPrototype(expectDefined(target.graph.getNode(node.id)))?.start).toBe(0)
  })

  test('clips overlapping hot spots to the nearest visible parents in paint order', () => {
    const graph = new SceneGraph()
    const frame = graph.createNode('FRAME', graph.getPages()[0].id, { width: 500, height: 300 })
    const cut = graph.createNode('FRAME', frame.id, {
      x: 240,
      y: 30,
      width: 120,
      height: 120,
      clipsContent: true
    })
    const under = graph.createNode('RECTANGLE', cut.id, {
      name: 'Under',
      x: -40,
      y: 20,
      width: 200,
      height: 80
    })
    const over = graph.createNode('RECTANGLE', cut.id, {
      name: 'Over',
      x: 10,
      y: 15,
      width: 190,
      height: 120,
      rotation: 12
    })
    const outside = graph.createNode('RECTANGLE', cut.id, { x: -240, y: 0, width: 40, height: 30 })
    for (const node of [under, over, outside])
      node.pluginData = withLayerLink(node, { type: 'NODE', value: frame.id })
    expect(ancestorClip(graph, under)).toEqual([40, 0, 160, 0, 160, 80, 40, 80])
    const actions = planPrototype(inspectPrototype(graph), frame)[0].details.actions
    expect(actions.map((a) => a.label)).toEqual(['Under', 'Over'])
    for (const a of actions) {
      expect(a.target).toBe(0)
      for (const [i, p] of a.points.entries()) {
        expect(p).toBeGreaterThanOrEqual(i % 2 ? 30 : 240)
        expect(p).toBeLessThanOrEqual(i % 2 ? 150 : 360)
      }
    }
    const bounds = box({ width: 100, height: 100 })
    expect(clipPolygon(bounds, [70, 0, 20, 0, 20, 100, 70, 100])).toEqual([
      20, 0, 70, 0, 70, 100, 20, 100
    ])
  })

  test('admits only validated local actions, references and durations', () => {
    const graph = new SceneGraph()
    const frame = graph.createNode('FRAME', graph.getPages()[0].id)
    const actions = [
      { connectionType: 'URL', connectionURL: 'file:///private.txt' },
      { connectionType: 'BACK', transitionDuration: 999 }
    ]
    frame.source.fig = {
      ...frame.source.fig,
      rawNodeFields: {
        prototypeInteractions: [
          { isDeleted: true, event: { interactionType: 'ON_CLICK' }, actions },
          { event: { interactionType: 'AFTER_TIMEOUT', transitionTimeout: -10 }, actions }
        ]
      }
    }
    expect(reactions(frame)).toMatchObject([{ motion: { kind: 'back', delay: 0.1, seconds: 10 } }])
    const invalid = { ...snapshot.data, start: 5 }
    expect(v.safeParse(prototypeSchema, invalid).success).toBe(false)
    const { editor, slide } = setup()
    placePrototype(editor, slide, snapshot, 'Place')
    const [layer] = editor.getSelectedNodes()
    expect(readPrototype({ ...layer, fills: prototypeFills(snapshot.data).slice(0, 1) })).toBeNull()
  })

  test('bounds source size before loading it, nested depth and number of screens', async () => {
    const file = new File(['local'], 'example.fig')
    Object.defineProperty(file, 'size', { value: PROTOTYPE_LIMITS.inputBytes + 1 })
    await expect(readPrototypeFile(file, new AbortController().signal)).rejects.toThrow(
      PrototypeLimitError
    )
    const graph = new SceneGraph()
    const frames = Array.from({ length: PROTOTYPE_LIMITS.frames + 1 }, () =>
      graph.createNode('FRAME', graph.getPages()[0].id, { width: 120, height: 120 })
    )
    for (const [i, frame] of frames.entries())
      if (i) frame.pluginData = withLayerLink(frame, { type: 'NODE', value: frames[i - 1].id })
    expect(() => planPrototype(inspectPrototype(graph), frames[frames.length - 1])).toThrow(
      PrototypeLimitError
    )
    let parent = frames[0]
    for (let i = 0; i < 140; i++)
      parent = graph.createNode('FRAME', parent.id, { width: 80, height: 80 })
    expect(() => planPrototype(inspectPrototype(graph), frames[0])).toThrow(PrototypeLimitError)
  })
})

import { fromUint8Array } from 'js-base64'

import { getNodeEditCapability, type Editor } from '@open-pencil/core'
import { renderNodesToImage } from '@open-pencil/core/io/formats/raster'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { colorToFill, colorToSRGBHex } from '@open-pencil/scene-graph/color'
import { slideRows, slideSettings } from '@open-pencil/scene-graph/slides'
import { slotScope } from '@open-pencil/scene-graph/slots'

import { canEditMedia, mediaSlide } from '@/app/editor/slides/media/actions'
import { insertPlan } from '@/app/editor/slides/outline/content'
import { applySuggestions, type Suggestion } from '@/app/editor/slides/outline/gpt'
import { card, type Layout } from '@/app/editor/slides/outline/parse'
import { preset } from '@/app/editor/slides/themes/presets'
import { activeTab } from '@/app/tabs'

import type { StageHost } from './host'

type Target = { document: string; slideId: string }
type Style = { id: string; color?: string; fontSize?: number }
type Edit = { id: string; before: string; text: string }
type Slide = { title: string; body?: string; notes?: string; layout?: Layout }

// The main process validates every incoming key and bound in mac/mcp/tools.cjs.
export type StageRequest = { id: string } & (
  | { name: 'get_deck' }
  | { name: 'read_slide'; args: Target & { includeNotes?: boolean } }
  | { name: 'preview_slide' | 'focus_slide'; args: Target }
  | { name: 'insert_slides'; args: Target & { slides: Slide[]; theme?: 'white' | 'black' } }
  | { name: 'style_slide'; args: Target & { revision: string; changes: Style[] } }
  | { name: 'update_slide'; args: Target & { edits: Edit[] } }
)

const tokens = new WeakMap<SceneGraph, { page: string; id: string }>()
function token(graph: SceneGraph, page: string) {
  const current = tokens.get(graph)
  if (current?.page === page) return current.id
  const id = crypto.randomUUID()
  tokens.set(graph, { id, page })
  return id
}

function editable(editor: Editor, node: SceneNode) {
  const graph = editor.graph
  return (
    canEditMedia(editor, node) &&
    getNodeEditCapability(graph, node.id).editable &&
    slotScope(graph, node.id).kind !== 'locked' &&
    !graph.closest(node.id, (n) => n.type === 'INSTANCE' || n.internalOnly || !n.visible)
  )
}
function busy(editor: Editor) {
  const { state } = editor
  return (
    state.editingTextId ||
    state.nodeEditState ||
    state.presentation ||
    document.activeElement?.matches('input, textarea, [contenteditable="true"]') ||
    document.querySelector('[role="dialog"][data-state="open"]')
  )
}
function solid(editor: Editor, node: SceneNode) {
  const first = node.fills[0]
  return first?.type === 'SOLID' && first.visible && node.fills.length === 1
    ? colorToSRGBHex(first.color, editor.graph.documentColorSpace)
    : undefined
}

function describe(editor: Editor, slide: SceneNode, includeNotes = false) {
  const { graph, state } = editor
  const layers = []
  const stack = graph.getChildren(slide.id).reverse()
  let size = 0
  while (stack.length) {
    const node = stack.pop()
    if (!node || !node.visible || node.internalOnly) continue
    if (layers.length >= 500 || size > 80000) break
    const text = node.type === 'TEXT' ? node.text : undefined
    size += text?.length ?? 0
    layers.push({
      id: node.id,
      name: node.name.slice(0, 200),
      kind: node.type,
      parent: node.parentId,
      editable: editable(editor, node),
      selected: state.selectedIds.has(node.id),
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      color: solid(editor, node),
      ...(text === undefined
        ? {}
        : {
            text: text.slice(0, 16000),
            truncated: text.length > 16000,
            font: node.fontFamily,
            fontSize: node.fontSize,
            weight: node.fontWeight
          })
    })
    for (const child of graph.getChildren(node.id).reverse()) stack.push(child)
  }
  return {
    slideId: slide.id,
    revision: String(state.sceneVersion),
    width: slide.width,
    height: slide.height,
    background: solid(editor, slide),
    notes: includeNotes ? (slideSettings(slide)?.notes ?? '') : undefined,
    layers,
    truncated: stack.length > 0
  }
}

function target(editor: Editor, slide: SceneNode, id: string) {
  const node = editor.graph.getNode(id)
  if (
    !node ||
    !editable(editor, node) ||
    (node !== slide && editor.graph.closest(id, (n) => n.type === 'SLIDE')?.id !== slide.id)
  )
    throw Error('Layer is locked, missing, or outside this slide. Read the slide again.')
  return node
}
function changeText(editor: Editor, slide: SceneNode, edits: Edit[]) {
  const seen = new Set<string>()
  const items = edits.map(({ id, before, text }): Suggestion => {
    const node = target(editor, slide, id)
    if (seen.has(id) || (node !== slide && node.type !== 'TEXT'))
      throw Error('Use each text or notes ID once.')
    seen.add(id)
    return {
      checked: true,
      node: id,
      page: editor.state.currentPageId,
      slide: slide.id,
      text,
      field: {
        id,
        slide: 0,
        kind: node === slide ? 'notes' : 'text',
        value: before,
        editable: true
      }
    }
  })
  if (!applySuggestions(editor, items, 'Stage · MCP'))
    throw Error('Text or notes changed. Read the slide again.')
  return { updated: items.length }
}
function changeStyle(editor: Editor, slide: SceneNode, changes: Style[]) {
  const seen = new Set<string>()
  const updates = changes.map(({ id, color, fontSize }) => {
    const node = target(editor, slide, id)
    if (seen.has(id) || (!color && !fontSize)) throw Error('Send one style change per layer.')
    seen.add(id)
    const patch: Partial<SceneNode> = {}
    if (color) {
      const fill = node.fills[0]
      if (!fill || !solid(editor, node)) throw Error('Only single solid fills can be recolored.')
      const rgb = colorToFill(color, editor.graph.documentColorSpace).color
      patch.fills = [{ ...fill, color: { ...rgb, a: fill.color.a } }]
      patch.fillStyleId = null
    }
    if (fontSize) {
      if (node.type !== 'TEXT') throw Error('Choose a text layer for font size.')
      patch.fontSize = fontSize
      patch.textStyleId = null
    }
    return { id, patch: editor.layerChanges(id, patch) }
  })
  editor.undo.runBatch('Stage · MCP', () => {
    for (const { id, patch } of updates) editor.updateNodeWithUndo(id, patch, 'Stage · MCP')
  })
  editor.requestRender()
  return { updated: updates.length }
}
async function run(request: StageRequest) {
  const tab = activeTab.value
  if (!tab || tab.kind !== 'document' || tab.store.state.documentKind !== 'slides')
    throw Error('Open a presentation in Stage.')
  const editor = tab.store
  const { graph, state } = editor
  if (state.preparation) throw Error('The deck is loading. Try again.')
  const page = state.currentPageId
  const id = token(graph, page)
  const slides = slideRows(graph, page).flat()
  const current = mediaSlide(editor)
  if (request.name === 'get_deck') {
    return {
      document: id,
      name: state.documentName,
      activeSlideId: current?.id,
      selection: [...state.selectedIds],
      slides: slides.map((slide, index) => ({
        id: slide.id,
        number: index + 1,
        name: slide.name.slice(0, 180),
        visible: slide.visible,
        editable: editable(editor, slide)
      }))
    }
  }
  if (request.args.document !== id) throw Error('Active presentation changed. Call get_deck again.')
  const slide = slides.find((s) => s.id === request.args.slideId)
  if (!slide?.visible) throw Error('Slide unavailable. Call get_deck again.')
  if (request.name === 'read_slide') return describe(editor, slide, request.args.includeNotes)
  if (request.name === 'preview_slide') {
    const renderer = editor.renderer
    if (!renderer?.fontsLoaded) throw Error('Renderer or fonts are loading. Try again.')
    const bytes = renderNodesToImage(renderer.ck, renderer, graph, page, [slide.id], {
      scale: 1280 / Math.max(1, slide.width, slide.height),
      format: 'PNG',
      useAbsoluteBounds: true
    })
    if (!bytes) throw Error('Preview unavailable.')
    return { png: fromUint8Array(bytes) }
  }
  if (busy(editor))
    throw Error('Finish the current edit, dialog or presentation before changing slides.')
  if (request.name === 'focus_slide') {
    // Match a filmstrip click so the next layout follows the slide just brought into view.
    editor.select([slide.id])
    editor.focusSlide(slide.id)
    return { activeSlideId: slide.id }
  }
  if (!editable(editor, slide)) throw Error('The slide is read-only or locked.')
  if (request.name === 'update_slide') return changeText(editor, slide, request.args.edits)
  const revision = state.sceneVersion
  if (request.name === 'style_slide') {
    if (request.args.revision !== String(revision))
      throw Error('The deck changed. Read the slide again.')
    return changeStyle(editor, slide, request.args.changes)
  }
  if (request.name === 'insert_slides') {
    if (current?.id !== slide.id) throw Error('Insertion point changed. Call get_deck again.')
    const cards = request.args.slides.map((item) =>
      card(item.title, item.body, item.notes, item.layout)
    )
    const valid = () =>
      activeTab.value === tab &&
      state.sceneVersion === revision &&
      !busy(editor) &&
      mediaSlide(editor)?.id === slide.id &&
      editable(editor, slide)
    if (!(await insertPlan(editor, cards, preset(request.args.theme ?? 'white'), valid)))
      throw Error(
        'Insertion cancelled. Check the active slide and limit body text to 5 short lines.'
      )
    return { inserted: cards.length, activeSlideId: mediaSlide(editor)?.id }
  }
  throw Error('Unknown Stage operation.')
}

let running = false
export async function handleStageRequest(host: StageHost, request: StageRequest) {
  if (running)
    return host.mcpResult(request.id, { error: 'Another Stage operation is in progress.' })
  running = true
  try {
    await host.mcpResult(request.id, { result: await run(request) })
  } catch (error) {
    await host.mcpResult(request.id, {
      error: error instanceof Error ? error.message : 'Stage could not complete the request.'
    })
  } finally {
    running = false
  }
}

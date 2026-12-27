import type { Editor } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { slideRows, slideSettings } from '@open-pencil/scene-graph/slides'

import { canEditMedia, mediaSlide } from '@/app/editor/slides/media/actions'

import { applyText, type SourceKind } from './content'
import type { PlanSlide } from './parse'

export type GPTStatus = 'ready' | 'missing' | 'login'
export type GPTScope = SourceKind | 'none'
export type GPTError =
  | Exclude<GPTStatus, 'ready'>
  | 'timeout'
  | 'invalid'
  | 'connection'
  | 'cancelled'
  | 'quota'
  | 'busy'
  | 'version'
interface Field {
  id: string
  slide: number
  kind: 'text' | 'notes'
  value: string
  editable: boolean
}
interface Target {
  field: Field
  node: string
  slide: string
  page: string
}
export interface GPTRequest {
  id: string
  model?: string
  fields: Field[]
  source: string
  prompt: string
  history: { question: string; answer: string }[]
}
export type GPTResponse =
  | { error: GPTError }
  | { message: string; changes: { id: string; text: string }[]; slides: Omit<PlanSlide, 'id'>[] }
export type Suggestion = Target & { text: string; checked: boolean }

// Local references stay in this document. Only per-request aliases leave the editor.
export function documentContext(editor: Editor, scope: GPTScope, notes: boolean) {
  const targets: Target[] = []
  const page = editor.state.currentPageId
  let size = 0
  let overflow = false
  function add(
    node: SceneNode,
    slide: SceneNode,
    index: number,
    kind: Field['kind'],
    value: string
  ) {
    size += value.length
    if (size > 36000 || targets.length >= 280) {
      overflow = true
      return
    }
    const field = {
      id: (kind === 'text' ? 't' : 'n') + (targets.length + 1),
      slide: index + 1,
      kind,
      value,
      editable: canEditMedia(editor, node)
    }
    targets.push({ field, node: node.id, slide: slide.id, page })
  }
  if (scope !== 'none') {
    const slides = slideRows(editor.graph, page).flat()
    const active = scope === 'slide' ? mediaSlide(editor)?.id : undefined
    const selected = scope === 'selection' ? editor.getSelectedNodes() : []
    const seen = new Set<string>()
    const bySlide = new Map<string, SceneNode[]>()
    for (const node of selected) {
      const slide = editor.graph.closest(node.id, (n) => n.type === 'SLIDE')
      if (!slide) continue
      const roots = bySlide.get(slide.id) ?? []
      roots.push(node)
      bySlide.set(slide.id, roots)
    }
    for (const [index, slide] of slides.entries()) {
      if (overflow) break
      if (!slide.visible || (scope === 'slide' && active !== slide.id)) continue
      const roots = scope === 'selection' ? bySlide.get(slide.id) : [slide]
      if (!roots) continue
      const visit = (node: SceneNode) => {
        if (overflow || !node.visible || seen.has(node.id)) return
        seen.add(node.id)
        if (node.type === 'TEXT' && node.text.trim()) add(node, slide, index, 'text', node.text)
        else for (const child of editor.graph.getChildren(node.id)) visit(child)
      }
      for (const root of roots) visit(root)
      if (notes) add(slide, slide, index, 'notes', slideSettings(slide)?.notes ?? '')
    }
  }
  return { targets, size, overflow }
}

function validTarget(editor: Editor, proposal: Suggestion) {
  const node = editor.graph.getNode(proposal.node)
  if (
    editor.state.currentPageId !== proposal.page ||
    !proposal.field.editable ||
    !canEditMedia(editor, node)
  )
    return false
  if (editor.graph.closest(node.id, (n) => n.type === 'SLIDE')?.id !== proposal.slide) return false
  if (proposal.field.kind === 'notes')
    return node.type === 'SLIDE' && (slideSettings(node)?.notes ?? '') === proposal.field.value
  return node.type === 'TEXT' && node.text === proposal.field.value
}

export function applySuggestions(editor: Editor, items: Suggestion[], label: string) {
  const selected = items.filter((s) => s.checked)
  if (!selected.length || selected.some((s) => !s.text.trim() || !validTarget(editor, s)))
    return false
  try {
    editor.undo.runBatch(label, () => {
      for (const item of selected) {
        if (!validTarget(editor, item)) throw Error('Stale proposal')
        if (item.field.kind === 'notes') {
          editor.setSlideNotes(item.node, item.text)
          const node = editor.graph.getNode(item.node)
          if (!node || slideSettings(node)?.notes !== item.text)
            throw Error('Notes were not applied')
        } else if (
          !applyText(editor, { id: item.node, page: item.page, value: item.field.value }, item.text)
        ) {
          throw Error('Text was not applied')
        }
      }
    })
    return true
  } catch {
    return false
  }
}

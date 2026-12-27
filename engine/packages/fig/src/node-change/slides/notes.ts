import * as v from 'valibot'

import {
  noteBlocks,
  notesFromParagraphs,
  type NoteRun,
  type NoteParagraph,
  type NoteList,
  type SpeakerNotes,
  type SpeakerNotesFormat
} from '@open-pencil/scene-graph/slides'

/** Only text, list structure and display flags cross this boundary. In particular
 * imported CSS, links, DOM attributes and Lexical custom nodes are never executed. */
interface NotesNode {
  type?: string
  text?: string
  format?: number | string
  listType?: string
  tag?: string
  children?: NotesNode[]
}
const notesNodeSchema: v.GenericSchema<NotesNode> = v.object({
  type: v.optional(v.string()),
  text: v.optional(v.string()),
  format: v.optional(v.union([v.string(), v.number()])),
  listType: v.optional(v.string()),
  tag: v.optional(v.string()),
  children: v.optional(v.array(v.lazy(() => notesNodeSchema)))
})
const notesSchema = v.pipe(v.string(), v.parseJson(), v.object({ root: notesNodeSchema }))

function inline(node: NotesNode, runs: NoteRun[]) {
  if (node.type === 'linebreak') runs.push({ text: '\n', format: 0 })
  else if (node.text !== undefined)
    runs.push({ text: node.text, format: typeof node.format === 'number' ? node.format : 0 })
  else for (const child of node.children ?? []) inline(child, runs)
}

function lines(node: NotesNode, result: NoteParagraph[], depth = 0) {
  let kind: NoteParagraph['kind'] = 'paragraph'
  if (node.type === 'list')
    kind = node.listType === 'number' || node.tag === 'ol' ? 'number' : 'bullet'
  for (const line of node.children ?? []) {
    if (line.type === 'list') {
      lines(line, result, depth)
      continue
    }
    const runs: NoteRun[] = []
    const nested: NotesNode[] = []
    if (line.children) {
      for (const child of line.children) {
        if (child.type === 'list') nested.push(child)
        else inline(child, runs)
      }
    } else inline(line, runs)
    if (!nested.length || runs.some((run) => run.text)) result.push({ kind, depth, runs })
    for (const list of nested) lines(list, result, depth + 1)
  }
}

export function extractFormattedNotes(value: unknown): SpeakerNotes {
  if (!value) return { notes: '' }
  try {
    const parsed = v.safeParse(notesSchema, value)
    if (!parsed.success) return { notes: '' }
    const result: NoteParagraph[] = []
    lines(parsed.output.root, result)
    return notesFromParagraphs(result)
  } catch {
    // An unusually deep imported tree must not prevent the slide from opening.
    return { notes: '' }
  }
}

const block = { direction: null, format: '', indent: 0, version: 1 }
function inlines(runs: NoteRun[]) {
  return runs.map(({ format, text }) => ({
    detail: 0,
    format,
    mode: 'normal',
    style: '',
    text,
    type: 'text',
    version: 1
  }))
}
function lexicalList(list: NoteList): Record<string, unknown> {
  const children: unknown[] = []
  for (const [i, item] of list.items.entries()) {
    const data = { ...block, type: 'listitem', value: i + 1 }
    children.push({ ...data, children: inlines(item.runs) })
    for (const nested of item.lists) children.push({ ...data, children: [lexicalList(nested)] })
  }
  return {
    ...block,
    type: 'list',
    children,
    listType: list.kind,
    tag: list.kind === 'number' ? 'ol' : 'ul',
    start: 1
  }
}

/** Native Figma Slides notes are a serialized Lexical editor state. */
export function notesRecord(notes: string, format?: SpeakerNotesFormat): string {
  const children = noteBlocks(notes, format).map((line) =>
    line.kind === 'paragraph'
      ? {
          children: inlines(line.runs),
          ...block,
          type: 'paragraph',
          textFormat: 0,
          textStyle: ''
        }
      : lexicalList(line)
  )
  return JSON.stringify({ root: { children, ...block, type: 'root' } })
}

import {
  NOTE_MARK,
  notesFromParagraphs,
  type NoteParagraph,
  type NoteRun
} from '@open-pencil/scene-graph/slides'

const tags: Record<string, number> = {
  STRONG: NOTE_MARK.bold,
  B: NOTE_MARK.bold,
  I: NOTE_MARK.italic,
  EM: NOTE_MARK.italic,
  DEL: NOTE_MARK.strike,
  STRIKE: NOTE_MARK.strike,
  S: NOTE_MARK.strike,
  U: NOTE_MARK.underline,
  CODE: NOTE_MARK.code,
  SUB: NOTE_MARK.subscript,
  SUP: NOTE_MARK.superscript,
  MARK: NOTE_MARK.highlight
}
export function markedColor(value: string) {
  return value !== '' && value !== 'transparent' && !/^rgba\(.*?,\s*0\)$/.test(value)
}
function flags(el: HTMLElement, base: number) {
  const style = el.style
  let value = base | (tags[el.tagName] ?? 0)
  const weight = style.fontWeight
  if (weight === 'bold' || Number(weight) >= 600) value |= NOTE_MARK.bold
  if (weight === 'normal' || (weight && Number(weight) < 600)) value &= ~NOTE_MARK.bold
  if (style.fontStyle === 'italic') value |= NOTE_MARK.italic
  if (style.fontStyle === 'normal') value &= ~NOTE_MARK.italic
  const decoration = style.textDecorationLine || style.textDecoration
  if (decoration.includes('underline')) value |= NOTE_MARK.underline
  if (decoration.includes('line-through')) value |= NOTE_MARK.strike
  if (style.backgroundColor) {
    if (markedColor(style.backgroundColor)) value |= NOTE_MARK.highlight
    else value &= ~NOTE_MARK.highlight
  }
  return value
}

/** Read the browser's own editable paragraphs. Nothing in pasted HTML, inline
 * CSS or attributes is serialized beyond the small set of formatting flags. */
export function readSpeakerEditor(root: HTMLElement) {
  const lines: NoteParagraph[] = []
  function visit(
    parent: HTMLElement,
    kind: NoteParagraph['kind'],
    depth: number,
    inherited: number
  ) {
    const first = lines.length
    let runs: NoteRun[] = []
    function flush() {
      lines.push({ kind, depth, runs })
      runs = []
    }
    function append(node: Node, format: number) {
      if (node.nodeType === 3) {
        if (node.textContent)
          runs.push({ format, text: node.textContent.replaceAll('\u00a0', ' ') })
        return
      }
      if (!(node instanceof HTMLElement)) return
      const tag = node.tagName
      if (tag === 'BR') {
        flush()
        return
      }
      const next = flags(node, format)
      if (tag === 'UL' || tag === 'OL') {
        if (runs.length) flush()
        const indent = kind === 'paragraph' ? depth : depth + 1
        for (const row of Array.from(node.children)) {
          if (row instanceof HTMLElement)
            visit(row, tag === 'UL' ? 'bullet' : 'number', indent, flags(row, next))
        }
      } else if (['DIV', 'P', 'LI', 'BLOCKQUOTE'].includes(tag)) {
        if (runs.length) flush()
        visit(node, kind, depth, next)
      } else {
        for (const child of node.childNodes) append(child, next)
      }
    }
    for (const node of parent.childNodes) append(node, inherited)
    if (runs.length || first === lines.length) flush()
  }
  visit(root, 'paragraph', 0, 0)
  return notesFromParagraphs(lines)
}

/** A plain textarea turned rich keeps both endpoints of the selected range. */
export function plainSelection(root: HTMLElement, start: number, end: number) {
  const selection = root.ownerDocument.getSelection()
  if (!selection) return
  const point = (position: number) => {
    for (const row of root.children) {
      const size = row.textContent?.length ?? 0
      if (position <= size) {
        const text = row.firstChild
        return { node: text?.nodeType === 3 ? text : row, offset: position }
      }
      position -= size + 1
    }
    return { node: root, offset: root.childNodes.length }
  }
  const a = point(start),
    b = point(end)
  selection.setBaseAndExtent(a.node, a.offset, b.node, b.offset)
}

export function endSelection(root: HTMLElement) {
  const selection = root.ownerDocument.getSelection()
  if (!selection) return
  selection.selectAllChildren(root)
  selection.collapseToEnd()
}

export const formattingCommands = [
  'bold',
  'italic',
  'underline',
  'strikeThrough',
  'hiliteColor',
  'insertUnorderedList',
  'insertOrderedList',
  'removeFormat'
] as const
export type FormattingCommand = (typeof formattingCommands)[number]
const shortcuts: Record<string, FormattingCommand | undefined> = {
  KeyB: 'bold',
  KeyI: 'italic',
  KeyU: 'underline',
  Backslash: 'removeFormat'
}
const shifted: Record<string, FormattingCommand | undefined> = {
  KeyX: 'strikeThrough',
  Digit7: 'insertOrderedList',
  Digit8: 'insertUnorderedList'
}
export function keyboardFormat(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return
  return (event.shiftKey ? shifted : shortcuts)[event.code]
}

// The engine's backColor query inherits the canvas behind transparent text.
// Count only the highlighter color we emit for both live and reloaded notes.
export function isNoteHighlight(value: string) {
  return value === '#ffe589' || value.replaceAll(' ', '') === 'rgb(255,229,137)'
}
export function formattingState(): Set<FormattingCommand> {
  const active = new Set<FormattingCommand>()
  for (const cmd of formattingCommands) {
    if (cmd === 'removeFormat') continue
    if (
      cmd === 'hiliteColor'
        ? isNoteHighlight(document.queryCommandValue('backColor'))
        : document.queryCommandState(cmd)
    )
      active.add(cmd)
  }
  return active
}

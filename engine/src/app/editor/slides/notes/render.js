/** Shared by the note editor, private presenter window and optional offline notes.
 * Imported text is always a text node. The attributes and element types are local. */
export default function renderSpeakerNotes(container, blocks) {
  const doc = container.ownerDocument
  const tag = (target, name) => target.appendChild(doc.createElement(name))
  const marks = ['strong', 'em', 's', 'u', 'code', 'sub', 'sup', 'mark']
  function runs(target, items) {
    for (const run of items) {
      let current = target
      for (const [index, name] of marks.entries())
        if (run.format & (1 << index)) current = tag(current, name)
      current.appendChild(doc.createTextNode(run.text))
    }
    if (!items.length) tag(target, 'br')
  }
  function list(target, block) {
    const parent = tag(target, block.kind === 'number' ? 'ol' : 'ul')
    for (const item of block.items) {
      const row = tag(parent, 'li')
      runs(row, item.runs)
      for (const nested of item.lists) list(row, nested)
    }
  }
  const content = doc.createDocumentFragment()
  for (const block of blocks) {
    if (block.kind === 'paragraph') runs(tag(content, 'div'), block.runs)
    else list(content, block)
  }
  container.replaceChildren(content)
}

import { focusStyles } from '@open-pencil/theme'

/** The strip under the canvas that holds the speaker notes of the slide being looked at. */
const slideNotesTheme = {
  slots: {
    compact: 'relative flex min-h-0 flex-1 flex-col',
    toolbar:
      'absolute z-10 bottom-full inset-e-1 mb-3 flex max-w-[calc(100%-0.5rem)] flex-wrap items-center justify-center gap-0.5 rounded-xl border border-border bg-panel p-1 shadow-lg',
    tool: 'size-6 rounded-md aria-pressed:bg-[#ff5c16]/15 aria-pressed:text-[#ff5c16]',
    rule: 'mx-1 h-3.5 w-px bg-border',
    trigger:
      'absolute top-0 inset-e-7 size-6 rounded-md text-muted hover:text-surface aria-pressed:text-[#ff5c16]',
    root: 'relative flex min-h-0 flex-1 flex-col border-t border-border bg-panel',
    label: 'shrink-0 px-3 pt-2 text-2xs font-semibold text-surface',
    field: [
      'min-h-0 flex-1 resize-none bg-transparent px-3 py-1.5 text-xs/5 text-surface placeholder:text-muted',
      'overflow-y-auto pe-14',
      focusStyles.ringInset
    ],
    empty: 'px-3 py-1.5 text-xs text-muted'
  }
}

export default slideNotesTheme

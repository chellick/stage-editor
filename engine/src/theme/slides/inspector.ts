import { focusStyles } from '@open-pencil/theme'

export default {
  slots: {
    root: 'flex min-h-0 flex-1 flex-col overflow-y-auto text-surface',
    heading: 'border-b border-border px-3 py-4 text-xs font-medium',
    section: 'flex flex-col gap-3 border-b border-border px-3 py-4',
    label: 'text-2xs font-medium',
    selector:
      'flex w-full items-center gap-3 rounded-lg border border-border p-2 text-start hover:bg-hover',
    swatches: 'flex h-8 w-10 shrink-0 overflow-hidden rounded border border-border',
    swatch: 'min-w-0 flex-1',
    name: 'min-w-0 flex-1 text-2xs font-medium',
    font: 'mt-1 text-3xs font-normal text-muted',
    choice: [
      'flex h-8 w-full items-center gap-3 rounded px-2 text-2xs text-surface hover:bg-hover',
      focusStyles.ring
    ],
    choiceSwatch: 'flex h-5 w-7 overflow-hidden rounded border border-border',
    color: ['h-7 w-7 shrink-0 cursor-pointer rounded border border-border p-0.5', focusStyles.ring],
    input: ['min-w-0 w-full bg-transparent text-2xs uppercase text-surface', focusStyles.ringInset],
    toolbar: 'flex items-center gap-3',
    marker: 'text-3xs text-muted'
  }
}

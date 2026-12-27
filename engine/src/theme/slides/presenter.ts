import { focusStyles } from '@open-pencil/theme'

/** The presenter's window: the slide on show, the next one, notes, a timer, and every slide. */
const presenterTheme = {
  slots: {
    root: 'flex h-dvh flex-col bg-canvas text-surface',
    header: 'flex shrink-0 items-center gap-3 border-b border-border bg-panel px-3 py-2',
    title: 'min-w-0 flex-1 truncate text-xs font-semibold',
    meta: 'shrink-0 text-xs text-muted tabular-nums',
    clock: 'relative flex shrink-0 items-center gap-0.5',
    time: 'me-3 hidden text-xs tabular-nums text-muted sm:block',
    timer: [
      'flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm tabular-nums hover:bg-hover aria-expanded:bg-hover data-[expired=true]:bg-[#ff5c16] data-[expired=true]:text-white',
      focusStyles.ring
    ],
    options:
      'absolute top-full inset-e-0 z-50 mt-2 flex w-60 max-w-[90vw] flex-col gap-3 rounded-xl border border-border bg-panel p-3 text-xs shadow-lg',
    minutes: ['w-16 rounded-lg bg-canvas p-2 text-xs tabular-nums', focusStyles.ring],
    start: ['rounded-lg bg-[#ff5c16] px-3 py-2 text-xs font-medium text-white', focusStyles.ring],
    watch: [
      'flex w-full items-center gap-2 rounded-lg border border-border p-2 text-xs hover:bg-hover',
      focusStyles.ring
    ],
    body: 'grid min-h-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3 p-3',
    stage: 'flex min-h-0 min-w-0 flex-col gap-2',
    current:
      'relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-black',
    image: 'size-full object-contain',
    controls: 'flex shrink-0 items-center justify-center gap-2',
    side: 'flex min-w-0 min-h-0 flex-col gap-3',
    label: 'text-2xs font-semibold text-muted',
    next: 'flex max-h-[34%] aspect-video items-center justify-center overflow-hidden rounded-xl bg-black text-xs text-muted',
    notesHeader: 'flex items-center gap-1',
    notes: 'min-h-0 flex-1 overflow-y-auto rounded-lg bg-panel p-3 whitespace-pre-wrap break-words',
    empty: 'text-muted',
    strip: 'flex shrink-0 gap-2 overflow-x-auto border-t border-border bg-panel p-2',
    thumb: [
      'relative aspect-video h-16 shrink-0 overflow-hidden rounded border border-border bg-black',
      focusStyles.ring
    ],
    thumbNumber: 'absolute inset-s-1 bottom-0.5 text-3xs text-white drop-shadow',
    message: 'flex flex-1 items-center justify-center text-sm text-muted'
  },
  variants: {
    current: {
      true: { thumb: 'border-[#ff5c16] ring-1 ring-[#ff5c16]' }
    }
  }
}

export default presenterTheme

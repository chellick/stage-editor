/** Compact 240px animation inspector. Modal controls stay usable when a label is long. */
const animateTheme = {
  slots: {
    root: 'flex min-h-0 flex-1 flex-col overflow-y-auto pb-5 text-2xs text-surface',
    pick: 'px-3 py-6 text-center text-2xs text-muted',
    empty: 'pt-0.5 text-2xs leading-4 text-muted',
    hint: 'text-2xs leading-relaxed text-muted',
    section: 'flex shrink-0 flex-col ps-[0.9375rem] pe-4 pb-3 first:pt-0.5',
    heading:
      'flex h-10.5 min-w-0 items-center gap-1 text-xs font-semibold [&_[data-slot=icon-button]]:size-6',
    card: 'min-w-0 rounded-lg border border-border group-data-selected/step:border-[#ff5c16]/65',
    summary:
      'flex h-8 min-w-0 items-center gap-1 rounded-lg pe-1 ps-0.5 hover:bg-hover/70 group-data-playing/step:bg-[#ff5c16]/20 [&_[data-slot=icon-button]]:size-6',
    disclosure:
      'flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md p-1.5 text-start text-2xs hover:text-surface focus-visible:outline-2 focus-visible:outline-accent',
    mainLabel: 'min-w-0 flex-1 truncate',
    seconds: 'shrink-0 text-muted tabular-nums',
    fold: 'flex min-w-0 flex-col gap-3 border-t border-border px-4 pt-3.5 pb-3',
    row: 'grid min-w-0 grid-cols-[minmax(0,3.1875rem)_minmax(0,1fr)] items-center gap-2',
    fieldLabel: 'truncate text-2xs text-muted',
    separator: '-mx-4 my-0.5 border-t border-border',
    easingInput: 'relative flex min-w-0',
    easingEdit:
      'absolute inset-s-0 z-10 flex size-6 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover hover:text-surface',
    timeInput: 'flex min-w-0 items-center gap-px',
    timeOptions:
      'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md bg-hover text-surface hover:bg-muted/20',
    apply:
      'min-h-6 w-full cursor-pointer rounded-md border border-border px-1 text-2xs font-medium hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent',
    preview: 'flex min-w-0 flex-col gap-1',
    picture:
      'flex w-full cursor-pointer items-center justify-center overflow-hidden rounded-md border border-border bg-hover focus-visible:outline-2 focus-visible:outline-accent',
    canvas: 'block h-auto max-h-36 max-w-full object-contain',
    timeline: 'flex items-center gap-1.5',
    buildTimeline: 'sticky bottom-0 z-10 mt-3 flex items-center gap-1.5 rounded-md bg-panel py-1',
    slider:
      'h-3 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-transparent accent-[#ff5c16] [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-muted/25 [&::-webkit-slider-thumb]:-mt-1 [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#ff5c16]',
    timecode: 'shrink-0 text-3xs tabular-nums text-muted',
    runway: 'relative mx-1 -mt-0.5 flex h-0.5 rounded-full bg-hover',
    period:
      'h-full min-w-0.5 rounded-full bg-muted/50 group-data-selected/step:bg-[#ff5c16] group-data-playing/step:bg-[#ff5c16]',
    cursor: 'absolute top-1/2 h-2 w-0.5 -translate-y-1/2 rounded-full bg-[#ff5c16]',
    matched: 'flex items-center gap-1.5 text-2xs text-muted',
    steps: 'flex flex-col gap-2 pt-0.75',
    step: 'group/step relative rounded-lg transition-colors data-dragging:opacity-50',
    drop: 'pointer-events-none absolute inset-x-0 z-10 h-0.5 rounded-full bg-[#ff5c16] data-nested:ms-6',
    stepToggle:
      'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:text-surface',
    stepLabel:
      'flex h-8 min-w-0 flex-1 cursor-grab items-center gap-1.5 rounded-md text-start text-2xs active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-accent',
    stepNumber: 'flex h-5.5 select-none items-center ps-1 text-2xs text-muted tabular-nums',
    phase: 'mx-1 max-w-10.5 truncate text-2xs text-muted',
    chain: 'flex size-3.5 shrink-0 items-center justify-center text-muted'
  }
}

export default animateTheme

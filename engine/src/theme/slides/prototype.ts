const prototype = {
  slots: {
    section: 'flex flex-col gap-2 border-b border-border px-4 py-3 text-2xs',
    heading: 'flex items-center justify-between font-semibold',
    settings: 'flex h-6 items-center gap-2 font-normal text-surface',
    play: 'flex h-6 items-center gap-1 rounded-md bg-hover px-2 font-medium hover:bg-border',
    check: 'accent-[#ff5c16]',
    chooser: 'flex flex-col gap-2 text-xs',
    preview:
      'flex h-[min(34vh,19rem)] w-full items-center justify-center rounded-lg border border-border bg-hover p-3',
    picture: 'size-full object-contain drop-shadow-sm',
    status: 'flex items-center justify-center gap-2 text-2xs text-muted',
    error: 'max-w-72 text-center text-xs text-muted',
    caption: 'flex flex-wrap gap-2 text-2xs text-muted tabular-nums',
    select:
      'h-7 min-w-0 flex-1 truncate rounded-md border border-transparent bg-hover px-1.5 text-2xs font-normal text-surface focus:border-[#ff5c16]',
    secondary:
      'inline-flex min-h-7 cursor-pointer items-center justify-center gap-1 rounded-md border border-border px-2 text-2xs font-medium text-surface hover:bg-hover',
    primary:
      'min-h-7 cursor-pointer rounded-md bg-[#ff5c16] px-4 text-2xs font-semibold text-white hover:brightness-110 disabled:cursor-default disabled:opacity-40'
  }
}
export default prototype

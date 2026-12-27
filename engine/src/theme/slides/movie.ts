const movieTheme = {
  slots: {
    fields: 'flex min-w-0 flex-col gap-3',
    header: 'flex items-center gap-3 rounded-xl bg-hover p-3',
    icon: 'flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#ff5c16] text-white',
    line: 'flex flex-wrap items-center justify-between gap-2 text-xs text-surface',
    value: 'w-32',
    sub: 'text-2xs tabular-nums text-muted',
    check: 'flex cursor-pointer items-center gap-2 border-t border-border pt-3 text-xs',
    voice:
      'flex min-h-8 max-w-full items-center gap-2 rounded-md border border-border px-2 text-start text-2xs hover:bg-hover',
    track: 'h-1 w-full rounded-full bg-hover accent-[#ff5c16]',
    minor:
      'min-h-7 cursor-pointer rounded-md px-2 text-2xs font-medium text-muted hover:bg-hover hover:text-surface',
    primary:
      'min-h-7 cursor-pointer rounded-md bg-[#ff5c16] px-4 text-2xs font-semibold text-white hover:brightness-110 disabled:opacity-40'
  }
}
export default movieTheme

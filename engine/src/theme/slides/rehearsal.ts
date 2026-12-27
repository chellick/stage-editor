const rehearsal = {
  slots: {
    clock:
      'absolute inset-s-4 top-4 z-40 flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-xl border border-white/10 bg-[#1f1f1f]/95 p-1.5 ps-3 text-xs text-white shadow-lg select-none',
    label: 'hidden min-w-0 truncate text-2xs font-medium sm:block',
    time: 'text-xs font-medium tabular-nums',
    compact:
      'flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-2xs font-medium text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white',
    finish:
      'flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[#ff5c16] px-3 text-2xs font-semibold text-white hover:brightness-110',
    row: 'flex min-h-11 items-center gap-3 border-b border-border px-4 py-2 last:border-b-0',
    name: 'flex min-w-0 flex-1 items-center gap-2 truncate text-xs',
    number: 'w-5 shrink-0 text-2xs text-muted tabular-nums',
    check: 'size-3.5 accent-[#ff5c16]',
    cue: 'rounded-md bg-hover px-1.5 py-0.5 text-2xs tabular-nums text-muted',
    minor:
      'min-h-7 cursor-pointer rounded-md px-2 text-2xs font-medium text-muted hover:bg-hover hover:text-surface',
    primary:
      'min-h-7 cursor-pointer rounded-md bg-[#ff5c16] px-4 text-2xs font-semibold text-white hover:brightness-110 disabled:cursor-default disabled:opacity-40'
  }
}
export default rehearsal

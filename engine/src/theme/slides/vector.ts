export default {
  slots: {
    content: 'w-[min(27.875rem,94vw)] rounded-xl',
    body: 'flex flex-col gap-3 p-4 text-2xs text-surface',
    preview:
      'relative h-[clamp(7.8125rem,29vh,15.5rem)] w-full overflow-hidden rounded-lg border border-border bg-hover/50',
    key: 'inline-flex min-w-0 items-center gap-1.5 text-2xs text-muted',
    line: 'flex min-h-7 items-center justify-between gap-3',
    check: 'inline-flex cursor-pointer items-center gap-2 text-2xs text-surface',
    field:
      'flex h-7 w-24 shrink-0 items-center gap-1 rounded-md bg-hover px-2 tabular-nums ring-inset focus-within:ring-1 focus-within:ring-[#ff5c16]',
    input: 'min-w-0 flex-1 bg-transparent text-end text-2xs outline-none',
    range: 'h-1 w-full min-w-8 cursor-pointer accent-[#ff5c16]',
    buttons: 'inline-flex rounded-lg bg-hover p-0.5',
    corner:
      'flex h-7 min-w-15 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-2xs text-muted hover:text-surface aria-pressed:bg-panel aria-pressed:text-surface aria-pressed:shadow-xs',
    hint: 'text-2xs leading-4 text-muted',
    warning: 'rounded-md bg-[#ff5c16]/10 px-2 py-1.5 text-2xs text-surface',
    button:
      'flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-2xs font-medium hover:bg-hover disabled:cursor-default disabled:opacity-40',
    submit:
      'border-transparent bg-[#ff5c16] text-white hover:bg-[#e65211] disabled:hover:bg-[#ff5c16]'
  }
} as const

import { focusStyles } from '@open-pencil/theme'
export default {
  slots: {
    root: 'absolute inset-e-5 top-5 z-40 flex max-h-[calc(100%-2.5rem)] max-w-[calc(100%-2.5rem)] flex-col items-end gap-2 text-xs',
    toggle: [
      'flex h-9 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1f1f20]/85 px-3 text-white shadow-sm backdrop-blur-md transition-opacity hover:bg-black hover:opacity-100 focus-visible:opacity-100 data-[hidden=true]:opacity-0 data-[hidden=true]:hover:opacity-100',
      focusStyles.ring
    ],
    panel:
      'flex w-80 max-w-full flex-col gap-3 overflow-y-auto rounded-2xl border border-border bg-panel p-4 text-surface shadow-xl',
    share: [
      'flex w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#ff5c16] px-4 py-2.5 font-semibold text-white hover:bg-[#ef5110] disabled:pointer-events-none disabled:opacity-45',
      focusStyles.ring
    ],
    action: [
      'flex min-h-8 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 hover:bg-hover',
      focusStyles.ring
    ],
    icon: [
      'flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover hover:text-surface',
      focusStyles.ring
    ],
    help: 'text-2xs leading-relaxed text-muted',
    qr: 'mx-auto size-48 max-w-full shrink-0 rounded-xl bg-white',
    error: 'text-2xs text-[#ec4545]'
  }
}

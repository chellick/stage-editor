import { focusStyles } from '@open-pencil/theme'

const button =
  'inline-flex min-h-7 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 font-medium transition-colors'
export default {
  slots: {
    container: 'flex h-full min-h-0 flex-col gap-2 text-xs',
    tabs: 'flex shrink-0 gap-0.5 rounded-lg bg-hover p-0.5',
    tab: [
      button,
      'min-w-0 flex-1 text-2xs text-muted hover:text-surface aria-pressed:bg-panel aria-pressed:text-surface aria-pressed:shadow-sm',
      focusStyles.ring
    ],
    count: 'rounded-full bg-[#ff5c16] px-1.5 text-3xs text-white tabular-nums',
    body: 'flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto rounded-xl bg-panel p-3 [&>*]:shrink-0',
    toggle: 'flex cursor-pointer items-center gap-2 font-semibold',
    caption: 'text-2xs leading-relaxed text-muted',
    empty:
      'flex min-h-24 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-muted',
    card: 'rounded-xl border border-border px-2.5 py-2 data-[status=featured]:border-[#ff5c16]',
    member: 'flex items-center gap-2 py-0.5',
    spotlight:
      'flex shrink-0 items-center gap-2.5 rounded-xl border border-[#ff5c16]/50 bg-[#ff5c16]/5 px-3 py-2 text-xs [&>span]:outline-1 [&>span]:outline-offset-2 [&>span]:outline-dashed [&>span]:outline-[#ff5c16]',
    reclaim: [
      button,
      'max-w-[56%] bg-panel text-center text-2xs shadow-xs hover:bg-hover',
      focusStyles.ring
    ],
    invite: [
      button,
      'max-w-[58%] bg-hover text-center text-2xs hover:bg-border disabled:pointer-events-none disabled:opacity-50',
      focusStyles.ring
    ],
    avatar:
      'flex size-7 shrink-0 items-center justify-center rounded-full text-2xs font-medium text-white',
    primary: [button, 'bg-[#ff5c16] text-white hover:bg-[#ec5011]', focusStyles.ring],
    secondary: [button, 'bg-hover hover:bg-border aria-pressed:text-[#e85a1d]', focusStyles.ring],
    icon: [button, 'size-7 p-0 text-muted hover:bg-hover hover:text-surface', focusStyles.ring],
    reaction:
      'flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md bg-hover py-2 tabular-nums'
  }
}

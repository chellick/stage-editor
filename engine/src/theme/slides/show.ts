import { focusStyles } from '@open-pencil/theme'

export default {
  slots: {
    dock: 'pointer-events-none absolute inset-x-0 bottom-5 z-40 flex flex-col items-center gap-2 px-3 text-white opacity-0 transition-opacity duration-200 focus-within:opacity-100 data-[visible=true]:opacity-100 motion-reduce:transition-none',
    surface:
      'flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-white/10 bg-[#212123]/90 p-1.5 text-white shadow-lg backdrop-blur-xl',
    bar: 'flex shrink-0 items-center gap-0.5',
    action: [
      'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-none text-white transition-colors hover:bg-white/15 aria-pressed:bg-[#ff5c16] disabled:pointer-events-none disabled:opacity-40',
      focusStyles.ringInset
    ],
    counter: [
      'flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium text-white tabular-nums hover:bg-white/15',
      focusStyles.ringInset
    ],
    separator: 'mx-1 h-4 w-px shrink-0 bg-white/15',
    swatch: [
      'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 aria-pressed:border-white aria-pressed:ring-1 aria-pressed:ring-white',
      focusStyles.ring
    ],
    colors: 'flex items-center gap-2 px-2',
    veil: 'absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-5 text-white backdrop-blur-sm',
    dialog:
      'flex max-h-full w-[55rem] max-w-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#212123] text-sm shadow-2xl outline-none',
    header:
      'flex shrink-0 items-center justify-between border-b border-white/10 py-2 pe-2 ps-5 text-sm font-medium',
    grid: 'grid grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3 md:grid-cols-4',
    slide: [
      'group flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg text-start text-xs text-white/75 tabular-nums aria-current:text-[#ff834f]',
      focusStyles.ring
    ],
    thumb:
      'flex aspect-video w-full items-center justify-center overflow-hidden rounded-md border-2 border-transparent bg-black group-hover:border-white/60 group-aria-current:border-[#ff5c16]',
    keys: 'grid grid-cols-1 gap-x-8 gap-y-4 overflow-auto p-5 sm:grid-cols-2',
    hint: 'flex items-center justify-between gap-2 text-xs',
    key: 'rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-sans text-2xs whitespace-nowrap text-white/80',
    toast:
      'pointer-events-none absolute top-5 start-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-white/10 bg-[#212123]/90 px-4 py-2 text-xs font-medium text-white tabular-nums shadow-lg backdrop-blur-xl'
  }
}

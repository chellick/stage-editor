import { focusStyles } from '@open-pencil/theme'

export default {
  slots: {
    progress:
      'pointer-events-auto absolute top-4 inset-s-1/2 z-20 flex w-72 max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-xl bg-[#242424] py-2 ps-3 pe-2 text-2xs text-white shadow-xl',
    progressBar: 'h-1 overflow-hidden rounded-full bg-white/15',
    progressFill: 'h-full rounded-full bg-[#ff6827] motion-safe:transition-[width]',

    layer: 'pointer-events-none absolute inset-s-0 top-0 origin-top-left overflow-hidden',
    replace:
      'rounded-md data-[drag=true]:ring-2 data-[drag=true]:ring-[#ff5c16] data-[drag=true]:bg-[#ff5c16]/20',
    quickTools:
      'pointer-events-auto absolute top-2 inset-e-2 z-10 flex items-center gap-0.5 rounded-lg bg-black/70 p-1 text-white opacity-70 shadow-sm backdrop-blur-md transition-opacity hover:opacity-100 focus-within:opacity-100 data-[active=true]:opacity-100',
    quickTrim:
      'pointer-events-auto absolute top-11 inset-x-2 z-10 rounded-lg bg-black/75 p-1 shadow-md backdrop-blur-md',
    cropLayer: 'pointer-events-auto absolute inset-0 select-none',
    cropGrid:
      'absolute inset-0 touch-none cursor-grab border-2 border-[#ff5c16] outline-none active:cursor-grabbing',
    cropColumn: 'pointer-events-none absolute inset-y-0 inset-x-1/3 border-x border-white/65',
    cropRow: 'pointer-events-none absolute inset-y-1/3 inset-x-0 border-y border-white/65',
    cropTools:
      'absolute bottom-1 start-1/2 flex h-8 max-w-[96%] -translate-x-1/2 items-center gap-1 rounded-lg bg-[#202020]/90 px-1 text-white shadow-lg backdrop-blur-md',
    cropApply: [
      'size-6 shrink-0 rounded-md bg-[#ff5c16] text-white hover:bg-[#e64b00]',
      focusStyles.ring
    ],
    cropSlider: 'min-w-0 w-22 cursor-pointer accent-[#ff5c16]',
    cropValue: 'w-9 shrink-0 text-end text-3xs tabular-nums',
    screen: [
      'pointer-events-auto absolute inset-0 flex size-full cursor-pointer items-center justify-center',
      focusStyles.ringInset
    ],
    play: [
      'pointer-events-auto absolute inset-s-1/2 top-1/2 flex size-10 max-h-[75%] max-w-[75%] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-black/55 text-white shadow-sm backdrop-blur-sm hover:bg-black/75',
      focusStyles.ring
    ],
    controls:
      'pointer-events-auto absolute inset-x-1 bottom-1 flex h-8 items-center gap-1 rounded-lg bg-black/70 px-1 text-white shadow-sm backdrop-blur-md transition-opacity motion-reduce:transition-none data-[hide=true]:pointer-events-none data-[hide=true]:opacity-0 focus-within:pointer-events-auto focus-within:opacity-100',
    action: [
      'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-white hover:bg-white/15',
      focusStyles.ring
    ],
    trim: 'px-2 py-0.5',
    ruler: 'relative h-8 min-w-0 select-none',
    strip: ['relative block size-full cursor-pointer overflow-hidden bg-hover', focusStyles.ring],
    film: 'block size-full',
    ticks: 'absolute inset-x-1 top-1/2 flex -translate-y-1/2 items-center justify-between',
    tick: 'h-1 w-px bg-muted/40 nth-[5n+1]:h-3',
    window: 'pointer-events-none absolute inset-y-0 border-y-2 border-[#ff5c16]',
    mask: 'pointer-events-none absolute inset-y-0 bg-black/55',
    head: 'pointer-events-none absolute inset-y-0 w-px bg-white shadow-[0_0_3px_#000]',
    handle: [
      'absolute inset-y-0 z-10 flex w-2 cursor-ew-resize touch-none items-center justify-center bg-[#ff5c16] text-white data-[edge=start]:-translate-x-full data-[edge=start]:rounded-s data-[edge=end]:rounded-e aria-disabled:cursor-default',
      focusStyles.ring
    ],
    grip: 'h-3 w-px rounded-full bg-white',
    time: 'shrink-0 text-3xs tabular-nums',
    seek: ['min-w-0 flex-1 cursor-pointer accent-white', focusStyles.ring],
    volume: ['w-14 cursor-pointer accent-white', focusStyles.ring],
    group: 'flex flex-col gap-2 text-2xs text-surface',
    row: 'flex items-center justify-between gap-2',
    number: ['w-full min-w-0 bg-transparent text-2xs tabular-nums', focusStyles.ringInset],
    slider: ['h-3 min-w-0 flex-1 cursor-pointer accent-[#ff5c16]', focusStyles.ring],
    value: 'w-8 shrink-0 text-end text-3xs text-muted tabular-nums'
  }
}

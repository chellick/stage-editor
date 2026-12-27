import { focusStyles } from '@open-pencil/theme'

export default {
  slots: {
    title: 'text-xs font-semibold text-surface',
    grid: 'grid grid-cols-2 gap-1',
    tile: [
      'flex min-w-0 flex-col gap-1.5 rounded-lg p-1.5 text-start text-2xs text-surface hover:bg-hover',
      focusStyles.ring
    ],
    preview:
      'relative block aspect-video w-full overflow-hidden rounded border border-border [container-type:inline-size]',
    layer: 'absolute block overflow-hidden text-start leading-[1.2] whitespace-nowrap',
    thumbnail: 'block w-full overflow-hidden rounded border border-border bg-white',
    label: 'block max-w-full truncate',
    divider: 'mx-1.5 mt-3 mb-1 border-t border-border pt-3 text-2xs font-medium text-muted'
  }
}

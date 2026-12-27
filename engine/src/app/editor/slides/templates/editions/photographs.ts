import { imageSize } from '@open-pencil/scene-graph/images'
import { DEADLINE_MS } from '@open-pencil/std/timing'
import { messageStores } from '@open-pencil/vue/i18n'

import type { PreparedMedia } from '@/app/editor/slides/media/files'

import type { Design } from '../designs'

// The filenames are bundled with the editor. Only the tiny variants enter the picker.
export type Photograph =
  | 'petals'
  | 'fins'
  | 'facade'
  | 'corner'
  | 'beam'
  | 'terrace'
  | 'orbit'
  | 'eagle'
  | 'launch'
  | 'astronaut'
  | 'rise'
  | 'wave'
  | 'peak'
  | 'boats'
  | 'wind'
  | 'bridge'
  | 'plant'
  | 'book'
  | 'veil'
  | 'moss'
  | 'threads'
  | 'leaves'
  | 'stride'
  | 'bend'
  | 'pace'
  | 'track'

export function photoUrl(image: Photograph, thumbnail = false) {
  return '/editions/' + image + (thumbnail ? '-small.jpg' : '.jpg')
}

/** Resolve each distinct photograph once, before starting the single undoable insertion. */
export async function preparePhotos(designs: Design[]) {
  const images = new Set<Photograph>()
  for (const design of designs) {
    for (const part of design.parts) if ('image' in part && part.image) images.add(part.image)
  }
  const media = new Map<Photograph, PreparedMedia>()
  await Promise.all(
    [...images].map(async (image) => {
      const response = await fetch(photoUrl(image), {
        signal: AbortSignal.timeout(DEADLINE_MS.slowRequest)
      })
      if (!response.ok) throw new Error(messageStores.gallery.get().unavailable)
      const poster = new Uint8Array(await response.arrayBuffer())
      const size = imageSize(poster)
      if (!size) throw new Error(messageStores.gallery.get().unavailable)
      media.set(image, { name: messageStores.gallery.get().image, poster, ...size })
    })
  )
  return media
}

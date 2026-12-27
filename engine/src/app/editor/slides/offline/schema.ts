import type { Rect } from '@open-pencil/scene-graph/primitives'
import type {
  NoteBlock,
  SlideMedia,
  SlidePrototype,
  TimedStep,
  TransitionFrames
} from '@open-pencil/scene-graph/slides'

import type { interactionLayout, LiveData } from '@/app/editor/slides/live'

export interface OfflineOptions {
  includeNotes?: boolean
}

export type Transform = number[]
export type SceneItem = {
  groups: number[]
  opacity: number
  box: Rect
  matrix?: Transform
  clip?: Rect
  radius?: number
  tint?: string
  filter?: string
  curves?: string[]
  window?: string
  corners?: string
  turn?: number
} & (
  | { kind: 'image'; asset: number }
  | { kind: 'gif'; asset: number; fit: boolean; crop?: string }
  | {
      kind: 'video' | 'audio'
      asset: number
      poster?: number
      fit: boolean
      crop?: string
      settings: SlideMedia
    }
  | { kind: 'prototype'; data: SlidePrototype; assets: Record<string, number>; polygon: string }
  | {
      kind: 'live'
      activity: LiveData
      destinations: number[]
      layout: ReturnType<typeof interactionLayout>
      colors: string[]
    }
  | { kind: 'link'; target: string | number; label: string }
)

export type Build = Pick<TimedStep, 'onClick' | 'seconds'> & {
  layers: Array<{
    group: number
    start: number
    seconds: number
    enter: boolean
    frames: Array<{ opacity: number; matrix?: Transform }>
  }>
}
export interface Sequence {
  seconds: number
  frames: number[]
  loop: boolean
}
export interface Transition {
  seconds: number
  frames: TransitionFrames[]
  preview?: Sequence
}
export interface OfflineSlide {
  width: number
  height: number
  items: SceneItem[]
  notes?: string
  notesBlocks?: NoteBlock[]
  build: Build[]
  delay?: number | null
  transition?: Transition
  timeline?: Sequence
}

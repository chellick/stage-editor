import type { EditorState } from '@open-pencil/core'

import type { PresenterCommand } from '@/app/editor/present/schema'

import type { EngagementStatus } from './engagement/schema'
import type { AudienceEvent } from './types'

export type Navigation = Extract<PresenterCommand, { type: 'next' | 'previous' | 'slide' }>
type Position = Pick<
  NonNullable<EditorState['presentation']>,
  'index' | 'played' | 'steps' | 'moving' | 'paused' | 'slideIds'
>
export type Direction = Extract<AudienceEvent, { type: 'navigate' }>

/** A local presenter retains control while a command travels over IPC. Never
 * act on an older frame or a request that no longer has the host's approval. */
function authorised(event: Direction, focus: EngagementStatus) {
  const grant = focus.controls.spotlight
  return (
    focus.live &&
    !focus.paused &&
    focus.room === event.id &&
    grant?.accepted &&
    grant.guest === event.guest &&
    grant.request === event.request &&
    focus.active.includes(event.guest) &&
    !focus.controls.blocked.includes(event.guest)
  )
}
export function navigation(
  event: Direction,
  focus: EngagementStatus | null,
  show: Position | null
): Navigation | null {
  if (!focus || !show || !authorised(event, focus) || show.paused || show.moving) return null
  if (event.slide !== show.index + 1 || event.played !== show.played) return null
  if (event.action === 'jump') {
    const target = event.target ?? 0
    if (
      !Number.isSafeInteger(target) ||
      target < 1 ||
      target > show.slideIds.length ||
      target === event.slide
    )
      return null
    return { type: 'slide', index: target - 1 }
  }
  if (event.action === 'previous') return { type: 'previous' }
  if (
    event.action === 'next' &&
    (show.index + 1 < show.slideIds.length || show.played < show.steps)
  )
    return { type: 'next' }
  return null
}

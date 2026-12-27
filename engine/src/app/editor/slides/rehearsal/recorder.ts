import type { SceneGraph } from '@open-pencil/scene-graph'
import { timedBuild } from '@open-pencil/scene-graph/slides'

import { reviewSlide, transitionSeconds, type Take } from './timing'

interface Position {
  index: number
  played: number
  moving: boolean
  paused?: boolean
}

/** Keep only the most recent complete visit to a slide. A presenter can go
 * back, restart a slide and try its cues again without retiming the rest. */
export function createRecorder(
  graph: SceneGraph,
  ids: readonly string[],
  initial: Position,
  start: number
) {
  const takes = new Map<string, Take>()
  let previous = initial
  let base = start
  let pausedAt: number | null = null
  let excluded = 0
  let clicks: number[] = []
  const total = (now: number) => Math.max(0, (pausedAt ?? now) - start - excluded)
  const elapsed = (now: number) => Math.max(0, (pausedAt ?? now) - base - excluded)
  function save(now: number) {
    const id = ids[previous.index]
    if (!id) return
    const take = reviewSlide(graph, id, previous.index, clicks, elapsed(now))
    if (take.complete || !takes.get(id)?.complete) takes.set(id, take)
  }
  function restart(now: number) {
    base = (pausedAt ?? now) - excluded
    clicks = []
  }
  function update(status: Position, now: number) {
    if (status.paused && pausedAt === null) pausedAt = now
    if (!status.paused && pausedAt !== null) {
      excluded += now - pausedAt
      pausedAt = null
    }
    if (status.index !== previous.index) {
      save(now)
      restart(now)
      if (status.moving && status.index === previous.index + 1 && !status.played)
        base += transitionSeconds(graph, ids[previous.index])
    } else if (status.played > previous.played) {
      const step = status.played - 1
      if (timedBuild(graph, ids[status.index])[step]?.onClick) {
        // A click can cut short a transition.
        base = Math.min(base, now - excluded)
        clicks[step] = elapsed(now)
      }
    } else if (status.played < previous.played) {
      clicks.length = status.played
    }
    previous = status
  }
  function finish(now: number) {
    save(now)
    return [...takes.values()].sort((a, b) => a.slide - b.slide)
  }
  return { update, total, elapsed, restart, finish }
}

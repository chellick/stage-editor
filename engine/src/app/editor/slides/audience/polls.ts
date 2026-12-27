import type { Editor } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'
import {
  intersectVisualBounds,
  rectToVisualBounds,
  type VisualBounds
} from '@open-pencil/scene-graph/geometry'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'

import { interactions, readInteraction, vote } from '@/app/editor/slides/live'

import type { AudienceEvent, AudiencePoll } from './types'

/** Only visible audience controls get a short, session-scoped number. Layer IDs
 * and participants' previous choices never go into the public slide state. */
export function audiencePolls(store: Editor) {
  const graph = store.graph
  const records = interactions(graph)
  let serial = 0
  const keys = new Map<string, { key: number; answered: boolean }>()
  let targets = new Map<number, string>()
  function collect(slide: SceneNode) {
    const polls: AudiencePoll[] = []
    const next = new Map<number, string>()
    const { layers } = store.presentationScene()
    const canvas = rectToVisualBounds(getAxisAlignedWorldBounds(slide, graph))
    function add(node: SceneNode, clip: VisualBounds) {
      if (!node.visible || node.opacity <= 0 || layers.get(node.id)?.opacity === 0) return
      const data = readInteraction(node)
      if (!data) {
        if (!node.childIds.length) return
        const local = clipsChildren(node)
          ? intersectVisualBounds(clip, rectToVisualBounds(getAxisAlignedWorldBounds(node, graph)))
          : clip
        if (local) for (const child of graph.getChildren(node.id)) add(child, local)
        return
      }
      if (data.kind === 'prototype' || !data.choices.length || polls.length >= 64) return
      if (!intersectVisualBounds(clip, rectToVisualBounds(getAxisAlignedWorldBounds(node, graph))))
        return
      const record = records.get(node.id)
      const previous = keys.get(node.id)
      const key = !previous || (previous.answered && !record) ? ++serial : previous.key
      keys.set(node.id, { key, answered: !!record })
      next.set(key, node.id)
      const poll: AudiencePoll = {
        key,
        kind: data.kind,
        choices: [...data.choices],
        question: data.question
      }
      if (record?.revealed ?? data.visible)
        poll.tallies = data.choices.map((_, index) => record?.counts[index] ?? 0)
      polls.push(poll)
    }
    for (const node of graph.getChildren(slide.id)) add(node, canvas)
    targets = next
    return polls
  }
  function answer(event: Extract<AudienceEvent, { type: 'vote' }>) {
    const target = targets.get(event.key)
    if (!target || !event.voter.startsWith('lan-')) return
    const status = store.state.presentation
    const slide = graph.closest(target, (node) => node.type === 'SLIDE')
    if (!status || status.moving || slide?.id !== status.slideIds[status.index]) return
    vote(graph, target, event.index, event.voter)
    return true
  }
  return { collect, answer }
}

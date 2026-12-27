import { readEffectiveFigmaRawField } from '#fig/source-metadata'
import { isEqual } from 'es-toolkit'

import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import { guidToString } from '@open-pencil/kiwi/fig/guid'
import type { SceneNode } from '@open-pencil/scene-graph'
import {
  remapSlideReferences,
  slideSettings,
  type SlideSettings
} from '@open-pencil/scene-graph/slides'

import {
  getOrCreateNodeGuid,
  styleReferenceGuid,
  type KiwiNodeChange,
  type SceneNodeToKiwiContext
} from '../export/context'
import { animationRecords, writeBuildOptions } from './animations'
import { serializeButton } from './links'
import { extractFormattedNotes, notesRecord } from './notes'
import { serializePlayback } from './playback'
import { extractTransition, transitionInteractions } from './transition'

export { linkSlideAnimations } from './animations'

/** What a slide's record keeps besides its layers; null for any other record. */
export function extractSlideSettings(nc: NodeChange): SlideSettings | null {
  if (nc.type !== 'SLIDE') return null
  return {
    skipped: nc.isSkippedSlide === true,
    ...extractFormattedNotes(nc.slideSpeakerNotes),
    transition: extractTransition(nc)
  }
}

/** Writes what a slide keeps besides its layers as Figma reads it. */
export function serializeSlide(
  context: SceneNodeToKiwiContext,
  node: SceneNode,
  nc: KiwiNodeChange,
  localIdCounter: { value: number }
): void {
  writeBuildOptions(node)
  serializePlayback(node, nc)
  serializeButton(context, node, nc, localIdCounter)
  const variable = (id: string) => {
    const guid = context.varIdToGuid?.get(id)
    return guid ? guidToString(guid) : id
  }
  node.pluginData = remapSlideReferences(node, {
    layer: (id) => {
      if (!context.graph.getNode(id)) return id
      const guid = getOrCreateNodeGuid(context, id, localIdCounter)
      return guid ? guidToString(guid) : id
    },
    variable,
    collection: variable,
    style: (id) =>
      context.graph.getSharedStyleNode(id, 'TEXT')
        ? guidToString(styleReferenceGuid(context, id))
        : id
  })
  const slide = slideSettings(node)
  if (!slide) return
  // Figma writes the flag only on a slide that was ever skipped.
  if (slide.skipped || nc.isSkippedSlide !== undefined) nc.isSkippedSlide = slide.skipped
  else delete nc.isSkippedSlide
  const saved = readEffectiveFigmaRawField(node, 'slideSpeakerNotes')
  // Notes nobody edited keep the formatting the file has.
  const before = extractFormattedNotes(saved)
  if (before.notes !== slide.notes || !isEqual(before.notesFormat, slide.notesFormat)) {
    if (slide.notes) nc.slideSpeakerNotes = notesRecord(slide.notes, slide.notesFormat)
    else delete nc.slideSpeakerNotes
  }
  const interactions = transitionInteractions(context, node, nc, slide.transition, localIdCounter)
  if (interactions.length > 0) nc.prototypeInteractions = interactions
  else delete nc.prototypeInteractions
  // Animations live on the layers they move, so a copied slide or layer keeps them.
  const animations = animationRecords(context, node, localIdCounter)
  if (animations.length > 0) nc.objectAnimations = animations
  else delete nc.objectAnimations
}

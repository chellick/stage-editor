import { bytesToHex } from '@noble/hashes/utils.js'

import type { GUID } from '@open-pencil/kiwi/fig'
import type { AssetRef, NodeChange } from '@open-pencil/kiwi/fig/codec'
import { guidToString } from '@open-pencil/kiwi/fig/guid'
import { computeImageHash } from '@open-pencil/scene-graph/images'

import { forEachImageReference } from '../node-change/images'
import { isUnsupportedFigFragmentType } from '../node-classification'
import {
  materializeDocument,
  type AssemblyState,
  type DocumentAssemblyOptions
} from './materialize'
import { withoutHeldShaderDefinitions } from './shaders/definitions'

export interface FragmentOptions {
  /** A Slides host inserts entire slides in its filmstrip. Other hosts
   * keep importing just their contents as ordinary design layers. */
  preserveSlides?: boolean
  /** Only empty instances with no saved claims may lose an unavailable component. */
  missingComponent?: 'error' | 'detach-empty'
  /** Whether the destination already holds a shader's definition, which the fragment then leaves out. */
  holdsShader?: (asset: AssetRef) => boolean
}

/**
 * A fragment is read as a document is: the reader's diagnostic handlers decide whether a stale
 * record is skipped and reported or refuses the fragment, exactly as they do for a file.
 */
export interface FragmentMaterializationOptions
  extends FragmentOptions, Omit<DocumentAssemblyOptions, 'pageIds' | 'derivedBounds'> {}

export interface MaterializedFigFragment extends AssemblyState {
  rootIds: string[]
  dependencyPageIds: string[]
}

/** Interpret a partial document in isolation; retain internal resources separately from pasted roots. */
export function materializeFigFragment(
  source: readonly NodeChange[],
  blobs: Uint8Array[] = [],
  options: FragmentMaterializationOptions = {}
): MaterializedFigFragment {
  const changes = normalizeFigFragment(source, options)
  const result = materializeDocument(changes, blobs, { ...options, derivedBounds: true })
  // The blob index is optional. Validate each embedded image (including a
  // video's poster) by its native hash before any resolver is asked for it.
  if (blobs.length) {
    const checked = new Map<number, string>()
    forEachImageReference(changes, (image) => {
      const index = image.dataBlob
      if (index === undefined || !image.hash) return
      const hash = typeof image.hash === 'string' ? image.hash : bytesToHex(image.hash)
      const bytes = blobs[index]
      if (!bytes?.length || result.graph.images.has(hash)) return
      const verified = checked.get(index) ?? computeImageHash(bytes)
      checked.set(index, verified)
      if (verified === hash) result.graph.images.set(hash, bytes)
    })
  }
  const rootIds: string[] = []
  const dependencyPageIds: string[] = []
  for (const page of changes) {
    if (page.type !== 'CANVAS' || !page.guid) continue
    const id = result.sources.get(guidToString(page.guid))
    if (!id) continue
    if (page.internalOnly) dependencyPageIds.push(id)
    else for (const child of result.graph.getChildren(id)) rootIds.push(child.id)
  }
  return { ...result, rootIds, dependencyPageIds }
}

function indexFragment(changes: readonly NodeChange[]) {
  const ids = new Set<string>()
  const reserved = new Set<string>()
  const children = new Set<string>()
  for (const node of changes) {
    if (!node.guid) throw new Error('Clipboard fragment node has no GUID')
    const id = guidToString(node.guid)
    if (ids.has(id)) throw new Error(`Duplicate fragment source ${id}`)
    ids.add(id)
    reserved.add(id)
    if (node.parentIndex) {
      const parent = guidToString(node.parentIndex.guid)
      reserved.add(parent)
      children.add(parent)
    }
    if (node.symbolData?.symbolID) reserved.add(guidToString(node.symbolData.symbolID))
  }
  let localID = 0
  const allocate = (): GUID => {
    while (reserved.has(`0:${localID}`)) localID++
    const guid = { sessionID: 0, localID: localID++ }
    reserved.add(guidToString(guid))
    return guid
  }
  return { ids, children, allocate }
}

function normalizeMissingComponent(
  node: NodeChange,
  ids: Set<string>,
  children: Set<string>,
  options: FragmentOptions
): void {
  if (
    node.type !== 'INSTANCE' ||
    !node.symbolData ||
    ids.has(guidToString(node.symbolData.symbolID))
  )
    return
  const hasClaims =
    Object.keys(node.symbolData).some((key) => key !== 'symbolID') ||
    node.componentPropAssignments !== undefined ||
    node.derivedSymbolData
  if (
    options.missingComponent !== 'detach-empty' ||
    !node.guid ||
    children.has(guidToString(node.guid)) ||
    hasClaims
  ) {
    throw new Error(`Missing fragment component ${guidToString(node.symbolData.symbolID)}`)
  }
  node.type = 'FRAME'
  Reflect.deleteProperty(node, 'symbolData')
}

/** Normalize fragment containers only; semantics remain the document reader's responsibility. */
export function normalizeFigFragment(
  source: readonly NodeChange[],
  options: FragmentOptions = {}
): NodeChange[] {
  const cloned = source
    .filter(
      (node) =>
        (options.preserveSlides && node.type === 'SLIDE') ||
        !isUnsupportedFigFragmentType(node.type)
    )
    .map((node) => structuredClone(node))
  const changes = options.holdsShader
    ? withoutHeldShaderDefinitions(cloned, options.holdsShader)
    : cloned
  const { ids, children, allocate } = indexFragment(changes)
  const documents = changes.filter((node) => node.type === 'DOCUMENT')
  if (documents.length > 1) throw new Error('Multiple fragment documents')
  const documentGuid = documents[0]?.guid ?? allocate()
  if (!documents.length) changes.unshift({ type: 'DOCUMENT', guid: documentGuid })
  let fragmentPage: GUID | undefined
  for (const node of changes) {
    if (node.type === 'DOCUMENT') continue
    const parent = node.parentIndex?.guid
    if (node.type === 'CANVAS') {
      node.parentIndex = { guid: documentGuid, position: node.parentIndex?.position ?? '!' }
    } else if (
      !parent ||
      !ids.has(guidToString(parent)) ||
      guidToString(parent) === guidToString(documentGuid)
    ) {
      fragmentPage ??= allocate()
      node.parentIndex = { guid: fragmentPage, position: node.parentIndex?.position ?? '!' }
    }
    normalizeMissingComponent(node, ids, children, options)
  }
  if (fragmentPage)
    changes.push({
      type: 'CANVAS',
      guid: fragmentPage,
      name: 'Clipboard',
      parentIndex: { guid: documentGuid, position: '!' }
    })
  return changes
}

import { uniq } from 'es-toolkit'

import { parseFigmaClipboard } from '@open-pencil/fig/clipboard'
import { CommittedGraphEventError, type SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { attachedConnectors } from '@open-pencil/scene-graph/connectors'
import {
  getAxisAlignedBoundsInParent,
  getNodeLocalMatrix
} from '@open-pencil/scene-graph/coordinate'
import { keepUsedMainComponents, usedMainComponents } from '@open-pencil/scene-graph/instances'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'
import { missingLayerAssets } from '@open-pencil/scene-graph/transfer'
import type { AppliedBoundPaints } from '@open-pencil/scene-graph/variables'

import { prepareClipboardImport } from '#core/clipboard/fig-import'
import type { FigReaderDiagnostic } from '#core/kiwi/fig/session/options'
import { computeAllLayouts } from '#core/layout'

import { createClipboardAssetActions } from './clipboard/assets'
import { createClipboardCopyActions } from './clipboard/copy'
import type { ClipboardSnapshot } from './clipboard/copy'
import { importClipboardDependenciesWithUndo } from './clipboard/dependencies'
import { createClipboardExportActions } from './clipboard/export'
import { createClipboardFontActions } from './clipboard/fonts'
import { materializeTrees } from './clipboard/materialize'
import { replaceTargetsWithCreated, selectedReplacementTargets } from './clipboard/paste/replace'
import {
  cycleSafePasteTarget,
  livePastedComponent,
  requestedPasteTarget,
  resolvePasteTarget
} from './clipboard/paste/target'
import { createClipboardPlacementActions, type ClipboardPlacement } from './clipboard/placement'
import { createClipboardSketchActions } from './clipboard/sketch'
import type { ClipboardNodeTree } from './clipboard/snapshot'
import { createClipboardWebActions } from './clipboard/web'
import { acceptsChildren, prepareSlotEdits } from './components/slots'
import { recordEdit } from './history/edit'
import { collectSubtrees } from './history/subtree'
import { fitEnclosingGroupsWithUndo } from './structure/group/bounds'
import type { EditorContext } from './types'
import { pushCreatedSubtreesUndo } from './undo'

type PasteOptions = {
  /** Let the event handler use a supplied bitmap when a marked design is invalid. */
  requireDesignData?: boolean
  replaceSelection?: boolean
}

/** Whether a copy of the component under `parentId` is an instance of it: anywhere but a set. */
function copiesAsInstance(graph: SceneGraph, componentId: string, parentId: string): boolean {
  return (
    graph.getNode(componentId)?.type === 'COMPONENT' &&
    graph.getNode(parentId)?.type !== 'COMPONENT_SET'
  )
}

/**
 * A copy of the layer under the same parent, keeping its name as Figma does. A main component
 * outside a component set duplicates as an instance of itself.
 */
export function duplicateNode(
  ctx: Pick<EditorContext, 'graph'>,
  node: SceneNode,
  parentId: string,
  position: Vector
): SceneNode | null {
  if (copiesAsInstance(ctx.graph, node.id, parentId)) {
    return ctx.graph.createInstance(node.id, parentId, { name: node.name, ...position })
  }
  return ctx.graph.cloneTree(node.id, parentId, { name: node.name, ...position })
}

export function createClipboardActions(
  ctx: EditorContext,
  insertCopiedSlides: (create: (rowId: string) => string[]) => string[]
) {
  function duplicateSelected(selectedNodes: SceneNode[]) {
    // One undo step for the copies and any slot they claim.
    ctx.undo.runBatch('Duplicate', () => duplicateLayers(selectedNodes))
  }

  function duplicateLayers(selectedNodes: SceneNode[]) {
    const selectedSet = new Set(selectedNodes.map((n) => n.id))
    const stackIndex = (node: SceneNode) =>
      ctx.graph.getNode(node.parentId ?? ctx.state.currentPageId)?.childIds.indexOf(node.id) ?? -1
    // Copy in stacking order, not selection order, so the copies stack as their originals do.
    const topLevel = selectedNodes
      .filter((n) => !n.parentId || !selectedSet.has(n.parentId))
      .sort((a, b) => stackIndex(a) - stackIndex(b))
    const parents = topLevel.map((node) => node.parentId ?? ctx.state.currentPageId)
    if (!prepareSlotEdits(ctx, parents)) return
    recordEdit(ctx, { label: 'Duplicate', selection: 'restore' }, () =>
      duplicateInto(topLevel, parents)
    )
  }

  function duplicateInto(topLevel: readonly SceneNode[], parents: readonly string[]) {
    const newRootIds: string[] = []
    // The topmost layer each parent's copies came from.
    const topSource = new Map<string, number>()

    const placed: Rect[] = []
    for (const node of topLevel) {
      const parentId = node.parentId ?? ctx.state.currentPageId
      const position =
        topLevel.length === 1
          ? placementActions.duplicatePosition(node, placed)
          : { x: node.x, y: node.y }
      const sourceIndex = ctx.graph.getNode(parentId)?.childIds.indexOf(node.id) ?? -1
      const clone = duplicateNode(ctx, node, parentId, position)
      if (!clone) continue
      topSource.set(parentId, Math.max(topSource.get(parentId) ?? -1, sourceIndex))
      placed.push(getAxisAlignedBoundsInParent([clone], parentId, ctx.graph))
      newRootIds.push(clone.id)
    }

    // Figma stacks the copies directly above the topmost layer they copy, in their own order,
    // not on top of everything in the parent.
    const stacked = new Map<string, number>()
    const stacking = newRootIds.flatMap((id) => {
      const parentId = ctx.graph.getNode(id)?.parentId
      const top = parentId ? topSource.get(parentId) : undefined
      if (!parentId || top === undefined || top < 0) return []
      const offset = stacked.get(parentId) ?? 0
      stacked.set(parentId, offset + 1)
      return [{ id, parentId, index: top + 1 + offset }]
    })
    for (const { id, parentId, index } of stacking) ctx.graph.insertChildAt(id, parentId, index)
    if (newRootIds.length === 0) return
    // A copy joins its parent's flow and a hugging parent resizes.
    ctx.runLayoutForParents(parents)
    ctx.setSelectedIds(new Set(newRootIds))
  }

  /** Records layers already created as a paste of its own, selecting them. */
  function pushCreatedNodesUndo(created: string[], prevSelection: Set<string>, label = 'Paste') {
    pushCreatedSubtreesUndo(ctx, label, created, prevSelection)
  }

  async function pasteSnapshot(
    snapshot: ClipboardSnapshot,
    cursorPos?: Vector,
    options: PasteOptions = {}
  ) {
    // Copy properties writes layers for Paste properties only, as in Figma.
    if (snapshot.properties) return
    let created: string[] = []
    ctx.undo.runBatch('Paste', () => {
      const sameDocument = snapshot.sourceRootId === ctx.graph.rootId
      const dependencies = importClipboardDependenciesWithUndo(ctx, snapshot)
      created = pasteOpenPencilNodes(
        dependencies.nodes,
        snapshot.placement,
        snapshot.images,
        // Records from another document name its variables and modes, not the pasted ones.
        sameDocument ? snapshot.appliedBoundPaints : new Map(),
        dependencies.componentDependencies,
        cursorPos,
        options,
        sameDocument
      )
    })
    await fontActions.loadFontsForNodes(created)
  }

  /**
   * Paste a Figma clipboard payload. Returns the records it skipped, as opening the file would
   * have reported them (`readerDiagnostics`), so a partial paste can be told from a whole one.
   */
  async function pasteFromHTML(
    html: string,
    cursorPos?: Vector,
    options: PasteOptions = {}
  ): Promise<readonly FigReaderDiagnostic[]> {
    let diagnostics: readonly FigReaderDiagnostic[] = []
    const { graph, state } = ctx
    const { currentPageId, focusedSlideId } = state
    const figma = await parseFigmaClipboard(html)
    if (
      ctx.graph !== graph ||
      ctx.state.currentPageId !== currentPageId ||
      ctx.state.focusedSlideId !== focusedSlideId
    )
      return diagnostics
    if (!figma && options.requireDesignData) throw new TypeError('Invalid design clipboard data')
    if (figma?.assetType === 'STYLE_PROPERTIES') return diagnostics
    if (figma) {
      // One undo step for the paste and any slot it claims.
      const pasted = ctx.undo.runBatch('Paste', () => {
        const replacementTargets = options.replaceSelection ? selectedReplacementTargets(ctx) : []
        const pasteTarget = replacementTargets[0]?.parentId ?? resolvePasteTarget(ctx)
        const operation = prepareClipboardImport(
          figma.nodes,
          ctx.graph,
          pasteTarget,
          figma.blobs,
          0,
          0,
          ctx.state.documentKind === 'slides',
          figma.clips
        )
        diagnostics = operation.diagnostics
        const needsTarget = !operation.slideIds.length || operation.looseIds.length
        if (needsTarget && !prepareSlotEdits(ctx, [pasteTarget])) return null
        let deliveryError: CommittedGraphEventError | undefined
        function commit() {
          try {
            operation.commit()
          } catch (error) {
            if (!(error instanceof CommittedGraphEventError)) throw error
            deliveryError = error
          }
        }
        if (operation.slideIds.length) {
          insertCopiedSlides((rowId) => {
            operation.placeSlides(rowId)
            commit()
            if (operation.looseIds.length)
              placementActions.placeForeignPaste(operation.looseIds, pasteTarget, cursorPos)
            return operation.slideIds
          })
          return { created: operation.plan.rootIds, deliveryError }
        }
        const label = replacementTargets.length > 0 ? 'Paste to replace' : 'Paste'
        return recordEdit(ctx, { label, selection: 'restore' }, () => {
          commit()
          const created = operation.plan.rootIds
          if (created.length === 0) return null

          if (replacementTargets.length > 0) {
            // The clipboard holds each layer as drawn on its canvas, and the import keeps that as
            // the layer's transform in the target's frame: turn it back, as the in-app paste does.
            const copied = created.flatMap((id) => {
              const node = ctx.graph.getNode(id)
              return node ? [getNodeLocalMatrix(node)] : []
            })
            placementActions.keepCanvasTransforms(created, copied)
            replaceTargetsWithCreated(ctx, created, replacementTargets)
          } else {
            placementActions.placeForeignPaste(created, pasteTarget, cursorPos)
            computeAllLayouts(ctx.graph, ctx.state.currentPageId)
            ctx.setSelectedIds(new Set(created))
          }
          return { created, deliveryError }
        })
      })
      if (!pasted) return diagnostics
      const { created, deliveryError } = pasted

      if (deliveryError) throw deliveryError
      await Promise.all([
        hydrateFigmaClipboardImages(figma.meta.fileKey, created),
        fontActions.loadFontsForNodes(created)
      ])
      ctx.requestRender()
    }
    return diagnostics
  }

  function pasteOpenPencilNodes(
    nodes: Array<ClipboardNodeTree>,
    placement: ClipboardPlacement,
    images: Map<string, Uint8Array>,
    applied: AppliedBoundPaints,
    dependencies: Array<ClipboardNodeTree> = [],
    cursorPos?: Vector,
    options: PasteOptions = {},
    sameDocument = false
  ) {
    const replacementTargets = options.replaceSelection ? selectedReplacementTargets(ctx) : []
    for (const [hash, bytes] of images) ctx.graph.images.set(hash, bytes)

    const created: string[] = []
    const { createNodeTree, finish } = materializeTrees(ctx.graph, applied)
    if (ctx.state.documentKind === 'slides' && nodes.some((n) => n.type === 'SLIDE')) {
      const target = resolvePasteTarget(ctx)
      const loose: string[] = []
      if (nodes.some((n) => n.type !== 'SLIDE') && !prepareSlotEdits(ctx, [target])) return []
      const slides = insertCopiedSlides((rowId) => {
        for (const dependency of dependencies) createNodeTree(dependency, ctx.state.currentPageId)
        const added: string[] = []
        for (const node of nodes) {
          if (node.type === 'SLIDE') added.push(createNodeTree(node, rowId))
          else loose.push(createNodeTree(node, target))
        }
        finish()
        if (loose.length) placementActions.placeForeignPaste(loose, target, cursorPos)
        return added
      })
      return [...slides, ...loose]
    }

    const { requestedTarget, returningTo } = requestedPasteTarget(
      ctx,
      placement.sources.map((source) => source?.id ?? null),
      replacementTargets[0]?.parentId ?? null,
      !!cursorPos
    )
    // A main component of this document pastes as an instance of it, as it duplicates, so it
    // counts as a reference when the target is checked for cycles.
    const liveComponentIds = new Set(
      nodes.filter((node) => livePastedComponent(ctx.graph, node, sameDocument)).map(({ id }) => id)
    )
    const pasteTarget = cycleSafePasteTarget(
      ctx.graph,
      requestedTarget,
      [...nodes, ...dependencies],
      liveComponentIds
    )
    if (!prepareSlotEdits(ctx, [pasteTarget])) return created
    const label = replacementTargets.length > 0 ? 'Paste to replace' : 'Paste'
    return recordEdit(ctx, { label, selection: 'restore' }, () => {
      const dependencyRootIds: string[] = []
      for (const dependency of dependencies)
        dependencyRootIds.push(createNodeTree(dependency, ctx.state.currentPageId))
      for (const node of nodes) {
        // Figma shows the component as it is now, not as it was copied.
        const instance =
          liveComponentIds.has(node.id) && copiesAsInstance(ctx.graph, node.id, pasteTarget)
            ? ctx.graph.createInstance(node.id, pasteTarget)
            : null
        created.push(instance ? instance.id : createNodeTree(node, pasteTarget))
      }
      finish()
      if (created.length === 0) return created
      placementActions.keepCanvasTransforms(created, placement.transforms)

      if (replacementTargets.length > 0) {
        replaceTargetsWithCreated(ctx, created, replacementTargets)
        return created
      }

      if (cursorPos) placementActions.centerNodesAtCanvasPoint(created, cursorPos)
      else if (returningTo === pasteTarget) placementActions.placeReturned(created)
      else placementActions.placePasted(created, placement, pasteTarget, requestedTarget)
      computeAllLayouts(ctx.graph, ctx.state.currentPageId)
      ctx.setSelectedIds(new Set(created))
      return created
    })
  }

  function missingAssets(nodeIds: string[]) {
    return missingLayerAssets(ctx.graph, collectSubtrees(ctx.graph, nodeIds))
  }

  async function hydrateFigmaClipboardImages(fileKey: string, nodeIds: string[]) {
    const { images: hashes, clips } = missingAssets(nodeIds)
    if (!hashes.length && !clips.length) return
    const graph = ctx.graph
    const resolver = hashes.length ? ctx.resolveFigmaClipboardImages : undefined
    if (resolver) {
      try {
        const images = await resolver(fileKey, hashes)
        if (ctx.graph !== graph) return
        for (const hash of hashes) {
          const bytes = images.get(hash)
          if (bytes) graph.images.set(hash, bytes)
        }
      } catch (error) {
        console.warn('Failed to fetch Figma clipboard images', error)
      }
    }

    const remaining = resolver ? missingAssets(nodeIds) : { images: hashes, clips }
    const missing = remaining.images.length + remaining.clips.length
    if (missing > 0 && graph === ctx.graph) {
      ctx.emitEditorEvent('clipboard:images-missing', {
        total: hashes.length + clips.length,
        missing,
        ...(remaining.clips.length ? { clips: remaining.clips.length } : {}),
        fetchAttempted: Boolean(resolver)
      })
    }
  }

  function warnMissingImages(nodeIds: string[]) {
    const { images, clips } = missingAssets(nodeIds)
    return images.length + clips.length > 0
  }

  /**
   * Deletes layers with their children as one undo step, skipping locked ones and, as in Figma,
   * layers of an instance outside its slots. Deleted layers leave the selection, and undo
   * restores the selection from before.
   */
  function deleteNodes(nodeIds: Iterable<string>, nextSelection?: ReadonlySet<string>) {
    // One undo step for the delete and any slot it claims.
    ctx.undo.runBatch('Delete', () => deleteLayers(nodeIds, nextSelection))
  }

  /** Whether a delete removes this layer: one that is unlocked and may leave its parent. */
  function deletable(id: string): boolean {
    const node = ctx.graph.getNode(id)
    if (!node || node.locked) return false
    return acceptsChildren(ctx, node.parentId ?? ctx.state.currentPageId)
  }

  function deleteLayers(nodeIds: Iterable<string>, nextSelection?: ReadonlySet<string>) {
    const requested = [...nodeIds].filter(deletable)
    // Connectors go with a layer they attach to, as in FigJam; one that stays keeps them, as does
    // a main component the delete keeps for its instances.
    const used = new Set(usedMainComponents(ctx.graph, requested).map((node) => node.id))
    const attached = attachedConnectors(ctx.graph, requested, used).map((node) => node.id)
    const entries: Array<{ id: string; parentId: string }> = []
    for (const id of uniq([...requested, ...attached])) {
      const node = ctx.graph.getNode(id)
      if (!node || !deletable(id)) continue
      entries.push({ id, parentId: node.parentId ?? ctx.state.currentPageId })
    }
    if (entries.length === 0) return
    const parentIds = entries.map((entry) => entry.parentId)
    prepareSlotEdits(ctx, parentIds)

    const prevSelection = [...ctx.state.selectedIds]
    // What stays selected leaves out the deleted layers, those kept for instances among them.
    const deletedIds = new Set(entries.map((entry) => entry.id))
    const survivors = prevSelection.filter(
      (id) => !ctx.graph.closest(id, (node) => deletedIds.has(node.id))
    )
    const selectionAfter = recordEdit(ctx, { label: 'Delete', selection: 'restore' }, () => {
      // A main component that instances elsewhere still use moves to the internal page instead.
      const kept = keepUsedMainComponents(ctx.graph, [...deletedIds])
      for (const { id } of entries) if (!kept.has(id)) ctx.graph.deleteNode(id)
      ctx.runLayoutForParents(parentIds)
      const after = nextSelection ?? new Set(survivors.filter((id) => ctx.graph.getNode(id)))
      ctx.setSelectedIds(new Set(after))
      return after
    })
    // Groups shrink to the layers left in them, and one left empty goes, in the same undo step,
    // which `deleteNodes` batches.
    fitEnclosingGroupsWithUndo(ctx, parentIds)
    ctx.setSelectedIds(new Set(selectionAfter))
  }

  function deleteSelected() {
    deleteNodes(ctx.state.selectedIds, new Set())
  }

  const copyActions = createClipboardCopyActions(ctx)
  const exportActions = createClipboardExportActions(ctx)
  const fontActions = createClipboardFontActions(ctx)
  const assetActions = createClipboardAssetActions(ctx, pushCreatedNodesUndo)
  const placementActions = createClipboardPlacementActions(ctx)
  const webActions = createClipboardWebActions(ctx, {
    pushCreatedNodesUndo,
    loadFontsForNodes: fontActions.loadFontsForNodes
  })

  return {
    collectSubtrees,
    ...placementActions,
    ...fontActions,
    duplicateSelected,
    duplicateNode: (node: SceneNode, parentId: string, position: Vector) =>
      duplicateNode(ctx, node, parentId, position),
    ...copyActions,
    pasteSnapshot,
    pasteFromHTML,
    warnMissingImages,
    deleteNodes,
    deleteSelected,
    ...assetActions,
    ...webActions,
    ...createClipboardSketchActions(),
    ...exportActions
  }
}

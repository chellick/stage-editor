import { isEqual } from 'es-toolkit'

import type { SceneNode } from '@open-pencil/scene-graph'
import {
  createSlide,
  createSlideGrid,
  createSlideRow,
  defaultSlideSettings,
  slideGrid,
  renumberSlides,
  slideSettings,
  type SpeakerNotesFormat,
  type SlidePlacement
} from '@open-pencil/scene-graph/slides'
import { remapCopiedReferences } from '@open-pencil/scene-graph/transfer'

import { isEmptyDocumentChange, type DocumentChange } from '#core/editor/history/document-change'
import { recordEdit } from '#core/editor/history/edit'
import type { EditorContext } from '#core/editor/types'
import type { ViewportTransform } from '#core/geometry/types'

import { createSlideAnimateActions } from './animate'
import { applySlideLayout, type SlideLayout } from './layout'
import { createSlideSizeActions } from './size'

/** A section of the deck and its slides, in order. */
interface DeckSection {
  id: string
  slides: string[]
}

/**
 * Commands on a deck's slides. Each is one undo step that puts the deck's sections and slides back
 * in their order; a section never stays empty, as in Figma.
 */
export function createSlideActions(
  ctx: EditorContext,
  zoomToFit: () => void,
  restoreViewport: (camera: ViewportTransform) => void
) {
  function grid(): SceneNode | undefined {
    return slideGrid(ctx.graph, ctx.state.currentPageId)
  }

  function sections(): DeckSection[] {
    const holder = grid()
    if (!holder) return []
    return ctx.graph
      .getChildren(holder.id)
      .filter((row) => row.type === 'SLIDE_ROW')
      .map((row) => ({
        id: row.id,
        slides: ctx.graph
          .getChildren(row.id)
          .filter((node) => node.type === 'SLIDE')
          .map((slide) => slide.id)
      }))
  }

  function slideOrder(): string[] {
    return sections().flatMap((section) => section.slides)
  }

  function isSlide(id: string): boolean {
    return ctx.graph.getNode(id)?.type === 'SLIDE'
  }

  /** The named slides in the deck's order, whichever order they were picked in. */
  function inOrder(ids: Iterable<string>): string[] {
    const named = new Set(ids)
    return slideOrder().filter((id) => named.has(id))
  }

  /** Names slides by their numbers, as Figma does, on the page that holds `gridId`. */
  function renumber(gridId: string | undefined = grid()?.id): void {
    const pageId = gridId ? ctx.graph.getNode(gridId)?.parentId : undefined
    if (!gridId || !pageId) return
    renumberSlides(ctx.graph, pageId)
    ctx.runLayoutForNode(gridId)
    ctx.requestRender()
  }

  /** Puts `id` in `parentId` right after `anchor`, or first when there is none. */
  function placeAfter(id: string, parentId: string, anchor: string | undefined): void {
    const others = (ctx.graph.getNode(parentId)?.childIds ?? []).filter((child) => child !== id)
    ctx.graph.insertChildAt(id, parentId, anchor ? others.indexOf(anchor) + 1 : 0)
  }

  /**
   * Puts what an edit `touched` where `target` has it, dropping what `from` has beyond it. Each
   * touched section or slide goes after the nearest one before it in `target` that is in place;
   * nothing else moves, so slides a collaborator added or moved meanwhile stay where they are.
   */
  function arrange(
    gridId: string,
    from: readonly DeckSection[],
    target: readonly DeckSection[],
    touched: ReadonlySet<string>
  ): void {
    const holds = (parentId: string, id: string) => ctx.graph.getNode(id)?.parentId === parentId
    const keep = new Set(target.flatMap(({ id, slides }) => [id, ...slides]))
    for (const [index, section] of target.entries()) {
      if (touched.has(section.id) || !holds(gridId, section.id)) {
        const before = target.slice(0, index).findLast(({ id }) => holds(gridId, id))
        placeAfter(section.id, gridId, before?.id)
      }
      for (const [column, id] of section.slides.entries()) {
        if (!touched.has(id) && holds(section.id, id)) continue
        placeAfter(
          id,
          section.id,
          section.slides.slice(0, column).findLast((slide) => holds(section.id, slide))
        )
      }
    }
    for (const id of from.flatMap(({ slides }) => slides)) {
      if (!keep.has(id) && ctx.graph.getNode(id)) ctx.graph.deleteNode(id)
    }
    for (const { id } of from) {
      const row = ctx.graph.getNode(id)
      if (row && !keep.has(id) && row.childIds.length === 0) ctx.graph.deleteNode(id)
    }
    renumber(gridId)
  }

  /** Runs a change of the deck's order as one undo step, selecting `select`'s slides after it. */
  function editDeck(
    label: string,
    gridId: string,
    change: () => { target: DeckSection[]; select: readonly string[]; touched: readonly string[] },
    prior: DeckSection[] = sections()
  ): void {
    const focusBefore = ctx.state.focusedSlideId
    // Undo and redo come back to the view the edit was made in: Slide view, even after the edit
    // emptied the stage, or Grid view.
    const staged = focusBefore !== null
    // Undone or redone from another page, the deck changes there; what is shown stays put.
    const deckPage = ctx.graph.getNode(gridId)?.parentId
    if (!deckPage) return
    const selectedBefore = [...ctx.state.selectedIds]
    let stage: string | null = null
    const recorded: { change?: DocumentChange } = {}
    recordEdit(
      ctx,
      { label, push: false, onRecorded: (edited) => (recorded.change = edited) },
      () => {
        const { target, select, touched: slides } = change()
        const after = target.filter((section) => section.slides.length > 0)
        const changed = target.filter((section) => !prior.some(({ id }) => id === section.id))
        // The slides the edit adds, removes, or moves, and the sections it adds or empties.
        const touched = new Set([
          ...slides,
          ...changed.map(({ id }) => id),
          ...prior
            .filter(({ id }) => !after.some((section) => section.id === id))
            .map(({ id }) => id)
        ])
        arrange(gridId, [...prior, ...changed], after, touched)
        stage = staged ? (select.at(0) ?? null) : null
        if (ctx.state.currentPageId === deckPage) {
          ctx.setSelectedIds(new Set(select))
          ctx.state.enteredContainerId = null
        }
      }
    )
    const edited = recorded.change
    // A move that leaves the deck as it was leaves no step, not even one of the view.
    if (!edited || isEmptyDocumentChange(edited)) return
    showStage(deckPage, stage)
    // Undo takes changes back in reverse, so the stage before is shown once the deck is back.
    ctx.undo.push({
      label,
      changes: [
        { kind: 'slide-view', side: 'before', pageId: deckPage, stage: focusBefore },
        {
          kind: 'document',
          change: edited,
          selection: { before: selectedBefore, after: [...ctx.state.selectedIds] }
        },
        { kind: 'slide-view', side: 'after', pageId: deckPage, stage }
      ]
    })
  }

  /** Stages `id` on the deck's page, or shows the whole deck with null, when it is on screen. */
  function showStage(pageId: string, id: string | null): void {
    if (ctx.state.currentPageId !== pageId) return
    ctx.state.enteredContainerId = null
    // A slide someone else deleted since is not staged; the whole deck shows instead.
    const shown = id !== null && isSlide(id) ? id : null
    if (shown !== null || ctx.state.focusedSlideId !== null) setFocus(shown)
  }

  ctx.handleUndoChange('slide-view', (change, side) => {
    if (change.side !== side) return
    if (change.stage !== undefined) {
      // Slides added or moved by someone else since keep the deck's numbers in order.
      const deck = slideGrid(ctx.graph, change.pageId)
      if (deck) renumber(deck.id)
      showStage(change.pageId, change.stage)
    }
    const focused = ctx.state.focusedSlideId
    // A staged slide that changed size fills the stage again.
    if (change.refit && focused !== null && change.refit.includes(focused)) zoomToFit()
  })

  function setFocus(id: string | null): void {
    const { state } = ctx
    const { width, height } = ctx.getViewportSize()
    // Capture only when leaving the grid. Paging and zooming in Slide view
    // must not replace the camera to which the person will return.
    if (state.focusedSlideId === null && id !== null && width > 0 && height > 0) {
      const { zoom, panX, panY } = state
      state.slideGridViewport = { zoom, panX, panY, width, height }
    }
    state.focusedSlideId = id
    state.hoveredNodeId = null
    const saved = state.slideGridViewport
    if (id === null && saved) {
      // Preserve the same world point at the centre if the window was resized.
      restoreViewport({
        zoom: saved.zoom,
        panX: saved.panX + (width - saved.width) / 2,
        panY: saved.panY + (height - saved.height) / 2
      })
      return
    }
    zoomToFit()
  }

  /** The slide new ones follow: the last selected one, the one on the stage, or the deck's last. */
  function anchorSlide(): string | undefined {
    const focused = ctx.state.focusedSlideId
    return (
      inOrder(ctx.state.selectedIds).at(-1) ??
      (focused && isSlide(focused) ? focused : undefined) ??
      slideOrder().at(-1)
    )
  }

  function placed(
    target: DeckSection[],
    ids: readonly string[],
    placement: SlidePlacement,
    newSection: () => string
  ): DeckSection[] {
    const moving = new Set(ids)
    const rest = target.map(({ id, slides }) => ({
      id,
      slides: slides.filter((slide) => !moving.has(slide))
    }))
    if (placement.type === 'section') {
      const at = rest.findIndex(({ id }) => id === placement.before)
      rest.splice(at === -1 ? rest.length : at, 0, { id: newSection(), slides: [...ids] })
      return rest
    }
    const into = rest.find(({ slides }) => slides.includes(placement.slideId))
    if (!into) return target
    const at = into.slides.indexOf(placement.slideId) + (placement.side === 'after' ? 1 : 0)
    into.slides = [...into.slides.slice(0, at), ...ids, ...into.slides.slice(at)]
    return rest
  }

  /** The clipboard has already resolved its layers and dependencies. Commit them
   * into the deck transaction so that undo also puts the stage and sections back. */
  function insertCopiedSlides(create: (rowId: string) => string[]): string[] {
    const prior = sections()
    const anchor = anchorSlide()
    const holder = grid() ?? createSlideGrid(ctx.graph, ctx.state.currentPageId)
    let added: string[] = []
    editDeck(
      'Paste slides',
      holder.id,
      () => {
        const row = prior.find(({ slides }) => anchor !== undefined && slides.includes(anchor))
        const id = row?.id ?? createSlideRow(ctx.graph, holder.id).id
        added = create(id)
        const sections = row ? prior : [...prior, { id, slides: [] }]
        const target = sections.map((section) =>
          section.id === id
            ? { ...section, slides: withAfter(section.slides, anchor, added) }
            : section
        )
        return { target, select: added, touched: added }
      },
      prior
    )
    return added
  }

  /** Adds a blank slide, a layout, or a fresh copy of a slide from this deck after the anchor. */
  function addSlide(
    afterId: string | undefined = anchorSlide(),
    template?: SlideLayout | { slideId: string }
  ): string | null {
    const prior = sections()
    const source = template && 'slideId' in template ? template.slideId : undefined
    if (source !== undefined && !prior.some((row) => row.slides.includes(source))) return null
    const holder = grid() ?? createSlideGrid(ctx.graph, ctx.state.currentPageId)
    let added: string | null = null
    editDeck(
      'New slide',
      holder.id,
      () => {
        const row = prior.find(({ slides }) => afterId !== undefined && slides.includes(afterId))
        const after = afterId === undefined ? undefined : ctx.graph.getNode(afterId)
        const rowId = row?.id ?? createSlideRow(ctx.graph, holder.id).id
        // A template supplies its layers and styling, but never the speaker's notes or skip flag.
        const slide =
          source === undefined
            ? createSlide(ctx.graph, rowId)
            : ctx.graph.cloneTree(source, rowId, { slide: defaultSlideSettings(), locked: false })
        if (!slide) throw new Error('Slide template is no longer available')
        if (after && source === undefined) {
          ctx.graph.updateNode(slide.id, {
            ...(!template && ctx.drawingDefaults?.('SLIDE', after.id, 'after-slide')),
            width: after.width,
            height: after.height
          })
        }
        if (template && 'layers' in template) applySlideLayout(ctx.graph, slide, template)
        added = slide.id
        const target = row ? prior : [...prior, { id: rowId, slides: [] }]
        return {
          target: target.map((section) =>
            section.id === rowId
              ? { ...section, slides: withAfter(section.slides, afterId, [slide.id]) }
              : section
          ),
          select: [slide.id],
          touched: [slide.id]
        }
      },
      prior
    )
    return added
  }

  /** Insert a whole template sequence, still with a single undo and one arrangement pass. */
  function addSlideLayouts(layouts: readonly SlideLayout[], replaceBlank?: string): string[] {
    if (!layouts.length) return []
    const afterId = replaceBlank ?? anchorSlide()
    const prior = sections()
    const row = prior.find((r) => afterId !== undefined && r.slides.includes(afterId))
    const after = afterId ? ctx.graph.getNode(afterId) : undefined
    if (
      replaceBlank &&
      (!row ||
        !after ||
        after.type !== 'SLIDE' ||
        after.locked ||
        after.childIds.length ||
        after.fills.some((paint) => paint.type !== 'SOLID'))
    )
      return []
    const holder = grid() ?? createSlideGrid(ctx.graph, ctx.state.currentPageId)
    const inserted: string[] = []
    editDeck(
      'Insert slides',
      holder.id,
      () => {
        const rowId = row?.id ?? createSlideRow(ctx.graph, holder.id).id
        for (const [index, layout] of layouts.entries()) {
          const reuse = !!replaceBlank && index === 0 && after
          const slide = reuse || createSlide(ctx.graph, rowId)
          if (after && !reuse)
            ctx.graph.updateNode(slide.id, { width: after.width, height: after.height })
          applySlideLayout(ctx.graph, slide, layout)
          inserted.push(slide.id)
        }
        const target = row ? prior : [...prior, { id: rowId, slides: [] }]
        const fresh = replaceBlank ? inserted.slice(1) : inserted
        return {
          target: target.map((r) =>
            r.id === rowId ? { ...r, slides: withAfter(r.slides, afterId, fresh) } : r
          ),
          select: ctx.state.focusedSlideId ? inserted.slice(0, 1) : inserted,
          touched: inserted
        }
      },
      prior
    )
    return inserted
  }

  function fillBlankSlide(id: string, layout: SlideLayout): boolean {
    const slide = ctx.graph.getNode(id)
    if (
      slide?.type !== 'SLIDE' ||
      slide.locked ||
      slide.childIds.length > 0 ||
      slide.fills.some((fill) => fill.type !== 'SOLID') ||
      ctx.graph.pageOf(id) !== ctx.state.currentPageId
    )
      return false
    recordEdit(ctx, { label: 'Apply slide layout', selection: 'keep' }, () =>
      applySlideLayout(ctx.graph, slide, layout)
    )
    ctx.requestRender()
    return true
  }

  /** Copies slides, each right after the last of them, and shows the copies. */
  function duplicateSlides(ids: Iterable<string>): void {
    const sources = inOrder(ids)
    const last = sources.at(-1)
    const gridId = grid()?.id
    if (!last || !gridId) return
    const prior = sections()
    editDeck(
      'Duplicate slides',
      gridId,
      () => {
        const row = prior.find(({ slides }) => slides.includes(last))
        const links = new Map<string, string>()
        function mapCopy(id: string, copyId: string) {
          links.set(id, copyId)
          const original = ctx.graph.getNode(id)
          const copy = ctx.graph.getNode(copyId)
          original?.childIds.forEach((child, index) => {
            const target = copy?.childIds[index]
            if (target) mapCopy(child, target)
          })
        }
        const copies = row
          ? sources.flatMap((id) => {
              const clone = ctx.graph.cloneTree(id, row.id)
              if (!clone) return []
              mapCopy(id, clone.id)
              return [clone.id]
            })
          : []
        remapCopiedReferences(ctx.graph, links, { followTextLinks: true })
        return {
          target: prior.map((section) =>
            section === row
              ? { ...section, slides: withAfter(section.slides, last, copies) }
              : section
          ),
          select: copies,
          touched: copies
        }
      },
      prior
    )
  }

  /** Deletes slides and shows the one after them, or the one before at the end, as Figma does. */
  function deleteSlides(ids: Iterable<string>): void {
    const doomed = new Set(inOrder(ids).filter((id) => !ctx.graph.getNode(id)?.locked))
    const gridId = grid()?.id
    if (doomed.size === 0 || !gridId) return
    const order = slideOrder()
    const firstAt = order.findIndex((id) => doomed.has(id))
    const next =
      order.slice(firstAt).find((id) => !doomed.has(id)) ??
      order.slice(0, firstAt).findLast((id) => !doomed.has(id))
    editDeck('Delete slides', gridId, () => ({
      target: sections().map(({ id, slides }) => ({
        id,
        slides: slides.filter((slide) => !doomed.has(slide))
      })),
      select: next ? [next] : [],
      touched: [...doomed]
    }))
  }

  /** Moves slides, kept in the deck's order, to a place in it. */
  function moveSlides(ids: Iterable<string>, placement: SlidePlacement): void {
    const moving = inOrder(ids)
    const gridId = grid()?.id
    if (moving.length === 0 || !gridId) return
    // Dropped on one of themselves, they stay.
    if (placement.type === 'beside' && moving.includes(placement.slideId)) return
    const prior = sections()
    editDeck(
      'Move slides',
      gridId,
      () => ({
        target: placed(prior, moving, placement, () => createSlideRow(ctx.graph, gridId).id),
        select: moving,
        touched: moving
      }),
      prior
    )
  }

  /** Has presenting pass slides by, or show them again. */
  function setSlidesSkipped(ids: Iterable<string>, skipped: boolean): void {
    const before = inOrder(ids).flatMap((id) => {
      const node = ctx.graph.getNode(id)
      const settings = node && slideSettings(node)
      return settings && settings.skipped !== skipped ? [{ id, settings }] : []
    })
    if (before.length === 0) return
    const gridId = grid()?.id
    recordEdit(ctx, { label: skipped ? 'Skip slides' : 'Show slides', selection: 'keep' }, () => {
      for (const { id, settings } of before)
        ctx.graph.updateNode(id, { slide: { ...settings, skipped } })
      renumber(gridId)
    })
  }

  /** Set notes and any formatting as a single undo step. Omitting the third
   * argument preserves formatting for an unchanged plain text assignment. */
  function setSlideNotes(id: string, notes: string, format?: SpeakerNotesFormat | null): void {
    const node = ctx.graph.getNode(id)
    const settings = node && slideSettings(node)
    if (!settings) return
    if (
      settings.notes === notes &&
      (format === undefined || isEqual(settings.notesFormat, format ?? undefined))
    )
      return
    const slide = { ...settings, notes }
    if (format) slide.notesFormat = structuredClone(format)
    else delete slide.notesFormat
    recordEdit(ctx, { label: 'Edit notes', selection: 'keep' }, () =>
      ctx.graph.updateNode(id, { slide })
    )
  }

  /** Puts one slide on the stage, alone, or with null shows the whole deck. */
  function focusSlide(id: string | null): void {
    if (id !== null && !isSlide(id)) return
    if (id === ctx.state.focusedSlideId) return
    setFocus(id)
    ctx.state.enteredContainerId = null
    if (id === null) return
    // Layers of another slide leave the selection with the stage, so no key acts on what is hidden.
    const shown = [...ctx.state.selectedIds].filter(
      (selected) => isSlide(selected) || ctx.graph.isDescendant(selected, id)
    )
    if (shown.length !== ctx.state.selectedIds.size) ctx.setSelectedIds(new Set(shown))
  }

  /** Shows the slide `step` away from the one on the stage, stopping at the ends. */
  function focusAdjacentSlide(step: 1 | -1): void {
    const order = slideOrder()
    const index = ctx.state.focusedSlideId ? order.indexOf(ctx.state.focusedSlideId) : -1
    const next = index === -1 ? undefined : order.at(index + step)
    if (!next || index + step < 0) return
    focusSlide(next)
    ctx.setSelectedIds(new Set([next]))
  }

  // A slide another person removed leaves the stage to the one now nearest.
  ctx.onEditorEvent('node:deleted', (id) => {
    if (id !== ctx.state.focusedSlideId) return
    queueMicrotask(() => {
      if (ctx.state.focusedSlideId === id && !ctx.graph.getNode(id)) {
        setFocus(slideOrder().at(0) ?? null)
      }
    })
  })
  // A deck opens on its first slide, as Figma's does; a page without slides shows whole.
  // A page read from a file may get its layers only when shown, so it is looked at again then.
  let awaitingLayers = false
  const openOnFirstSlide = () => {
    ctx.state.slideGridViewport = null
    ctx.state.focusedSlideId = slideOrder().at(0) ?? null
    awaitingLayers = ctx.state.focusedSlideId === null
    if (awaitingLayers) return
    const { width, height } = ctx.getViewportSize()
    // A canvas not yet measured is fitted by its host once it has a size.
    if (width > 0 && height > 0) zoomToFit()
  }
  ctx.onEditorEvent('graph:replaced', openOnFirstSlide)
  ctx.onEditorEvent('page:changed', openOnFirstSlide)
  ctx.onEditorEvent('page:shown', () => {
    if (awaitingLayers) openOnFirstSlide()
  })
  // A new editor's canvas has no size of its own yet, so its host fits the slide once shown.
  ctx.state.focusedSlideId = slideOrder().at(0) ?? null

  return {
    ...createSlideSizeActions(ctx, zoomToFit),
    ...createSlideAnimateActions(ctx),
    insertCopiedSlides,
    addSlide,
    addSlideLayouts,
    fillBlankSlide,
    duplicateSlides,
    deleteSlides,
    moveSlides,
    setSlidesSkipped,
    setSlideNotes,
    focusSlide,
    focusAdjacentSlide
  }
}

function withAfter(
  slides: readonly string[],
  afterId: string | undefined,
  added: readonly string[]
): string[] {
  const index = afterId === undefined ? -1 : slides.indexOf(afterId)
  return index === -1
    ? [...slides, ...added]
    : [...slides.slice(0, index + 1), ...added, ...slides.slice(index + 1)]
}

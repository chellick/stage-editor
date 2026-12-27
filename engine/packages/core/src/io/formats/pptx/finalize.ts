import { unzipSync, zipSync } from 'fflate'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { SkiaRenderer } from '#core/canvas'
import { exportBudget } from '#core/io/export-session'

import { setChartOptions } from './chart-format'
import { additionalRelationships, embedPicture } from './embedded'
import { nativePaint, paintBackground } from './gradients'
import { assignMorphNames, morphPairs, motionGroups } from './groups'
import { writeLayerLink } from './links'
import { noteWriter } from './notes'
import { attr, bytes, child, children, find, relPath, xml } from './opc'
import { textParagraphs } from './paragraphs'
import type { PowerPointSlide } from './pictures'
import { setTableOptions } from './tables'
import { timeline, type Entry } from './timeline'
import { vectorShape } from './vector'

/** PptxGenJS draws native shapes, runs, tables, posters and notes. Patch the generated
 * package once so all the slides in a deck can refer to a single copy of each movie. */
export async function finishPresentation(
  data: Uint8Array,
  graph: SceneGraph,
  pages: PowerPointSlide[],
  renderer?: SkiaRenderer,
  includeNotes = true
) {
  const files = unzipSync(data)
  const contentTypes = xml(files['[Content_Types].xml'])
  const writeNotes = noteWriter(files, contentTypes, includeNotes)
  const destinations = new Map(pages.map((page, index) => [page.root.id, index + 1]))
  const pairs = morphPairs(graph, pages)
  const posters = new Map<Uint8Array, string>()
  let previous: SceneNode | undefined
  const checkpoint = exportBudget()
  for (const [index, page] of pages.entries()) {
    await checkpoint()
    const rootNode = graph.getNode(page.root.id) ?? page.root
    const file = 'ppt/slides/slide' + String(index + 1) + '.xml'
    const relFile = relPath(file)
    const rels = xml(files[relFile])
    writeNotes(rels, index, rootNode.slide)
    const doc = { posters, files, contentTypes, rels, nextId: additionalRelationships(rels) }
    const root = xml(files[file])
    paintBackground(root, rootNode)
    const entries: Entry[] = []
    for (const shape of children(child(child(root, 'cSld'), 'spTree'))) {
      const nv = find(shape, 'cNvPr')
      if (!nv) continue
      const object = page.objects.get(attr(nv, 'name'))
      if (!object) continue
      const { picture } = object
      const node = object.outline ? object.node : (graph.getNode(object.node.id) ?? object.node)
      nv.setAttribute('name', node.name)
      entries.push({ node, shape, nv, id: attr(nv, 'id'), clip: picture?.clip?.media })
      vectorShape(shape, node, object.outline)
      textParagraphs(shape, node, page.pxPerInch ?? 96)
      nativePaint(shape, node, object.opacity, renderer)
      if (shape.localName === 'graphicFrame') {
        setTableOptions(shape, node)
        setChartOptions(files, rels, shape, node)
      }
      if (picture) embedPicture(doc, shape, picture, node.type === 'SLIDE')
    }
    motionGroups(graph, page, root, entries)
    for (const { node, nv } of entries.filter((e) => !e.shape || !page.groups.has(e.node.id)))
      if (nv) writeLayerLink(doc, graph, destinations, node, nv)
    timeline(
      root,
      graph,
      rootNode,
      previous,
      entries,
      (graph.getNode(pages[0].root.id) ?? pages[0].root).width
    )
    assignMorphNames(entries, pairs, root)
    if (!rootNode.slide?.skipped) previous = rootNode
    files[file] = bytes(root)
    files[relFile] = bytes(rels)
  }
  files['[Content_Types].xml'] = bytes(contentTypes)
  return zipSync(files, { level: 0 })
}

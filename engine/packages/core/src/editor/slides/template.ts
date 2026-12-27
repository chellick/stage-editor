import type {SceneGraph,SceneNode} from '@open-pencil/scene-graph'
import {internalCanvas} from '@open-pencil/scene-graph/shared-styles'
import {defaultSlideSettings} from '@open-pencil/scene-graph/slides'
import type {LibraryReuse} from '@open-pencil/scene-graph/transfer'

import {importClipboardDependencies} from '#core/editor/clipboard/dependencies'
import {materializeTrees} from '#core/editor/clipboard/materialize'
import {captureClipboardSnapshot,type ClipboardSnapshot} from '#core/editor/clipboard/snapshot'

export type SlideTemplateSnapshot=ClipboardSnapshot
export type TemplateBindings=Partial<Omit<LibraryReuse,'local'>>

/** An editable transfer that survives a closed source document, without speaker notes. */
export function captureSlideTemplate(graph:SceneGraph,slide:SceneNode):SlideTemplateSnapshot{
  if(slide.type!=='SLIDE')throw new Error('Expected a slide')
  const snapshot=captureClipboardSnapshot(graph,[slide])
  const root=snapshot.nodes[0]
  root.slide=defaultSlideSettings()
  root.locked=false
  snapshot.sourceRootId='template:'+crypto.randomUUID()
  return snapshot
}

/** Resolve dependencies inside the host's single Insert Slides edit. The slide shell and
 * its position, notes and next-slide transition belong to the receiving presentation. */
export function applySlideTemplate(graph:SceneGraph,slide:SceneNode,snapshot:SlideTemplateSnapshot,bindings?:TemplateBindings){
  if(slide.type!=='SLIDE'||slide.childIds.length||snapshot.nodes.length!==1||snapshot.nodes[0]?.type!=='SLIDE'){
    throw new Error('Expected one slide and an empty destination')
  }
  const page=graph.pageOf(slide.id)
  if(!page)throw new Error('Missing slide page')
  const {nodes,componentDependencies}=importClipboardDependencies(
    {graph,state:{currentPageId:snapshot.styleDefinitions.length?internalCanvas(graph).id:page}},snapshot,bindings)
  const {createNodeTree,copiedIds,finish}=materializeTrees(graph,snapshot.appliedBoundPaints)
  const root=nodes[0]
  for(const [hash,bytes] of snapshot.images){
    if(!graph.images.has(hash))graph.images.set(hash,bytes)
  }
  graph.updateNode(slide.id,{
    width:root.width,height:root.height,fills:root.fills,strokes:root.strokes,effects:root.effects,
    fillStyleId:root.fillStyleId,strokeStyleId:root.strokeStyleId,effectStyleId:root.effectStyleId,
    boundVariables:root.boundVariables,variableModes:root.variableModes,clipsContent:root.clipsContent,
    layoutGrids:root.layoutGrids,pluginData:root.pluginData
  })
  copiedIds.set(root.id,slide.id)
  for(const dependency of componentDependencies)createNodeTree(dependency,internalCanvas(graph).id)
  for(const node of root.children??[])createNodeTree(node,slide.id)
  finish(true)
  return copiedIds
}

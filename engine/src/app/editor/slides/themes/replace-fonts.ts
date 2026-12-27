import {isChartMark,isTableCell} from '@open-pencil/core/io'
import {layoutAuthoredNodes} from '@open-pencil/core/layout'
import {documentFontStatus,fontGlyphCoverageSync,fontManager,nearestFamilyFace} from '@open-pencil/core/text'
import type {SceneNode} from '@open-pencil/scene-graph'
import {faceLoadKey} from '@open-pencil/scene-graph/font-style'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {messageStores} from '@open-pencil/vue/i18n'
import type {EditorStore} from '@/app/editor/active-store'
import {loadFont} from '@/app/editor/fonts'
import {canEditMedia,mediaSlide} from '@/app/editor/slides/media/actions'
import {readPart,partInfo} from './index'

export const scopes=['every','slide','selection'] as const
export type FontScope=typeof scopes[number]
type Spot={id:string;slide:string;position:number;locked:boolean;text:string}
export type FontUsage={family:string;spots:Spot[];editable:Spot[];names:Set<string>;missing:boolean;slides:Set<number>}
type Face={fontFamily:string;fontWeight:number;italic:boolean;fontStyle:string|null}
type Pair={from:string;to:string}
type Change={id:string;patch:Partial<SceneNode>}
const labels=()=>messageStores.replaceFonts.get()
export function fontUsage(store:EditorStore,scope:FontScope):FontUsage[]{
 const graph=store.graph
 const active=mediaSlide(store)
 const deck=slideRows(graph,store.state.currentPageId).flat()
 const targets=store.state.selectedIds
 const textLayers=new Map<string,Spot>()
 for(const [index,s] of deck.entries()){
   if(scope==='slide'&&s.id!==active?.id)continue
   function visit(node:SceneNode,inScope:boolean,protectedLayer:boolean){
     const isSelected=inScope||targets.has(node.id)
     const locked=protectedLayer||node.locked||node.internalOnly||node.type==='INSTANCE'
     if(isSelected&&node.type==='TEXT'&&node.text.trim()){
       textLayers.set(node.id,{id:node.id,slide:s.id,position:index+1,locked:locked||isChartMark(node)||isTableCell(node),text:node.text.trim().slice(0,170)})
     }
     for(const child of graph.getChildren(node.id))visit(child,isSelected,locked)
   }
   visit(s,scope!=='selection',false)
 }
 const status=documentFontStatus(graph,[...textLayers.keys()])
 const families=new Map<string,FontUsage>()
 const visited=new Map<string,Set<string>>()
 for(const face of status.faces){
   const cur=families.get(face.family)??{family:face.family,spots:[],editable:[],names:new Set<string>(),missing:false,slides:new Set<number>()} as FontUsage
   const ids=visited.get(face.family)??new Set<string>()
   cur.names.add(face.name)
   if(face.status!=='available')cur.missing=true
   for(const id of face.nodeIds){
      const layer=textLayers.get(id)
      if(!layer||ids.has(id))continue
      ids.add(id)
      cur.slides.add(layer.position)
      cur.spots.push(layer)
      if(!layer.locked)cur.editable.push(layer)
   }
   families.set(face.family,cur)
   visited.set(face.family,ids)
 }
 return [...families.values()].sort((a,b)=>Number(b.missing)-Number(a.missing)||b.spots.length-a.spots.length||a.family.localeCompare(b.family))
}

function unbind(source:Record<string,string>|undefined){
 const keep={...source}
 for(const field of ['fontFamily','fontStyle','fontWeight','italic'])delete keep[field]
 return keep
}

export type FontPlan={from:string;to:string;changes:Change[];pairs:Pair[];absent:string[];page:string;revision:number;graph:EditorStore['graph']}
export async function planFonts(store:EditorStore,usage:FontUsage,family:string,signal:AbortSignal):Promise<FontPlan>{
 const {graph,state}=store
 const page=state.currentPageId,revision=state.sceneVersion
 const faces=await fontManager.familyFaces(family)
 const map=new Map<string,Face>()
 const byStyle=new Map<string,Set<string>>()
 const pairs=new Map<string,Pair>()
 const changes:Change[]=[]
 function resolve(weight:number,italic:boolean,text:string){
   const old=faceLoadKey(weight,italic)
   const best=faces?nearestFamilyFace(faces,weight,italic):null
   const next=best?.weight??weight
   const slope=best?.italic??italic
   const key=faceLoadKey(next,slope)
   const chars=byStyle.get(key)??new Set<string>()
   for(const c of text)if(c.trim()&&chars.size<4096)chars.add(c)
   byStyle.set(key,chars)
   pairs.set(old,{from:old,to:key})
   if(!map.has(key)){
     const own=fontManager.ownFaceName(family,key)
     map.set(key,{fontFamily:own?.family??family,fontStyle:own?.style??null,fontWeight:next,italic:slope})
   }
   return map.get(key)
 }
 for(const spot of usage.editable){
   const n=graph.getNode(spot.id)
   if(!canEditMedia(store,n)||n.type!=='TEXT')continue
   const base=n.fontFamily===usage.family
   const patch:Partial<SceneNode>={}
   if(base){
      let start=0,chars=''
      for(const run of n.styleRuns){
        if(!run.style.fontFamily||run.style.fontFamily===usage.family)continue
        chars+=n.text.slice(start,run.start)
        start=run.start+run.length
      }
      const edited=resolve(n.fontWeight,n.italic,chars+n.text.slice(start))
      const part=readPart(n)
      Object.assign(patch,edited,{fontVariations:[],textStyleId:null,boundVariables:unbind(n.boundVariables)})
      if(part?.text)patch.pluginData=partInfo({...part,text:undefined},n)
   }
   if(n.styleRuns.length){
     const updated=n.styleRuns.map(run=>{
       const style=run.style
       if((style.fontFamily??n.fontFamily)!==usage.family)return run
       const next=resolve(style.fontWeight??n.fontWeight,style.italic??n.italic,n.text.slice(run.start,run.start+run.length))
       return {...run,style:{...style,...next,fontVariations:[],textStyleId:null,boundVariables:unbind(style.boundVariables)}}
     })
     if(updated.some((run,i)=>run!==n.styleRuns[i]))patch.styleRuns=updated
   }
   if(Object.keys(patch).length)changes.push({id:n.id,patch})
 }
 const missing=new Set<string>()
 await Promise.all([...byStyle].map(async([key,chars])=>{
   const data=await loadFont(family,key,[...chars].join(''),signal)
   signal.throwIfAborted()
   if(!data&&!fontManager.isStyleLoaded(family,key))throw Error(labels().loadError)
   for(const c of chars){
      if(missing.size>=40)break
      if(fontGlyphCoverageSync(family,key,c)==='missing')missing.add(c)
   }
 }))
 if(graph!==store.graph||page!==state.currentPageId||revision!==state.sceneVersion)throw Error(labels().stale)
 return {changes,pairs:[...pairs.values()],from:usage.family,to:family,absent:[...missing],page,revision,graph}
}

export function changeFonts(store:EditorStore,plan:FontPlan){
 const {graph,state}=store
 if(!plan.changes.length||graph!==plan.graph||state.sceneVersion!==plan.revision||state.currentPageId!==plan.page||
    plan.changes.some(c=>!canEditMedia(store,graph.getNode(c.id))))throw Error(labels().stale)
 const ids=plan.changes.map(c=>c.id)
 store.recordEdit({label:labels().heading,selection:'keep',ownStep:true},()=>{
    for(const entry of plan.changes)graph.updateNode(entry.id,entry.patch)
    layoutAuthoredNodes(graph,ids)
 })
 store.renderer?.invalidateNodesForFonts(graph,ids)
 store.requestRender()
}

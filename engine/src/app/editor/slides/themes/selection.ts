import type {Editor} from '@open-pencil/core'
import type {Fill,SceneGraph,SceneNode} from '@open-pencil/scene-graph'
import {colorToFill,colorToSRGBHex} from '@open-pencil/scene-graph/color'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import {partInfo, readPart, slideTheme} from './index'

type Kind='fills'|'strokes'
type Usage={id:string;kind:Kind;index:number;run?:number}
export type SwatchGroup={id:string;name:string;hex:string;opacity:number;variable?:string;uses:Usage[]}

// The same colour can represent several independent swatches. Keep a variable
// separate from unbound paint, even if the two happen to have identical RGBA.
export function slideColors(graph:SceneGraph,rootId:string){
  const found = new Map<string,SwatchGroup>()
  function visit(id:string){
    const n=graph.getNode(id)
    if(!n||n.locked||id!==rootId&&(!n.visible||n.internalOnly))return
    if(id===rootId&&n.type==='SLIDE'&&!n.childIds.length)return
    function add(kind:Kind,index:number,fill:Fill,variable?:string,run?:number){
      if(!fill.visible||fill.type!=='SOLID')return
      const resolved=variable?graph.resolveColorVariableForNode(id,variable):undefined
      const color=resolved??fill.color
      const hex=colorToSRGBHex(color,graph.documentColorSpace).toUpperCase()
      const opacity=resolved?.a??color.a*fill.opacity
      const colorId=variable?'ref:'+variable+':'+hex+':'+opacity:hex+':'+Math.round(opacity*1000)
      let group=found.get(colorId)
      if(!group){
        const name=variable?graph.variables.get(variable)?.name:undefined
        group={id:colorId,hex,opacity,name:name??hex.slice(1),variable,uses:[]}
        found.set(colorId,group)
      }
      group.uses.push({id,kind,index,run})
    }
    for(const kind of ['fills','strokes'] as const)n[kind].forEach((paint,i)=>add(kind,i,paint,n.boundVariables[kind+'/'+i+'/color']))
    if(n.type==='TEXT')n.styleRuns.forEach(({style},j)=>style.fills?.forEach((p,i)=>add('fills',i,p,style.boundVariables?.['fills/'+i+'/color'],j)))
    if(n.type!=='INSTANCE')n.childIds.forEach(visit)
  }
  visit(rootId)
  return [...found.values()].sort((a,b)=>Number(!!b.variable)-Number(!!a.variable)||b.uses.length-a.uses.length||a.hex.localeCompare(b.hex))
}

export function selectSwatch(editor:Editor,rootId:string,group:string){
  const current=slideColors(editor.graph,rootId).find(c=>c.id===group)
  if(!current)return
  const ids=new Set<string>()
  for(const entry of current.uses){
    const node=editor.graph.getNode(entry.id)
    if(node&&node.type!=='SLIDE'&&canEditMedia(editor,node))ids.add(node.id)
  }
  if(ids.size)editor.select([...ids])
}
export function replaceSwatch(editor:Editor,rootId:string,group:string,hex:string,opacity:number,key:string|undefined,label:string){
  const graph=editor.graph
  const root=graph.getNode(rootId)
  const slide=graph.closest(rootId,node=>node.type==='SLIDE')
  if(!canEditMedia(editor,root)||!slide||!canEditMedia(editor,slide))return
  const current=slideColors(graph,rootId).find(c=>c.id===group)
  if(!current)return
  const replacement=key?slideTheme(graph,slide).paints.find(p=>p.id===key):undefined
  const ref=replacement?.ref
  const patches = new Map<string, Partial<SceneNode>>()
  for(const {id,index,kind,run} of current.uses){
    const node=graph.getNode(id)
    if(!canEditMedia(editor,node))continue
    const patch=patches.get(id)??{}
    const path=kind+'/'+index+'/color'
    const bindings=(bound?:Record<string,string>)=>{
      const next={...bound}
      if(ref)next[path]=ref
      else delete next[path]
      return next
    }
    const resolved=ref?graph.resolveColorVariableForNode(id,ref):undefined
    const color=resolved?{...resolved,a:1}:colorToFill(hex,graph.documentColorSpace).color
    function paint<T extends Fill>(fills:T[]){
      const next=[...fills]
      next[index]={...next[index],color,opacity:resolved?.a??opacity}
      return next
    }
    if(run!==undefined){
      const runs=patch.styleRuns??[...node.styleRuns]
      const style=runs[run].style
      if(!style.fills)continue
      runs[run]={...runs[run],style:{...style,fillStyleId:null,fills:paint(style.fills),boundVariables:bindings(style.boundVariables)}}
      patch.styleRuns=runs
    }else{
      patch.boundVariables=bindings(patch.boundVariables??node.boundVariables)
      if(kind==='fills'){
        patch.fills=paint(patch.fills??node.fills)
        patch.fillStyleId=null
        if(index===0)patch.pluginData=partInfo({...readPart(node),color:key,detached:!key},node)
      }else{
        patch.strokes=paint(patch.strokes??node.strokes)
        patch.strokeStyleId=null
      }
    }
    patches.set(id,patch)
  }
  if(!patches.size)return
  editor.recordEdit({label,selection:'keep',ownStep:true},()=>{
    for(const [id,changes] of patches)graph.updateNode(id,changes)
  })
  editor.requestRender()
}

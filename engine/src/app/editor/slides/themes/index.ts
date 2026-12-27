import * as v from 'valibot'

import {resolveEditorProfile,type Editor} from '@open-pencil/core'
import {readChart,renderChart,readTable,renderTable} from '@open-pencil/core/io'
import {layoutAuthoredNodes} from '@open-pencil/core/layout'
import {FigmaVariablesAPI} from '@open-pencil/core/figma-api'
import type {SceneGraph,SceneNode} from '@open-pencil/scene-graph'
import {colorToFill,colorToSRGBHex} from '@open-pencil/scene-graph/color'
import {standardStyleName} from '@open-pencil/scene-graph/font-style'
import {createDefaultSourceMetadata} from '@open-pencil/scene-graph/node-defaults'
import {internalCanvas,newSharedStyleId,sharedStylePatch} from '@open-pencil/scene-graph/shared-styles'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {messageStores} from '@open-pencil/vue/i18n'
import {loadFont} from '@/app/editor/fonts'
import {readField,withField} from '@/app/editor/slides/metadata'
import {basicThemes,palette,paintWith,preset,textWith,templateStyle,type DeckTheme,type TextPreset} from './presets'

const THEME='theme-v1'
const BINDING='theme-part-v1'
const OWNER='theme-style-owner-v1'
const styleOwner=v.tuple([v.string(),v.string()])
const FILL='fills/0/color'
const partSchema=v.object({detached:v.optional(v.boolean()),color:v.optional(v.string()),text:v.optional(v.string()),scale:v.optional(v.number()),placeholder:v.optional(v.boolean())})
export type PartStyle=v.InferOutput<typeof partSchema>

export function readPart(node:SceneNode){return readField(node,BINDING,partSchema)}
export function partInfo(meta:PartStyle,node:Pick<SceneNode,'pluginData'>={pluginData:[]}){
  return withField(node,BINDING,meta)
}
export function readTheme(node:SceneNode){return readField(node,THEME,templateStyle)}
export function setThemeData(graph:SceneGraph,node:SceneNode,theme:DeckTheme){
  graph.updateNode(node.id,{pluginData:withField(node,THEME,theme)})
}
export function slideTheme(graph:SceneGraph,node?:SceneNode):DeckTheme {
  if(!node)return preset('local')
  const theme=readTheme(node)
  if(theme)return refreshTheme(graph,theme)
  const fill=node.fills[0]
  if(fill?.type==='SOLID'){
    const hex=colorToSRGBHex(fill.color,graph.documentColorSpace).toUpperCase()
    if(hex===palette(preset('dark'),'paper'))return preset('dark')
    if(hex===palette(preset('contrast'),'paper'))return preset('contrast')
  }
  return preset('local')
}
export function deckThemes(editor:Editor){
  const found=new Map<string,DeckTheme>()
  for(const s of slideRows(editor.graph,editor.state.currentPageId).flat()){
    const theme=readTheme(s)
    if(theme&&!found.has(theme.id))found.set(theme.id,refreshTheme(editor.graph,theme))
  }
  return found
}
export function textAttributes(text:TextPreset,scale=1):Partial<SceneNode> {
  return {
    fontFamily:text.family,fontWeight:text.weight,fontStyle:null,
    italic:text.italic,fontSize:text.size*scale,
    lineHeight:text.autoLine?null:{unit:'PERCENT',value:text.line},letterSpacing:{unit:'PERCENT',value:text.tracking},
    textStyleId:Math.abs(scale-1)<.0001?text.ref??null:null
  }
}
function refreshTheme(graph:SceneGraph,theme:DeckTheme):DeckTheme{
  // A .deck serializes a local style's temporary S: key as a document-local node ID.
  // Relink through the embedded owner before the first edit, including unreferenced styles.
  let definitions:SceneNode[]|undefined
  function definition(style:TextPreset){
    if(!style.ref)return undefined
    const exact=graph.getSharedStyleNode(style.ref,'TEXT')
    if(exact)return exact
    definitions??=Array.from(graph.getAllNodes()).filter(n=>n.sharedStyleType==='TEXT'&&n.source.id)
    const tagged=definitions.find(n=>{
      const owner=readField(n,OWNER,styleOwner)
      return owner&&owner[0]===theme.id&&owner[1]===style.id
    })
    if(tagged)return tagged
    const sameName=definitions.filter(n=>n.name===theme.name+' / '+style.name)
    return sameName.length===1?sameName[0]:undefined
  }
  return {...theme,paints:theme.paints.map(p=>{
    const ref=p.ref&&graph.variables.get(p.ref)
    if(!ref||ref.type!=='COLOR'||ref.collectionId!==theme.collection)return p
    const color=graph.resolveVariable(ref.id)
    if(!color||typeof color!=='object'||!('r' in color))return p
    return {...p,name:ref.name,alpha:color.a,hex:colorToSRGBHex(color,graph.documentColorSpace).toUpperCase()}
  }),styles:theme.styles.map(style=>{
    const source=definition(style)
    if(!source)return style
    return {...style,ref:source.source.id??style.ref,name:source.name.split('/').at(-1)?.trim()||style.name,
      family:source.fontFamily,size:source.fontSize,weight:source.fontWeight,italic:source.italic,
      autoLine:source.lineHeight==null,line:source.lineHeight?.unit==='PERCENT'?source.lineHeight.value:style.line,
      tracking:source.letterSpacing.unit==='PERCENT'?source.letterSpacing.value:style.tracking}
  })}
}
/** Create real local styles and variables. Layer overrides that have detached a
 * style or changed the paint stay independent when another slide edits it. */
export function installTheme(graph:SceneGraph,source:DeckTheme,update=false):DeckTheme{
  const theme=v.parse(templateStyle,source)
  const api=new FigmaVariablesAPI(graph)
  const collection=(theme.collection&&api.getVariableCollectionById(theme.collection))||api.createVariableCollection(theme.name)
  theme.collection=collection.id
  if(update&&collection.name!==theme.name)collection.name=theme.name
  const used=new Set<string>()
  for(const p of theme.paints){
    const ref=p.ref&&api.getVariableById(p.ref)
    const exists=ref&&ref.variableCollectionId===collection.id&&ref.resolvedType==='COLOR'
    let name=p.name.trim().replace(/[{}.$]/g,' ')||p.id
    if(used.has(name))name+=' '+(used.size+1)
    used.add(name)
    const variable=exists?ref:api.createVariable(name,collection,'COLOR')
    if(!exists||update){
      if(variable.name!==name)variable.name=name
      if(!exists)variable.scopes=['ALL_FILLS','STROKE_COLOR']
      const value={...colorToFill(p.hex,graph.documentColorSpace).color,a:p.alpha??1}
      const current=graph.resolveVariable(variable.id)
      if(!current||typeof current!=='object'||!('r' in current)||Math.abs(current.a-value.a)>.0001||colorToSRGBHex(current,graph.documentColorSpace).toUpperCase()!==p.hex.toUpperCase()){
        variable.setValueForMode(collection.defaultModeId,value)
      }
    }
    p.ref=variable.id
  }
  for(const style of theme.styles){
    const existing=style.ref&&graph.getSharedStyleNode(style.ref,'TEXT')
    const name=theme.name+' / '+style.name
    const styleFields={...textAttributes(style),textStyleId:null}
    if(!existing){
      const id=newSharedStyleId()
      graph.createNode('TEXT',internalCanvas(graph).id,{...styleFields,name,sharedStyleType:'TEXT',internalOnly:true,
        source:{...createDefaultSourceMetadata(),id},pluginData:withField({pluginData:[]},OWNER,[theme.id,style.id]),effects:[],layoutGrids:[]})
      style.ref=id
    }else if(update){
      graph.updateNode(existing.id,{...styleFields,name})
    }
  }
  return theme
}
export async function prepareTheme(theme:DeckTheme){
  const requests=new Map<string,Promise<ArrayBuffer|null>>()
  for(const style of theme.styles){
    const name=standardStyleName(style.weight,style.italic)
    const key=style.family+'|'+name
    if(!requests.has(key))requests.set(key,loadFont(style.family,name))
  }
  await Promise.all(requests.values())
}
export function linkedPaint(graph:SceneGraph,theme:DeckTheme,key:string):Pick<SceneNode,'fills'|'boundVariables'>{
  const p=paintWith(theme,key)
  return {fills:[{...colorToFill(p.hex,graph.documentColorSpace),opacity:p.alpha??1}],boundVariables:p.ref?{[FILL]:p.ref}:{}}
}
function linkedColor(graph:SceneGraph,node:SceneNode,old:DeckTheme,part:PartStyle,next:DeckTheme){
  const fill=node.fills[0]
  if(!fill||fill.type!=='SOLID'||!fill.visible||node.fillStyleId)return undefined
  const link=node.boundVariables[FILL]
  if(link)return old.paints.find(c=>c.ref===link)?.id
  if(part.detached)return undefined
  const hex=colorToSRGBHex(fill.color,graph.documentColorSpace).toUpperCase()
  if(part.color)return palette(old,part.color).toUpperCase()===hex?part.color:undefined
  if(node.type==='SLIDE'){
    if(palette(old,'paper').toUpperCase()===hex)return 'paper'
    // Imported black slides have no style binding and fall back to Local's white
    // paper. When the user explicitly picks a neutral theme, invert paper and ink together.
    if(old.id==='local'&&!old.collection&&hex==='#000000'&&basicThemes.some(theme=>theme.id===next.id))return 'paper'
    return undefined
  }
  if(node.type==='TEXT'&&(hex==='#000000'||hex==='#FFFFFF'||hex==='#17171C'))return 'ink'
  return old.paints.find(c=>c.hex===hex)?.id
}
export function matchesPreset(node:SceneNode,style:TextPreset,scale=1){
  return Math.abs(node.fontSize-style.size*scale)<.01&&node.fontFamily===style.family&&node.fontWeight===style.weight&&node.italic===style.italic&&
    (style.autoLine?node.lineHeight==null:node.lineHeight?.unit==='PERCENT'&&Math.abs(node.lineHeight.value-style.line)<.01)&&node.letterSpacing.unit==='PERCENT'&&Math.abs(node.letterSpacing.value-style.tracking)<.01
}
function changeLayer(graph:SceneGraph,node:SceneNode,old:DeckTheme,next:DeckTheme,switching:boolean,reflow:string[]){
  if(node.locked||node.type==='INSTANCE'||node.type==='COMPONENT')return
  const part=readPart(node)??{}
  const tint=linkedColor(graph,node,old,part,next)
  const fields:Partial<SceneNode>={}
  if(tint){
    const color=paintWith(next,tint)
    const fill=node.fills[0]
    const hex=colorToSRGBHex(fill.color,graph.documentColorSpace).toUpperCase()
    const previousAlpha=paintWith(old,tint).alpha??1
    const alpha=color.alpha??1
    const opacity=Math.abs(fill.opacity-previousAlpha)<.0001?alpha:fill.opacity
    if(color.hex.toUpperCase()!==hex||color.ref!==node.boundVariables[FILL]||opacity!==fill.opacity){
      fields.fills=[{...fill,opacity,color:colorToFill(color.hex,graph.documentColorSpace).color},...node.fills.slice(1)]
      const bound={...node.boundVariables}
      if(color.ref)bound[FILL]=color.ref
      else delete bound[FILL]
      fields.boundVariables=bound
    }
  }
  if(node.type==='TEXT'){
    const active=node.textStyleId?old.styles.find(s=>s.ref===node.textStyleId):undefined
    const scale=part.scale??1
    const tracking=part.text?textWith(old,part.text):undefined
    if(active){
      const match=next.styles.find(s=>s.id===active.id)
      if(!match)fields.textStyleId=null
      else if(switching||match.size!==active.size||match.family!==active.family||match.italic!==active.italic||
        match.weight!==active.weight||!!match.autoLine!==!!active.autoLine||match.line!==active.line||match.tracking!==active.tracking){
        Object.assign(fields,textAttributes(match,scale))
      }
    }else if(tracking&&!node.textStyleId&&matchesPreset(node,tracking,scale)&&(!tracking.ref||Math.abs(scale-1)>.0001)){
      const match=next.styles.find(s=>s.id===tracking.id)
      if(match)Object.assign(fields,textAttributes(match,scale))
    }
  }
  if(node.type==='TEXT'&&fields.fontSize!==undefined)reflow.push(node.id)
  if(Object.keys(fields).length)graph.updateNode(node.id,fields)
  if(node.type==='FRAME'&&node.pluginData.length){
    const chart=readChart(node)
    const table=readTable(node)
    const resample=(color:string)=>{
      const part=old.paints.find(item=>item.hex.toUpperCase()===color.toUpperCase())
      const updated=part&&next.paints.find(candidate=>candidate.id===part.id)
      return updated?.hex??color
    }
    if(chart&&(switching||palette(old,'paper')!==palette(next,'paper')||chart.series.some(s=>resample(s.color)!==s.color))){
      renderChart(graph,node,{...chart,series:chart.series.map(s=>({...s,color:resample(s.color)}))})
    }
    if(table&&resample(table.color)!==table.color)renderTable(graph,node,{...table,color:resample(table.color)})
  }
  for(const child of graph.getChildren(node.id))changeLayer(graph,child,old,next,switching,reflow)
}
export type Scope='current'|'linked'|'all'|'selection'
export function applyTheme(editor:Editor,slideId:string,theme:DeckTheme,scope:Scope) {
  const {graph,state}=editor
  const slide=graph.getNode(slideId)
  const profile=resolveEditorProfile(state)
  if(!slide||slide.locked||!profile.edits||profile.layerEdits!=='all'||slide.type!=='SLIDE')return
  const all=slideRows(graph,state.currentPageId).flat()
  if(!all.some(s=>s.id===slideId))return
  const prior=slideTheme(graph,slide)
  const rows=all.filter(node=>!node.locked&&(node.id===slideId||scope==='all'||
    (scope==='linked'&&(readTheme(node)?.id??slideTheme(graph,node).id)===prior.id)||(scope==='selection'&&state.selectedIds.has(node.id))))
  const existing=deckThemes(editor).get(theme.id)
  const next=scope==='linked'?theme:existing??theme
  const seen=new Map([[prior.id,prior]])
  const old=rows.map(node=>{
    const data=readTheme(node)
    if(!data)return slideTheme(graph,node)
    const value=seen.get(data.id)
    if(value&&value.collection===data.collection&&value.revision===data.revision)return value
    const resolved=slideTheme(graph,node)
    seen.set(data.id,resolved)
    return resolved
  })
  editor.recordEdit({label:messageStores.slides.get().templateStyle,selection:'keep',ownStep:true},()=>{
    const active=installTheme(graph,next,scope==='linked')
    const reflow:string[]=[]
    for(const [index,node] of rows.entries()){
      changeLayer(graph,node,old[index],active,active.id!==old[index].id,reflow)
      setThemeData(graph,node,active)
    }
    if(reflow.length)layoutAuthoredNodes(graph,reflow)
  })
  editor.requestRender()
}
export const recentTextStyle=new WeakMap<SceneGraph,{theme:string;style:TextPreset}>()
export function textPresetChanges(graph:SceneGraph,target:SceneNode,text:TextPreset) {
  const style=text.ref&&graph.getSharedStyleNode(text.ref,'TEXT')
  if(text.ref&&style)return sharedStylePatch(graph,'text',target,text.ref,style)
  // Hover must not install a theme. An unlinked preset carries only character attributes.
  const attrs=textAttributes(text)
  delete attrs.textStyleId
  return attrs
}
export function applyTextPreset(editor:Editor,nodeId:string,key:string){
  const graph=editor.graph
  const target=graph.getNode(nodeId)
  const slide=graph.closest(nodeId,n=>n.type==='SLIDE')
  if(!target||target.type!=='TEXT'||target.locked||!slide||slide.locked)return
  editor.recordEdit({label:messageStores.slides.get().templateStyle,selection:'keep',ownStep:true},()=>{
    const source=slideTheme(graph,slide)
    const theme=installTheme(graph,deckThemes(editor).get(source.id)??source)
    setThemeData(graph,slide,theme)
    const part=readPart(target)??{}
    const text=textWith(theme,key)
    recentTextStyle.set(graph,{theme:theme.id,style:text})
    const update=textPresetChanges(graph,target,text)
    if(editor.state.editingTextId===target.id&&editor.textEditor?.getSelectionRange()){
      editor.updateNodeWithUndo(target.id,update,messageStores.slides.get().templateStyle)
    }else{
      editor.updateNode(target.id,{...editor.layerChanges(target.id,update),pluginData:partInfo({...part,text:key,scale:1},target)})
    }
  })
  editor.requestRender()
}

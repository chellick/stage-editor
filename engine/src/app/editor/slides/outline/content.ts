import type {Editor} from '@open-pencil/core'
import type {SceneNode} from '@open-pencil/scene-graph'
import {slideRows,slideSettings} from '@open-pencil/scene-graph/slides'
import {mediaSlide} from '@/app/editor/slides/media/actions'
import {insertTemplates} from '@/app/editor/slides/templates/instantiate'
import {prepareTheme} from '@/app/editor/slides/themes'
import type {DeckTheme} from '@/app/editor/slides/themes/presets'
import {planDesign} from './design'
import {card,linesOf,maxCards,type PlanSlide} from './parse'

export type SourceKind='selection'|'slide'|'deck'
export type TextTarget={id:string;page:string;value:string}
function capture(editor:Editor,nodes:SceneNode[]){
  const seen=new Set<string>()
  const rows:string[]=[]
  function visit(n:SceneNode){
    if(seen.has(n.id)||!n.visible&&n.type!=='SLIDE')return
    seen.add(n.id)
    if(n.type==='TEXT'&&n.text.trim())rows.push(n.text.trim())
    else for(const child of editor.graph.getChildren(n.id))visit(child)
  }
  for(const node of nodes)visit(node)
  return rows.join('\n')
}

export function textTarget(editor:Editor):TextTarget|undefined{
  const [node,...others]=editor.getSelectedNodes()
  if(!node||node.type!=='TEXT'||others.length||!node.text||editor.graph.closest(node.id,n=>n.locked))return
  return {id:node.id,page:editor.state.currentPageId,value:node.text}
}
export function readText(editor:Editor,from:SourceKind):string{
  if(from==='deck')return slideRows(editor.graph,editor.state.currentPageId).flat().filter(n=>n.visible)
    .map(n=>capture(editor,[n])).filter(Boolean).join('\n\n')
  if(from==='slide'){
    const slide=mediaSlide(editor)
    return slide?capture(editor,[slide]):''
  }
  return capture(editor,editor.getSelectedNodes())
}
export function applyText(editor:Editor,original:TextTarget,next:string){
  const node=editor.graph.getNode(original.id)
  if(editor.state.presentation||!node||node.type!=='TEXT'||!next.trim()||editor.graph.closest(node.id,n=>n.locked)||
    original.page!==editor.state.currentPageId||original.value!==node.text)return false
  if(node.text===next)return true
  const n=editor.replaceTextMatches([{
    kind:'text',nodeId:node.id,pageId:original.page,text:original.value,field:'text',start:0,end:original.value.length
  }],next,{keepCase:false})
  editor.requestRender()
  return n===1
}
export function textTooLong(item:PlanSlide){
  const lines=linesOf(item.body)
  return lines.length>5||item.title.length>140||item.body.length>710||lines.some(s=>s.length>350)
}
export function subdivide(item:PlanSlide){
  const pages:PlanSlide[]=[]
  const push=(text:string)=>{
    const last=pages.at(-1)
    if(!last||last.body.length+text.length>530||linesOf(last.body).length>=4)
      pages.push(card(item.title.slice(0,138),text,pages.length?'':item.notes,'auto'))
    else last.body+=(last.body?'\n':'')+text
  }
  const lines=item.title.length>140?[item.title,...linesOf(item.body)]:linesOf(item.body)
  for(const line of lines){
    let rest=line
    while(rest.length>310){
      const offset=rest.lastIndexOf(' ',310)
      const stop=offset<90?310:offset
      push(rest.slice(0,stop))
      rest=rest.slice(stop).trimStart()
    }
    if(rest)push(rest)
  }
  return pages.length?pages:[item]
}
export async function insertPlan(editor:Editor,cards:PlanSlide[],theme:DeckTheme,stillCurrent?:()=>boolean){
  const graph=editor.graph
  const page=editor.state.currentPageId
  const own=mediaSlide(editor)
  if(!cards.length||cards.length>maxCards||!own||own.locked||cards.some(textTooLong))return false
  await prepareTheme(theme)
  if(graph!==editor.graph||page!==editor.state.currentPageId||mediaSlide(editor)?.id!==own.id||editor.state.presentation)return false
  const designs=cards.map((item,i)=>planDesign(item,i,cards.length,theme))
  const blank=!own.childIds.length&&!slideSettings(own)?.notes&&own.fills.every(fill=>fill.type==='SOLID')?own.id:undefined
  return await insertTemplates(editor,designs,theme,blank,stillCurrent)
}

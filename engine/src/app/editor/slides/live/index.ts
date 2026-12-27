import * as v from 'valibot'
import {shallowReactive} from 'vue'

import type { Editor } from '@open-pencil/core'
import type {SceneGraph,SceneNode} from '@open-pencil/scene-graph'
import {colorToFill} from '@open-pencil/scene-graph/color'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {messageStores} from '@open-pencil/vue/i18n'

import {canEditMedia,mediaSlide} from '@/app/editor/slides/media/actions'
import {containsField,readField,withField} from '@/app/editor/slides/metadata'

export const LIVE_KINDS=['poll','stamps','alignment','prototype'] as const
export const liveSchema = v.object({
  kind:v.picklist(LIVE_KINDS),
  question:v.pipe(v.string(),v.maxLength(260)),
  choices:v.pipe(v.array(v.pipe(v.string(),v.maxLength(180))),v.maxLength(24)),
  visible:v.boolean()
})
export type LiveData = v.InferOutput<typeof liveSchema>
export type LiveKind=LiveData['kind']
const field='live-v1'
export const isInteraction=(node:SceneNode)=>node.type==='FRAME'&&containsField(node,field)
export const readInteraction=(node:SceneNode)=>isInteraction(node)?readField(node,field,liveSchema):null

export function initialInteraction(kind:LiveKind,editor:Editor):LiveData {
  const t=messageStores.live.get()
  const labels=[1,2,3].map(n=>t.option+' '+n)
  const slides=slideRows(editor.graph,editor.state.currentPageId).flat()
  const other=slides.filter(s=>s.id!==mediaSlide(editor)?.id).map(s=>s.id).slice(0,8)
  const defaults={
    poll:{question:t.defaultQuestion,choices:labels},
    stamps:{question:t.react,choices:['♥','★','✓','?','!']},
    alignment:{question:t.agreeQuestion,choices:['1','2','3','4','5']},
    prototype:{question:t.prototype,choices:other}
  }
  return {kind,visible:true,...defaults[kind]}
}
export function selectedInteraction(editor:Editor) {
  const [id,...rest]=editor.state.selectedIds
  if(!id||rest.length)return null
  const node=editor.graph.closest(id,isInteraction)
  const data=node&&readInteraction(node)
  return node&&data?{node,data}:null
}
export function interactionSize(data:LiveData) {
  return {width:920,height:data.kind==='poll'?165+104*data.choices.length:data.kind==='prototype'?594:328}
}
/** All distances are in design pixels. A custom frame adds equal margins on
 * opposite sides, without changing the aspect ratio of any of its contents. */
export function interactionLayout(data:LiveData,box:Pick<SceneNode,'width'|'height'>) {
  const size=interactionSize(data)
  const fit=Math.min(box.width/size.width,box.height/size.height)
  const scale=fit>0?fit:1
  const width=box.width/scale,height=box.height/scale
  const x=(width-size.width)/2,y=(height-size.height)/2
  return {scale,width,height,x,y,padding:`${24+y}px ${36+x}px`}
}
export function questionSize(value:string){return value.length>115?17:value.length>80?22:value.length>43?27:36}
export function choiceSize(value:string,short:boolean){
  return short?(value.length>2?28:46):value.length>78?19:value.length>43?23:28
}
export const LIVE_COLORS=['#6348E8','#E46138','#0F9B8B','#CC4278','#3951CF','#C07900','#38525B','#539337']

/** Draw static editable layers too, so printing or opening a copy elsewhere shows the question. */
function content(graph:SceneGraph,node:SceneNode,data:LiveData){
  const {scale,x:left,y:top}=interactionLayout(data,node)
  const t=messageStores.live.get()
  function layer(type:'TEXT'|'RECTANGLE'|'ELLIPSE',text:string,x:number,y:number,width:number,height:number,color:string,font=30,weight=500,center=false) {
    graph.createNode(type,node.id,{
      name:text||'Control',pluginData:withField({pluginData:[]},'live-content',true),locked:true,x:(left+x)*scale,y:(top+y)*scale,width:width*scale,height:height*scale,
      fills:[colorToFill(color,graph.documentColorSpace)],cornerRadius:type==='RECTANGLE'?14*scale:0,
      ...(type==='TEXT'?{text,fontFamily:'Inter',fontSize:font*scale,fontWeight:weight,
        textAlignVertical:'CENTER' as const,textAlignHorizontal:center?'CENTER' as const:'LEFT' as const,textAutoResize:'NONE' as const}: {})
    })
  }
  layer('TEXT',t[data.kind].toUpperCase(),36,24,848,28,'#6B63AD',19,600)
  layer('TEXT',data.question,36,52,848,76,'#181821',questionSize(data.question),600)
  if(data.kind==='prototype') {
    layer('RECTANGLE','',36,142,848,404,'#F1F1F3')
    layer('TEXT',t.step,36,142,848,404,'#6D6D7A',32,500,true)
    return
  }
  data.choices.forEach((value,i)=>{
    const col = data.kind!=='poll'
    const step = 860/Math.max(1,data.choices.length)
    const x = col?36+step*i:36,y=144+104*(col?0:i)
    const width=col?step-12:848,height=col?102:88
    layer('RECTANGLE','',x,y,width,height,'#F2F1F8')
    if(!col)layer('ELLIPSE','',x+20,y+30,28,28,LIVE_COLORS[i%8])
    layer('TEXT',value,x+(col?0:64),y,width-(col?0:84),height,col?LIVE_COLORS[i%8]:'#181821',choiceSize(value,col),500,col)
  })
  if(data.kind==='alignment'){
    layer('TEXT',t.disagree,38,264,392,30,'#686877',22)
    layer('TEXT',t.agree,703,264,174,30,'#686877',22,500,true)
  }
}
/** Build live controls without starting their own transaction (layout generators and plug-ins). */
export function createInteraction(graph:SceneGraph,slide:SceneNode,data:LiveData,rect?:Partial<Pick<SceneNode,'x'|'y'|'width'|'height'>>){
  const size=interactionSize(data)
  const scale=Math.min(1,slide.width*.82/size.width,slide.height*.82/size.height)
  const width=rect?.width??scale*size.width,height=rect?.height??scale*size.height
  const root=graph.createNode('FRAME',slide.id,{
    name:messageStores.live.get()[data.kind],x:rect?.x??(slide.width-width)/2,y:rect?.y??(slide.height-height)/2,width,height,
    cornerRadius:32*Math.min(width/size.width,height/size.height),clipsContent:true,
    fills:[colorToFill('#FFFFFF',graph.documentColorSpace)],pluginData:withField({pluginData:[]},field,data)
  })
  content(graph,root,data)
  return root
}
export function setInteraction(editor:Editor,data:LiveData,target?:string) {
  const {graph}=editor
  const node=target?graph.getNode(target):undefined
  const slide=mediaSlide(editor)
  if(!canEditMedia(editor,slide)||node?.locked||(target&&!node))return
  const checked=v.safeParse(liveSchema,data)
  if(!checked.success)return
  const size=interactionSize(data)
  const scale=Math.min(1,slide.width*.82/size.width,slide.height*.82/size.height)
  const width=scale*size.width,height=scale*size.height
  const name=messageStores.live.get()[data.kind]
  editor.recordEdit({label:name,selection:'restore',ownStep:true},()=>{
    const root=node??graph.createNode('FRAME',slide.id,{
      name,x:(slide.width-width)/2,y:(slide.height-height)/2,width,height,cornerRadius:32*scale,clipsContent:true,
      fills:[colorToFill('#FFFFFF',graph.documentColorSpace)]
    })
    const old=readInteraction(root)
    if(node&&old&&old.kind==='poll'&&data.choices.length!==old.choices.length){
      const desired=node.height*size.height/interactionSize(old).height
      const next=Math.min(slide.height*.92,desired)
      graph.updateNode(root.id,{height:next,y:Math.max(0,Math.min(slide.height-next,node.y+(node.height-next)/2))})
    }
    for(const child of graph.getChildren(root.id)){
      if(containsField(child,'live-content'))graph.deleteNode(child.id)
    }
    graph.updateNode(root.id,{pluginData:withField(root,field,checked.output)})
    content(graph,graph.getNode(root.id)??root,checked.output)
    editor.setTool('SELECT')
    editor.select([root.id])
    if(!old||old.question!==data.question||old.choices.join('\n')!==data.choices.join('\n'))resetInteraction(graph,root.id)
    else if(old.visible!==data.visible)revealResults(graph,root.id,data.visible)
  })
  editor.requestRender()
}

export type LiveResult={choices:Record<string,number>; counts:number[]; revealed?:boolean}
const responses = new WeakMap<SceneGraph,Map<string,LiveResult>>()
export function interactions(graph:SceneGraph) {
  let records=responses.get(graph)
  if(!records){records=shallowReactive(new Map<string,LiveResult>());responses.set(graph,records)}
  return records
}
export function resetInteraction(graph:SceneGraph,id:string){interactions(graph).delete(id)}
export function revealResults(graph:SceneGraph,id:string,revealed:boolean){
  const records=interactions(graph)
  const record=records.get(id)??{choices:{},counts:[]}
  records.set(id,{...record,revealed})
}
export function vote(graph:SceneGraph,id:string,index:number,voter='mac') {
  const node=graph.getNode(id), data=node&&readInteraction(node)
  if(!data||data.kind==='prototype'||!Number.isInteger(index)||index<0||index>=data.choices.length)return false
  const records=interactions(graph)
  const old=records.get(id)
  const choices={...old?.choices}
  const counts=data.choices.map((_,i)=>old?.counts[i]??0)
  const value=choices[voter]
  if(data.kind!=='stamps' && Number.isInteger(value) && value>=0 && value<counts.length)counts[value]=Math.max(0,counts[value]-1)
  if(data.kind!=='stamps' && value===index)delete choices[voter]
  else {choices[voter]=index;counts[index]++}
  records.set(id,{choices,counts,revealed:old?.revealed})
  return true
}

import * as v from 'valibot'
import {screenToWorld} from '@open-pencil/core/geometry'
import type {Vector} from '@open-pencil/scene-graph/primitives'
import {messageStores} from '@open-pencil/vue/i18n'
import type {EditorStore} from '@/app/editor/active-store'
import {mediaSlide,canEditMedia} from '@/app/editor/slides/media/actions'

export const dropTypes=['image/svg+xml','image/png','image/jpeg','image/webp','image/gif']
export type DropRequest={
 files:File[]
 point?:Vector
 items?:{type:string;data:string}[]
 metadata?:unknown
 fromPanel?:boolean
}
const x=v.pipe(v.number(),v.finite(),v.minValue(-25000),v.maxValue(25000))
const declaration=v.object({
 clientX:x,clientY:x,
 files:v.optional(v.pipe(v.array(v.instance(File)),v.maxLength(8))),
 items:v.optional(v.pipe(v.array(v.object({type:v.pipe(v.string(),v.maxLength(128)),data:v.pipe(v.string(),v.maxLength(65536))})),v.maxLength(16))),
 dropMetadata:v.optional(v.unknown())
})

/** The pluginDrop API expresses client coordinates in the parent window. */
export function panelDrop(request:unknown):DropRequest|undefined{
  const result=v.safeParse(declaration,request)
  if(!result.success)return
  const {clientX,clientY,files,items,dropMetadata}=result.output
  let metadata:unknown
  if(dropMetadata!==undefined){
    const encoded=JSON.stringify(dropMetadata)
    if(!encoded||encoded.length>65536)return
    metadata=v.parse(v.pipe(v.string(),v.parseJson()),encoded)
  }
  return {files:files??[],items,metadata,point:{x:clientX,y:clientY},fromPanel:true}
}

export async function collectDrop(store:EditorStore,input:DropRequest,design:boolean){
  const messages=messageStores.plugins.get()
  const {files,point}=input
  if(files.length>8||files.some(file=>!dropTypes.includes(file.type))||files.reduce((n,f)=>n+f.size,0)>4_000_000)throw Error(messages.dropLarge)
  const canvas=document.querySelector('[data-test-id="canvas-element"]:not([hidden])')
  const rect=canvas?.getBoundingClientRect()
  if(point&&(!rect||point.x<rect.left||point.y<rect.top||point.x>rect.right||point.y>rect.bottom))return
  const focus=store.state.focusedSlideId
  const at=rect&&point?screenToWorld(store.state,{x:point.x-rect.x,y:point.y-rect.y}):undefined
  const target=mediaSlide(store,at)
  if(!canEditMedia(store,target))return
  const origin=store.graph.getAbsolutePosition(target.id)
  const x=at?at.x-origin.x:target.width/2
  const y=at?at.y-origin.y:target.height/2
  if(x<0||y<0||x>target.width||y>target.height)throw Error(messages.dropMissing)
  const bytes=await Promise.all(files.map(async file=>({name:file.name.slice(0,512),type:file.type,bytes:new Uint8Array(await file.arrayBuffer())})))
  if(store.graph.getNode(target.id)!==target||focus!==store.state.focusedSlideId)return
  const world={x:origin.x+x,y:origin.y+y}
  return {payload:{
    x,y,absoluteX:design?x:world.x,absoluteY:design?y:world.y,files:bytes,items:input.items??[],slide:target.id,dropMetadata:input.metadata
  },world}
}

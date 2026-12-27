import type { Fill, SceneNode } from '@open-pencil/scene-graph'
import { imageSize } from '@open-pencil/scene-graph/images'
import { readMediaAppearance,withMediaAppearance,type MediaAppearance } from '@open-pencil/scene-graph/slides'
import { messageStores } from '@open-pencil/vue/i18n'
import type { EditorStore } from '@/app/editor/active-store'
import {canEditMedia} from './actions'
import { cover, zoomFor, zoomCrop, type Crop } from './crop'

export const adjustments = ['exposure','contrast','saturation','temperature','tint','highlights','shadows'] as const
export type Adjustment = typeof adjustments[number]
export const looks = {
 normal:{},
 warm:{temperature:.29,tint:.06,highlights:.08,saturation:.04},
 cool:{temperature:-.28,tint:.03,saturation:-.03},
 mono:{saturation:-1,contrast:.14},
 vivid:{contrast:.18,saturation:.32,shadows:.15},
 faded:{contrast:-.19,saturation:-.32,exposure:.07}
} satisfies Record<string,NonNullable<Fill['filters']>>
export function visibleMedia(node: Pick<SceneNode,'fills'>){
  return node.fills.find(paint=>paint.visible&&(paint.type==='VIDEO'&&paint.videoHash||paint.type==='IMAGE'&&paint.imageHash))
}
export function appearance(node: SceneNode,fill: Fill):MediaAppearance {
  return readMediaAppearance(node,fill)??{
    hash:fill.videoHash??fill.imageHash??'',blur:0,overlay:{r:0,g:0,b:0,a:0}
  }
}
export function setLook(store:EditorStore,id:string,hash:string,patch:Partial<Fill>,adjust?:Partial<Pick<MediaAppearance,'blur'|'overlay'>>,coalesceKey?:string){
  const node=store.graph.getNode(id)
  if(!canEditMedia(store,node))return
  const target=visibleMedia(node)
  if(!target||!hash||hash!==(target.videoHash??target.imageHash))return
  const partially:Partial<SceneNode>={}
  if(Object.keys(patch).length)partially.fills=node.fills.map(f=>target===f?{...f,...patch}:f)
  if(adjust)partially.pluginData=withMediaAppearance(node,{...appearance(node,target),...adjust})
  const label=messageStores.slidePopups.get().effect
  store.recordEdit({label,selection:'keep',ownStep:true,coalesceKey},()=>store.graph.updateNode(id,partially))
  store.requestRender()
}
export function cropFields(node:SceneNode,fill:Fill,bytes?:Uint8Array){
  const base=cover(node,(bytes&&imageSize(bytes))||node)
  const crop=fill.imageTransform??base
  const zoom=zoomFor(base,crop)
  return {base,crop,zoom:zoom*100,
    panX:crop.m00>=1?50:crop.m02/(1-crop.m00)*100,
    panY:crop.m11>=1?50:crop.m12/(1-crop.m11)*100}
}
export function cropLevel({base,crop}: {base:Crop;crop:Crop},key:'zoom'|'panX'|'panY',value:number):Crop{
  if(key==='zoom')return zoomCrop(base,crop,value/100)
  if(key==='panX')return {...crop,m02:(1-crop.m00)*value/100}
  return {...crop,m12:(1-crop.m11)*value/100}
}

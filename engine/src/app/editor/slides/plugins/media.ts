import * as v from 'valibot'
import {FigmaNodeProxy,type FigmaAPI} from '@open-pencil/core/figma-api'
import type {SceneNode} from '@open-pencil/scene-graph'
import {readSlideMedia,withSlideMedia} from '@open-pencil/scene-graph/slides'
import type {EditorStore} from '@/app/editor/active-store'
import {canEditMedia,mediaBox,saveAsset} from '@/app/editor/slides/media/actions'
import {prepareMedia,type PreparedMedia} from '@/app/editor/slides/media/files'

const coordinate=v.optional(v.pipe(v.number(),v.finite(),v.minValue(-1e6),v.maxValue(1e6)))
const size=v.optional(v.pipe(v.number(),v.finite(),v.minValue(1),v.maxValue(65000)))
const bounds=v.object({x:coordinate,y:coordinate,width:size,height:size})
const token=v.union([v.string(),v.object({id:v.string()})])

export function mediaInfo(id:string,asset:PreparedMedia){
  const settings=asset.clip?.settings
  return {id,name:asset.name,width:asset.width,height:asset.height,kind:settings?.kind??'image',duration:settings?.duration??0,
    hash:settings?.hash,mime:settings?.mime}
}

/** File inputs are capabilities held by one VM. File paths and uncompressed media
 * bytes never need to cross the JSON boundary for picked images or video. */
export class MediaBindings {
  private byHash=new Map<string,PreparedMedia>()
  constructor(private store:EditorStore,private assets=new Map<string,PreparedMedia>()){
    for(const asset of assets.values())if(asset.clip)this.byHash.set(asset.clip.settings.hash,asset)
  }
  async video(data:unknown,signal:AbortSignal){
    if(!(data instanceof Uint8Array)||data.length<16||data.length>4_000_000)throw TypeError('Expected encoded video bytes.')
    const ext=data[0]===0x1a&&data[1]===0x45?'webm':String.fromCharCode(...data.slice(8,10))==='qt'?'mov':'mp4'
    const asset=await prepareMedia(new File([data.slice()],'plugin.'+ext),undefined,signal)
    signal.throwIfAborted()
    const settings=asset.clip?.settings
    if(!settings||settings.kind!=='video')throw Error('Invalid video')
    this.byHash.set(settings.hash,asset)
    return {hash:settings.hash}
  }
  private read(value:unknown){
    const ref=v.parse(token,value)
    const asset=this.assets.get(typeof ref==='string'?ref:ref.id)
    if(!asset)throw TypeError('Choose a media parameter for this plugin run.')
    return asset
  }
  private target(value:unknown,fallback?:string){
    const id=value instanceof FigmaNodeProxy?value.id:value===undefined?fallback:undefined
    const node=id?this.store.graph.getNode(id):undefined
    if(!canEditMedia(this.store,node)||this.store.graph.pageOf(node.id)!==this.store.state.currentPageId||
       !this.store.graph.closest(node.id,n=>n.type==='SLIDE'))throw TypeError('Expected an editable layer in this slide deck.')
    return node
  }
  invoke(api:FigmaAPI,current:string|undefined,key:string,args:unknown[]){
    const {graph}=this.store
    if(key==='getMediaInputs')return Array.from(this.assets,([id,asset])=>mediaInfo(id,asset))
    const [first,second,third]=args
    const asset=this.read(key==='placeMedia'?first:second)
    if(key==='setMedia'){
      const dest=this.target(first)
      if(!['SLIDE','RECTANGLE','ELLIPSE','FRAME','POLYGON','STAR','VECTOR','SHAPE_WITH_TEXT'].includes(dest.type))throw TypeError('This layer does not accept a media fill.')
      const {fills,pluginData}=saveAsset(graph,dest,asset)
      graph.updateNode(dest.id,{fills,pluginData})
      return api.getNodeById(dest.id)
    }
    const slide=this.target(third,current)
    if(slide.type!=='SLIDE')throw TypeError('Expected a slide.')
    const rect=v.parse(bounds,second??{})
    const fit=mediaBox(slide,asset,0,1)
    const ratio=asset.width/asset.height
    const width=rect.width??(rect.height===undefined?fit.width:rect.height*ratio)
    const height=rect.height??(rect.width===undefined?fit.height:rect.width/ratio)
    if(Math.max(width,height)>65000||!(width>0&&height>0))throw RangeError('Invalid media dimensions.')
    const props=saveAsset(graph,{pluginData:[]},asset)
    const node=graph.createNode('RECTANGLE',slide.id,{...props,width,height,x:rect.x??(slide.width-width)/2,y:rect.y??(slide.height-height)/2})
    return api.getNodeById(node.id)
  }
  // Figma's VideoPaint holds only the clip hash. Keep the matching poster and
  // playback attributes on the destination when it is assigned through fills.
  bindFills(target:FigmaNodeProxy,previous?:SceneNode){
    const {graph}=this.store
    const node=graph.getNode(target.id)
    if(!node)return
    const hash=node.fills.find(f=>f.type==='VIDEO')?.videoHash
    if(!hash)return
    const asset=this.byHash.get(hash)
    const old=previous&&readSlideMedia(previous)
    const same=old?.hash===hash
    const poster=previous?.fills.find(f=>f.type==='VIDEO'&&f.videoHash===hash)?.imageHash
    if(!asset&&!poster)return
    const ref=asset&&saveAsset(graph,node,asset)
    const fills=node.fills.map(fill=>fill.type==='VIDEO'&&fill.videoHash===hash?{...fill,imageHash:ref?.fills[0].imageHash??poster}:fill)
    const settings=same?old:asset?.clip?.settings
    graph.updateNode(node.id,{fills,...settings?{pluginData:withSlideMedia(node,settings)}:{}})
  }
}

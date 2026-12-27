import {svgToVectorPaths,createVectorFrameChildren} from '@open-pencil/core/vector'
import type {SceneNode} from '@open-pencil/scene-graph'
import {createMeshPaint,meshOfPaint,withMeshPaints,type MeshGradient} from '@open-pencil/scene-graph/mesh'
import {messageStores} from '@open-pencil/vue/i18n'
import type {EditorStore} from '@/app/editor/active-store'
import {canEditMedia,mediaSlide} from '@/app/editor/slides/media/actions'
import {containsField,withField} from '@/app/editor/slides/metadata'
import {artKey,readGenerated,type Generated,type Art} from './art'

const generatedPath='generated-path-v1'
type Artwork={type:'mesh';mesh:MeshGradient}|{type:'shape';source:Art;options:Generated|null}
export function meshOn(node:SceneNode|undefined){
 if(!node?.fills.length)return null
 return meshOfPaint(node,node.fills[0])?.mesh??null
}
export function placeArt(store:EditorStore,slideId:string,art:Artwork,cover:boolean,existingId?:string){
 const {graph}=store
 const slide=mediaSlide(store)
 const old=existingId?graph.getNode(existingId):undefined
 const t=messageStores.graphics.get()
 if(!canEditMedia(store,slide)||slide.id!==slideId)throw Error(t.stale)
 if(existingId&&(!canEditMedia(store,old)||!graph.isWithin(existingId,slideId)))throw Error(t.stale)
 const options=art.type==='shape'?art.options:null
 const qr=options?.type==='qr'
 const tex=options?.type==='tex'
 const name=art.type==='mesh'?t.mesh:options?t[options.type]:t.trace
 if(art.type==='mesh'&&old){
   if(!meshOn(old))throw Error(t.stale)
   store.setMeshPaint([old.id],'fills',0,art.mesh)
   store.requestRender()
   return
 }
 if(old&&(old.type!=='FRAME'||readGenerated(old)?.type!==options?.type))throw Error(t.stale)
 const ratio=art.type==='mesh'?slide.width/slide.height:art.source.w/art.source.h
 const full=cover&&(options?.type==='pattern'||art.type==='mesh')
 // A resized equation keeps the user's scale but follows the new expression's aspect ratio.
 const manual=tex&&old&&options.placedWidth?old.width/options.placedWidth:1
 const natural=tex&&art.type==='shape'?art.source.w*manual:0
 const width=tex?Math.min(natural,slide.width*.94,slide.height*.94*ratio):qr?options.side:old?.width??(full?slide.width:Math.min(slide.width*.66,slide.height*.66*ratio))
 const height=tex?width/ratio:qr?options.side:old?.height??(full?slide.height:width/ratio)
 const x=old?old.x+(tex?(old.width-width)/2:0):(slide.width-width)/2
 const y=old?old.y+(tex?(old.height-height)/2:0):(slide.height-height)/2
 const placement={x,y,width,height,offsetX:0,offsetY:0}
 const vectors=art.type==='shape'?svgToVectorPaths(art.source.svg,{width,height}):null
 if(art.type==='shape'&&!vectors?.paths.length)throw Error(t.blank)
 store.recordEdit({label:name,selection:'restore',ownStep:true},()=>{
    if(art.type==='mesh'){
      const {paint,mesh}=createMeshPaint(art.mesh)
      const layer=graph.createNode('RECTANGLE',slide.id,{x,y,width,height,name,fills:[paint],pluginData:withMeshPaints({pluginData:[]},[paint],[mesh])})
      if(full)graph.insertChildAt(layer.id,slide.id,0)
      store.select([layer.id])
    }else if(vectors){
      const frame=old??graph.createNode('FRAME',slide.id,{name,x,y,width,height,clipsContent:true,fills:[],strokes:[]})
      if(old){
        for(const child of graph.getChildren(old.id))if(containsField(child,generatedPath))graph.deleteNode(child.id)
      }
      if(options)graph.updateNode(frame.id,{x,y,width,height,pluginData:withField(frame,artKey,tex?{...options,placedWidth:width}:options)})
      const prev=new Set(frame.childIds)
      createVectorFrameChildren(graph,frame.id,vectors,placement)
      if(options){
        for(const child of graph.getChildren(frame.id)){
          if(prev.has(child.id))continue
          const background=!tex&&(qr||!options.transparent)&&child!==graph.getChildren(frame.id).at(-1)
          graph.updateNode(child.id,{name:background?t.paper:t.ink,pluginData:withField(child,generatedPath,true),horizontalConstraint:'SCALE',verticalConstraint:'SCALE'})
        }
      }
      if(full&&!old)graph.insertChildAt(frame.id,slide.id,0)
      store.select([frame.id])
    }
 })
 store.requestRender()
}

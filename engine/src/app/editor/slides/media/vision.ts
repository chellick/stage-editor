import * as v from 'valibot'
import {clamp} from 'es-toolkit/math'
import {colorToFill} from '@open-pencil/scene-graph/color'
import {computeImageHash,imageSize} from '@open-pencil/scene-graph/images'
import {readMediaAppearance,withMediaAppearance} from '@open-pencil/scene-graph/slides'
import type {SceneNode} from '@open-pencil/scene-graph'
import {messageStores} from '@open-pencil/vue/i18n'
import type {EditorStore} from '@/app/editor/active-store'
import {canEditMedia} from './actions'
import {visibleMedia} from './appearance'

const fraction=v.pipe(v.number(),v.finite(),v.minValue(-.05),v.maxValue(1.05))
const reading=v.object({
 text:v.pipe(v.string(),v.maxLength(4096)),confidence:fraction,
 x:fraction,y:fraction,width:fraction,height:fraction
})
const records=v.pipe(v.string(),v.maxLength(3_145_728),v.parseJson(),v.array(reading),v.maxLength(1000))
export type Reading=v.InferOutput<typeof reading>&{selected:boolean}
export function readLines(json:string):Reading[]{
 const parsed=v.safeParse(records,json)
 if(!parsed.success)return []
 return parsed.output.filter(line=>line.width>0&&line.height>0).map(line=>({...line,selected:true}))
}

export function replaceSubject(store:EditorStore,node:SceneNode,original:string,bytes:Uint8Array){
  const graph=store.graph
  const target=graph.getNode(node.id)
  if(!canEditMedia(store,target))return false
  const source=visibleMedia(target)
  if(!source||source.type!=='IMAGE'||source.imageHash!==original||!imageSize(bytes))return false
  const imageHash=computeImageHash(bytes)
  const appearance=readMediaAppearance(target,source)
  store.recordEdit({label:messageStores.photoTools.get().cutout,selection:'keep',ownStep:true},()=>{
    if(!graph.images.has(imageHash))graph.images.set(imageHash,bytes)
    graph.updateNode(target.id,{
      fills:target.fills.map(f=>source===f?{...f,imageHash}:f),
      pluginData:withMediaAppearance(target,appearance&&{...appearance,hash:imageHash}),fillStyleId:null
    })
  })
  store.requestRender()
  return true
}

function fitText(text:string,width:number,height:number,ctx:CanvasRenderingContext2D|null){
  const estimate=ctx?ctx.measureText(text).width:text.length*54
  return Math.max(2,Math.min(height*1.12,width*100/Math.max(1,estimate)))
}

/** Keep the source slide untouched. All copies are real text nodes, editable as a group or line by line. */
export function insertReadings(store:EditorStore,node:SceneNode,hash:string,lines:Reading[],single:boolean){
  const graph=store.graph
  const target=graph.getNode(node.id)
  const bytes=graph.images.get(hash)
  const image=bytes&&imageSize(bytes)
  const rows=lines.filter(line=>line.selected&&line.text.trim())
  if(!canEditMedia(store,target)||visibleMedia(target)?.imageHash!==hash||!image||!rows.length)return false
  const t=messageStores.photoTools.get()
  const ctx=document.createElement('canvas').getContext('2d')
  if(ctx)ctx.font='100px Inter, sans-serif'
  const ids=store.addSlideLayouts([{background:'#FFFFFF',layers:[],instantiate(g,slide){
    const white=colorToFill('#FFFFFF',g.documentColorSpace)
    const ink=colorToFill('#171717',g.documentColorSpace)
    g.updateNode(slide.id,{name:t.paragraph,fills:[white]})
    const w=slide.width,h=slide.height
    const scale=Math.min(w/image.width,h/image.height)
    const width=scale*image.width,height=scale*image.height
    if(single){
      const size=Math.max(9,Math.min(48,(h*.8)/(rows.length*1.32),...rows.map(row=>fitText(row.text,.85*w,48,ctx))))
      g.createNode('TEXT',slide.id,{
        name:t.paragraph,text:rows.map(row=>row.text.trim()).join('\n'),fontFamily:'Inter',fontWeight:400,
        fontSize:size,x:w*.065,y:h*.08,width:w*.87,height:h*.84,textAutoResize:'HEIGHT',fills:[ink],
        lineHeight:{unit:'PERCENT',value:125}
      })
      return
    }
    for(const row of rows){
      const size=fitText(row.text,width*row.width,height*row.height,ctx)
      const x=(w-width)/2+clamp(row.x,0,1)*width,y=(h-height)/2+clamp(row.y,0,1)*height
      g.createNode('TEXT',slide.id,{name:row.text.slice(0,100),text:row.text,
        fontFamily:'Inter',fontWeight:400,fontSize:size,lineHeight:{unit:'PERCENT',value:105},
        x,y:Math.max(0,y-size*.1),width:Math.max(4,Math.min(w-x,width*row.width*1.1)),
        height:size*1.05,textAutoResize:'WIDTH_AND_HEIGHT',fills:[ink]
      })
    }
  }}])
  store.requestRender()
  return ids.length>0
}

import * as v from 'valibot'
import {FigmaNodeProxy,type FigmaAPI} from '@open-pencil/core/figma-api'
import {linkFromInput} from '@open-pencil/core/text'
import type {HyperlinkTarget,SceneNode} from '@open-pencil/scene-graph'
import {animatedLayers,animationTarget,chartSchema,tableSchema,defaultLayerAnimation,defaultSlideTransition,
  LAYER_ANIMATION_STYLES,SLIDE_TRANSITION_STYLES,readMediaAppearance,withMediaAppearance,readSlideMedia,withSlideMedia,readLayerLink,withLayerLink,slideSettings
} from '@open-pencil/scene-graph/slides'
import type {EditorStore} from '@/app/editor/active-store'
import {dataBounds,readData,renderData,type DataBlock} from '@/app/editor/slides/data/model'
import {createInteraction,liveSchema,readInteraction} from '@/app/editor/slides/live'
import {deckThemes,installTheme,prepareTheme,setThemeData,slideTheme} from '@/app/editor/slides/themes'
import {themes} from '@/app/editor/slides/themes/presets'

const bound=(min:number,max:number)=>v.pipe(v.number(),v.finite(),v.minValue(min),v.maxValue(max))
const box=v.object({
  x:v.optional(bound(-1_000_000,1_000_000)),y:v.optional(bound(-1_000_000,1_000_000)),
  width:v.optional(bound(1,65000)),height:v.optional(bound(1,65000))
})
const fade=v.object({
  style:v.optional(v.picklist(LAYER_ANIMATION_STYLES)),phase:v.optional(v.picklist(['IN','OUT'])),
  trigger:v.optional(v.picklist(['ON_CLICK','AFTER_PREVIOUS','WITH_PREVIOUS'])),
  order:v.optional(v.pipe(bound(0,100000),v.integer())),duration:v.optional(bound(0,120)),delay:v.optional(bound(0,600))
})
const transition=v.object({
  style:v.picklist(SLIDE_TRANSITION_STYLES),duration:v.optional(bound(0,120)),
  delay:v.optional(v.nullable(bound(0,86400)))
})
const play=v.object({
  autoplay:v.optional(v.boolean()),controls:v.optional(v.boolean()),loop:v.optional(v.boolean()),muted:v.optional(v.boolean()),
  rate:v.optional(bound(.25,4)),volume:v.optional(bound(0,1)),start:v.optional(bound(0,86400)),end:v.optional(bound(0,86400))
})

function validate<T>(schema:v.GenericSchema<unknown,T>,value:unknown):T{
  const result=v.safeParse(schema,value)
  if(!result.success)throw TypeError((v.getDotPath(result.issues[0])??'input')+' · '+result.issues[0].message)
  return result.output
}
function asObject(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw TypeError('Expected an options object.')
  return value
}
function chart(input:unknown):DataBlock{
  const values=validate(chartSchema,{kind:'column',title:'',...asObject(input)})
  if((values.kind==='pie'||values.kind==='donut')&&(values.series[0].values.some(x=>x<0)||values.series[0].values.every(x=>x===0)))throw RangeError('Expected nonnegative values with a positive sum.')
  return {type:'chart',values}
}
function table(input:unknown):DataBlock{
  const values=validate(tableSchema,{header:true,banded:true,lines:'rows',align:'auto',fontSize:32,color:'#3D38F5',...asObject(input)})
  return {type:'table',values}
}
export { slideApiKeys } from './surface'

/** All mutations happen on the current document, in the caller's plug-in transaction. */
export function slideCall(
  store:EditorStore,api:FigmaAPI,current:string|undefined,method:string,args:unknown[],reserve:(count:number)=>void
):unknown{
  const {graph,state}=store
  function node(value:unknown,write=false){
    const id=value instanceof FigmaNodeProxy?value.id:value===undefined?current:undefined
    const item=id&&graph.getNode(id)
    if(!item||graph.pageOf(item.id)!==state.currentPageId||!graph.closest(item.id,n=>n.type==='SLIDE'))throw TypeError('Expected a layer on a slide in this deck.')
    if(write&&graph.closest(item.id,n=>n.locked))throw Error('Layer is locked.')
    return item
  }
  function slide(value:unknown,write=false){
    const item=node(value,write)
    if(item.type!=='SLIDE')throw TypeError('Expected a slide.')
    return item
  }
  function fill(target:SceneNode,block:DataBlock){
    const data=block.values
    reserve('rows' in data?4*data.rows.length*data.rows[0].length+1:2*data.labels.length*data.series.length+30)
    renderData(graph,target,block)
    return api.getNodeById(target.id)
  }
  const [first,second,third]=args
  if(method==='getThemeNames')return themes.map(t=>t.id)
  if(method==='createChart'||method==='createTable'||method==='createInteraction'){
    const parent=slide(third,true)
    const bounds=validate(box,second??{})
    if(method==='createInteraction'){
      const data=validate(liveSchema,{visible:true,...asObject(first)})
      if(!data.choices.length||data.choices.some(item=>!item.trim())||!data.question.trim())throw Error('Provide a question and at least one choice.')
      if(data.kind==='prototype'&&data.choices.some(id=>graph.getNode(id)?.type!=='SLIDE'))throw Error('Expected slide IDs.')
      reserve(3+data.choices.length*3)
      return api.getNodeById(createInteraction(graph,parent,data,bounds).id)
    }
    const block=method==='createChart'?chart(first):table(first)
    const size={...dataBounds(parent,block),...bounds}
    const name=block.type==='chart'?block.values.title||'Chart':'Table'
    const target=graph.createNode('FRAME',parent.id,{name,...size,x:bounds.x??(parent.width-size.width)/2,y:bounds.y??(parent.height-size.height)/2,clipsContent:false,fills:[]})
    return fill(target,block)
  }
  const target=node(first,!method.startsWith('get'))
  if(method==='getData')return readData(target)
  if(method==='getTheme')return slideTheme(graph,slide(first))
  if(method==='setTheme'){
    const parent=slide(first,true)
    const theme=themes.find(t=>t.id===second)
    if(!theme)throw Error('Unknown template style.')
    // For automation, select a template for subsequent insertions. Existing layers retain their appearance.
    const installed=deckThemes(store).get(theme.id)??theme
    const result=installTheme(graph,installed)
    setThemeData(graph,parent,result)
    return prepareTheme(result).then(()=>result)
  }
  if(method==='getInteraction')return readInteraction(target)
  if(method==='setData'){
    const existing=readData(target)
    if(!existing)throw TypeError('This layer is not a chart or table.')
    const next={...existing.values,...asObject(second)}
    return fill(target,existing.type==='chart'?chart(next):table(next))
  }
  if(method==='getTransition')return slideSettings(slide(first))?.transition
  if(method==='setTransition'){
    const current=slideSettings(slide(first,true))
    if(!current)throw TypeError('Expected a slide.')
    if(second===null){graph.updateNode(target.id,{slide:{...current,transition:null}});return}
    const data=validate(transition,second)
    const next=defaultSlideTransition()
    next.style=data.style
    next.duration=data.duration??next.duration
    if(data.delay!=null)next.timing={type:'AFTER_DELAY',delay:data.delay}
    graph.updateNode(target.id,{slide:{...current,transition:next}})
    return next
  }
  if(method==='getMediaAppearance')return readMediaAppearance(target)
  if(method==='setMediaAppearance'){
    const paint=target.fills.find(f=>f.visible&&(f.type==='IMAGE'||f.type==='VIDEO'))
    const hash=paint?.videoHash??paint?.imageHash
    if(!hash||readSlideMedia(target)?.kind==='audio')throw TypeError('Expected visible image or video.')
    const u=bound(0,1)
    const changes=v.object({blur:v.optional(bound(0,100)),overlay:v.optional(v.object({r:u,g:u,b:u,a:u}))})
    const before=readMediaAppearance(target)??{hash,blur:0,overlay:{r:0,g:0,b:0,a:0}}
    const next=second===null?null:{...before,...validate(changes,second),hash}
    graph.updateNode(target.id,{pluginData:withMediaAppearance(target,next)})
    return readMediaAppearance(target)
  }
  if(method==='getPlayback')return readSlideMedia(target)
  if(method==='setPlayback'){
    const previous=readSlideMedia(target)
    if(!previous)throw Error('Expected a layer with video or audio.')
    const next={...previous,...validate(play,second)}
    if(next.end&&next.end<=next.start||next.duration&&(next.start>=next.duration||next.end>next.duration))throw RangeError('Invalid playback range.')
    graph.updateNode(target.id,{pluginData:withSlideMedia(target,next)})
    return next
  }
  if(target.type==='SLIDE')throw Error('Expected an object inside a slide.')
  if(method==='getLink')return readLayerLink(target)
  if(method==='setLink'){
    let link:HyperlinkTarget|null|undefined
    if(second===null)link=null
    else if(typeof second==='string')link=linkFromInput(second)
    else link={type:'NODE',value:node(second).id}
    if(link===undefined)throw TypeError('Expected a web address, document layer, or null.')
    graph.updateNode(target.id,{pluginData:withLayerLink(target,link)})
    return link
  }
  if(method==='getAnimation')return target.animation
  if(method==='animate'){
    const id=animationTarget(graph,target.id)
    const parent=graph.closest(target.id,item=>item.type==='SLIDE')
    const layer=id&&graph.getNode(id)
    if(!id||!parent||!layer||layer.locked)throw Error('This layer cannot be animated.')
    if(second===null){graph.updateNode(id,{animation:null});return}
    const order=layer.animation?.order??animatedLayers(graph,parent.id).reduce((n,entry)=>Math.max(n,entry.animation.order+1),0)
    const next={...(layer.animation??defaultLayerAnimation(order)),...validate(fade,second??{})}
    graph.updateNode(id,{animation:next})
    return next
  }
  throw Error('Unsupported slides function.')
}

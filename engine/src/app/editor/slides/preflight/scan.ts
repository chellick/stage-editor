import type {Editor} from '@open-pencil/core'
import {isChartMark,isTableCell} from '@open-pencil/core/io'
import {documentFontStatus,linkFromInput} from '@open-pencil/core/text'
import type {SceneNode,HyperlinkTarget,Fill} from '@open-pencil/scene-graph'
import {getAxisAlignedBoundsInParent} from '@open-pencil/scene-graph/coordinate'
import {readLayerLink,readPrototype,readSlideMedia,resolveSlideTransition,slideNumbers,slideRows,slideSettings} from '@open-pencil/scene-graph/slides'
import {layerImageHashes,missingLayerAssets} from '@open-pencil/scene-graph/transfer'

import {readInteraction} from '@/app/editor/slides/live'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import {readPart,readTheme} from '@/app/editor/slides/themes'
import {loadStyles,savedStyles} from '@/app/editor/slides/themes/library'

export type Problem = 'missingClip'|'missingImage'|'missingFont'|'savedText'|'link'|'unsafe'|'timing'|'unplayable'|'muted'|'prototype'|'clips'|'outside'|'placeholder'|'faint'|'blank'|'skip'|'empty'|'oldStyle'
export type Severity = 'errors'|'warnings'|'notes'
export type Adjustment='replaceClip'|'remove'|'enable'|'sound'|'extend'|'fit'|'bring'|'unskip'|'skipThis'
export interface Issue {
  level:Severity
  code:Problem
  slideId:string
  number:number|null
  nodeId:string
  index:number
  label:string
  detail?:string
  fix?:Adjustment
  target?:HyperlinkTarget
  seconds?:number
  move?:{dx:number;dy:number}
}
interface SlideEntry{id:string;number:number;title:string}
export interface Report {
  slides:SlideEntry[]
  total:number
  checked:number
  media:number
  links:number
  fonts:number
  bytes:number
  withNotes:number
  issues:Issue[]
}
type Push=(code:Problem,level:Severity,extra?:Partial<Issue>)=>void
type Bounds={x:number;y:number;width:number;height:number}
function intersects(a:Bounds,b:Bounds){
  return a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height
}
function solid(node:SceneNode){
  const colors=node.fills.filter(f=>f.visible&&f.opacity>0)
  const paint=colors[0]
  if(node.effects.some(effect=>effect.visible)||node.opacity<.995||colors.length!==1||paint?.type!=='SOLID'||paint.opacity<.995||paint.color.a<.995)return null
  return paint
}
function luminance(paint:Fill){
  const linear=(v:number)=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4
  const {r,g,b}=paint.color
  return .2126*linear(r)+.7152*linear(g)+.0722*linear(b)
}
function inspectText(editor:Editor,slide:SceneNode,node:SceneNode,below:Bounds[],push:Push){
  const bounds=getAxisAlignedBoundsInParent([node],slide.id,editor.graph)
  const {x,y,width,height}=bounds
  const dx=x<0?-x:Math.min(0,slide.width-x-width)
  const dy=y<0?-y:Math.min(0,slide.height-y-height)
  const top=node.parentId===slide.id
  if(Math.abs(dx)>1||Math.abs(dy)>1) {
    const canMove=top&&width<=slide.width&&height<=slide.height&&slide.layoutMode==='NONE'
    push('outside','warnings',canMove?{fix:'bring',move:{dx,dy}}:{})
  }
  if(node.textAutoResize==='NONE'&&node.textTruncation==='DISABLED'&&!node.maxLines&&node.width>0){
    const size=editor.renderer?.measureTextNode({...node,textAutoResize:'HEIGHT'},node.width)
    if(size&&size.height>node.height+2)push('clips','warnings',{
      fix:'fit',detail:Math.round(node.height)+' → '+Math.ceil(size.height)+' px'
    })
  }
  // Restrict contrast hints to uncomplicated opaque text on a single known color.
  if(!top||node.styleRuns.some(r=>r.style.fills)||below.length>100||below.some(b=>intersects(b,bounds)))return
  const front=solid(node),back=solid(slide)
  if(!front||!back||node.strokes.some(s=>s.visible))return
  const a=luminance(front),b=luminance(back)
  const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05)
  if(ratio<3)push('faint','warnings',{detail:ratio.toFixed(2)+'∶1'})
}
function layerLinks(node:SceneNode){
  const unique=new Map<string,HyperlinkTarget>()
  for(const link of [readLayerLink(node),...node.styleRuns.map(run=>run.style.hyperlink)]){
    if(link)unique.set(link.type+' '+link.value,link)
  }
  return unique.values()
}
const playable=(n:SceneNode)=>n.visible&&n.opacity>0
const mediaPaint=(f:Fill)=>f.visible&&f.opacity>0&&(f.type==='VIDEO'||f.type==='IMAGE')
const nextFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
/** Inspect the presented page only, without selecting layers, resolving external URLs or decoding media. */
export async function inspectSlides(editor:Editor,abort:AbortSignal,progress:(value:number)=>void):Promise<Report>{
  const {graph,state}=editor
  const page=state.currentPageId
  const numbers=slideNumbers(graph,page)
  const deck=slideRows(graph,page).flat()
  const issues:Issue[]=[]
  const report:Report={total:deck.length,checked:0,slides:[],media:0,links:0,fonts:0,bytes:0,withNotes:0,issues}
  const assets=new Set<string>()
  const fontFamilies=new Set<string>()
  await loadStyles(true).catch(()=>{})
  const latest=new Map(savedStyles.value.map(row=>[row.id,row.number]))
  let last=performance.now()
  function check(){
    abort.throwIfAborted()
    if(page!==state.currentPageId||graph!==editor.graph)throw new DOMException('Changed','AbortError')
  }
  for(const [index,slide] of deck.entries()){
    check()
    const number=numbers.get(slide.id)??null
    const base={slideId:slide.id,number,index:index+1}
    const issueAt=(node:SceneNode):Push=>(code,level,extra={})=>{
      const issue={...base,nodeId:node.id,label:node===slide?'':node.name.slice(0,100),code,level,...extra}
      if(!canEditMedia(editor,node))delete issue.fix
      issues.push(issue)
    }
    const slideIssue=issueAt(slide)
    if(number===null)slideIssue('skip','notes',{fix:'unskip'})
    else{
      const item={id:slide.id,number,title:''}
      report.slides.push(item)
      if(slideSettings(slide)?.notes.trim())report.withNotes++
      const theme=readTheme(slide)
      if(theme?.library&&(latest.get(theme.library)??0)>(theme.revision??0)){
        slideIssue('oldStyle','notes',{detail:theme.name})
      }
      const delay=resolveSlideTransition(graph,slide)?.delay
      const children=graph.getChildren(slide.id).filter(playable)
      if(!children.length&&!slide.fills.some(mediaPaint)&&!readLayerLink(slide))slideIssue('blank','warnings',{fix:'skipThis'})
      const texts:string[]=[]
      const below:Bounds[]=[]
      let longest=0
      const pending=[slide]
      while(pending.length){
        if(performance.now()-last>8){
          progress(index/Math.max(1,deck.length))
          await nextFrame()
          check()
          last=performance.now()
        }
        const node=pending.pop()
        if(!node||!playable(node))continue
        report.checked++
        const push=issueAt(node)
        for(const target of layerLinks(node)){
          report.links++
          if(target.type==='NODE'){
            const dest=graph.closest(target.value,n=>n.type==='SLIDE')
            if(!dest||!numbers.get(dest.id))push('link','errors',{target,fix:'remove'})
          }else if(!linkFromInput(target.value)||!URL.canParse(target.value)){
            push('unsafe','errors',{target,fix:'remove'})
          }
        }
        for(const key of layerImageHashes(node))assets.add(key)
        const absent=missingLayerAssets(graph,[node])
        const usable=node.fills.some(mediaPaint)
        const replace=usable&&node.fills.length===1?'replaceClip':undefined
        if(absent.clips.length)push('missingClip','errors',{fix:replace})
        if(absent.images.length)push('missingImage','errors',{fix:replace})
        const media=readSlideMedia(node)
        if(media&&node.fills.some(f=>f.visible&&f.videoHash===media.hash)){
          report.media++
          if(!absent.clips.length){
            if(!media.autoplay&&!media.controls)push('unplayable','warnings',{fix:'enable'})
            if(media.kind==='audio'&&(media.muted||!media.volume))push('muted','warnings',{fix:'sound'})
            if(media.autoplay&&!media.loop)longest=Math.max(longest,((media.end||media.duration)-media.start)/media.rate)
          }
        }
        if(node.pluginData.length){
          if(!usable&&readPart(node)?.placeholder)push('placeholder','warnings',{fix:'replaceClip'})
          const live=readInteraction(node)
          if(live?.kind==='prototype'&&(!live.choices.length||live.choices.some(id=>!numbers.get(id))))push('prototype','errors')
          const proto=readPrototype(node)
          if(proto?.frames.some(f=>!graph.images.get(f.image)?.byteLength||!graph.images.get(f.poster)?.byteLength))push('prototype','errors')
        }
        if(node.type==='TEXT'&&node.text.trim()){
          if(!item.title)item.title=node.text.trim().replace(/\s+/gu,' ').slice(0,64)
          texts.push(node.id)
          if(!isChartMark(node)&&!isTableCell(node))inspectText(editor,slide,node,below,push)
        }
        if(node.parentId===slide.id&&below.length<=100)below.push(getAxisAlignedBoundsInParent([node],slide.id,graph))
        const members=graph.getChildren(node.id)
        for(let i=members.length-1;i>=0;i--)pending.push(members[i])
      }
      if(delay!=null&&delay+.05<longest){
        const timing=slide.slide?.transition?.timing
        const seconds=Math.ceil(longest*10)/10
        slideIssue('timing','warnings',{
          fix:timing?.type==='AFTER_DELAY'&&!timing.delayVariableId&&seconds<=3600?'extend':undefined,
          seconds,detail:delay.toFixed(1)+' → '+seconds.toFixed(1)+' s'
        })
      }
      if(texts.length){
        const fonts=documentFontStatus(graph,texts)
        for(const face of fonts.faces)fontFamilies.add(face.family)
        for(const face of fonts.issues){
          const first=graph.getNode(face.nodeIds[0])
          if(first)issueAt(first)(face.status==='saved-glyphs'?'savedText':'missingFont','warnings',{detail:face.family+' · '+face.name})
        }
      }
    }
  }
  if(!report.slides.length)issues.unshift({level:'errors',code:'empty',slideId:'',nodeId:'',number:null,index:0,label:''})
  report.fonts=fontFamilies.size
  for(const key of assets)report.bytes+=graph.images.get(key)?.byteLength??0
  check()
  progress(1)
  return report
}

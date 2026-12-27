import type {Editor} from '@open-pencil/core'
import type {HyperlinkTarget,SceneNode} from '@open-pencil/scene-graph'
import {readLayerLink,withLayerLink,slideNumbers,readSlideMedia,withSlideMedia} from '@open-pencil/scene-graph/slides'
import {messageStores} from '@open-pencil/vue/i18n'
import {downloadBlob} from '@/app/document/io/browser'
import {pickBrowserSaveFile} from '@/app/document/io/capability'
import {canEditMedia,replaceSlideMedia,setMediaBackground} from '@/app/editor/slides/media/actions'
import type {Issue,Report} from './scan'

export function goToIssue(editor:Editor,issue:Issue){
  const slide=editor.graph.getNode(issue.slideId)
  const target=editor.graph.getNode(issue.nodeId)
  if(slide?.type!=='SLIDE'||!target||editor.state.presentation)return false
  editor.setTool('SELECT')
  editor.focusSlide(slide.id)
  editor.select([target.id])
  editor.requestRender()
  return true
}

function repairLink(node:SceneNode,target:HyperlinkTarget,destination:string):Partial<SceneNode>|null{
  const match=(value:HyperlinkTarget|null|undefined)=>value?.type===target.type&&value.value===target.value
  const link=destination?{type:'NODE' as const,value:destination}:null
  const patch:Partial<SceneNode>={}
  if(match(readLayerLink(node)))patch.pluginData=withLayerLink(node,link)
  if(node.styleRuns.some(r=>match(r.style.hyperlink))){
    patch.styleRuns=node.styleRuns.map(run=>match(run.style.hyperlink)?
      {...run,style:{...run.style,hyperlink:link}}:run)
  }
  return Object.keys(patch).length?patch:null
}

export async function repairIssue(editor:Editor,issue:Issue,destination='',file?:File){
  const node=editor.graph.getNode(issue.nodeId)
  const slide=editor.graph.getNode(issue.slideId)
  if(!canEditMedia(editor,node)||!slide||!issue.fix)return false
  let patch:Partial<SceneNode>|null=null
  switch(issue.fix){
    case 'skipThis':
    case 'unskip':
      editor.setSlidesSkipped([slide.id],issue.fix==='skipThis')
      editor.requestRender()
      return true
    case 'remove':
      if(!issue.target||destination&&!slideNumbers(editor.graph,editor.state.currentPageId).get(destination))return false
      patch=repairLink(node,issue.target,destination)
      break
    case 'replaceClip': {
      if(!file||!goToIssue(editor,issue))return false
      const old=node.fills
      if(node.id===slide.id&&!readSlideMedia(node))await setMediaBackground(editor,slide.id,file)
      else await replaceSlideMedia(editor,node.id,file)
      return old!==editor.graph.getNode(node.id)?.fills
    }
    case 'enable':
    case 'sound': {
      const current=readSlideMedia(node)
      if(!current)return false
      const changed=issue.fix==='enable'?{...current,controls:true}:{...current,muted:false,volume:current.volume||1}
      patch={pluginData:withSlideMedia(node,changed)}
      break
    }
    case 'extend': {
      const settings=slide.slide
      const transition=settings?.transition
      if(!settings||!transition||transition.timing.type!=='AFTER_DELAY'||transition.timing.delayVariableId||!issue.seconds)return false
      patch={slide:{...settings,transition:{...transition,timing:{type:'AFTER_DELAY',delay:issue.seconds}}}}
      break
    }
    case 'fit': {
      const measurement=editor.renderer?.measureTextNode({...node,textAutoResize:'HEIGHT'},node.width)
      if(!measurement||node.type!=='TEXT')return false
      patch={textAutoResize:'HEIGHT',height:Math.ceil(measurement.height)}
      break
    }
    case 'bring':
      if(!issue.move||node.parentId!==slide.id)return false
      patch={x:node.x+issue.move.dx,y:node.y+issue.move.dy}
      break
  }
  if(!patch)return false
  const copy=messageStores.preflight.get()
  editor.recordEdit({label:destination?copy.linkTo:copy[issue.fix],ownStep:true,selection:'keep'},()=>{
    editor.graph.updateNode(node.id,patch)
  })
  editor.requestRender()
  return true
}

/** Report fields are deliberately enumerated. Names, document content and link destinations stay local. */
export async function saveReport(report:Report){
  const t=messageStores.preflight.get()
  const name='Stage-check.json'
  const {slides,total,media,links,withNotes,bytes,fonts,checked,issues}=report
  const payload={
    format:'stage-preflight-v1',created:new Date().toISOString(),
    summary:{slides:slides.length,total,visibleLayers:checked,withNotes,media,links,bytes,fonts},
    items:issues.map(({index,number,level,code})=>({position:index,number,level,code,message:t[code]}))
  }
  const bytesOut=new TextEncoder().encode(JSON.stringify(payload,null,2))
  const file=await pickBrowserSaveFile({suggestedName:name})
  if(!file){downloadBlob(bytesOut,name,'application/json');return}
  const out=await file.createWritable()
  try{await out.write(bytesOut);await out.close()}
  catch(error){await out.abort().catch(()=>{});throw error}
}

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { withField } from '@/app/editor/slides/metadata'
import { linkedPaint,partInfo,readTheme,recentTextStyle,slideTheme,textAttributes } from './index'
import { textWith } from './presets'

/** Inherit the destination slide, including in grid view where it need not have focus. */
export function slideDrawingDefaults(graph: SceneGraph, type:SceneNode['type'], parentId:string, context?:'shape-label'|'after-slide'): Partial<SceneNode>|undefined {
  if(type==='SLIDE'&&context==='after-slide'){
    const previous=graph.getNode(parentId)
    if(!previous||previous.type!=='SLIDE'||!readTheme(previous))return
    const theme=slideTheme(graph,previous)
    // Keep the template and its paper. A blank slide has its own notes, transitions and media.
    return {...linkedPaint(graph,theme,'paper'),pluginData:withField({pluginData:[]},'theme-v1',theme)}
  }
  if(!['TEXT','RECTANGLE','STAR','ELLIPSE','POLYGON','LINE','SHAPE_WITH_TEXT'].includes(type))return
  const slide=graph.closest(parentId,n=>n.type==='SLIDE')
  if(!slide)return
  const theme=slideTheme(graph,slide)
  if(type==='TEXT'){
    const recent=context==='shape-label'?undefined:recentTextStyle.get(graph)
    const used=recent?.style.ref&&graph.getSharedStyleNode(recent.style.ref,'TEXT')?recent.style:null
    const own=recent?.theme===theme.id&&theme.styles.find(row=>row.id===recent.style.id)
    const style=own||used||textWith(theme,'h3')
    const scale=Math.max(.1,Math.min(slide.width/1920,slide.height/1080))
    return {...textAttributes(style,scale),...linkedPaint(graph,theme,'ink'),
      pluginData:partInfo({text:style.id,scale,color:'ink'})}
  }
  if(type==='LINE'){
    const paint=linkedPaint(graph,theme,'ink').fills[0]
    return {strokes:[{...paint,weight:4,align:'CENTER'}],strokeWeight:4}
  }
  return {...linkedPaint(graph,theme,'yellow'),pluginData:partInfo({color:'yellow'}),strokes:[],cornerRadius:0}
}

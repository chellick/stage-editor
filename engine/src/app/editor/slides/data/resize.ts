import type {Editor} from '@open-pencil/core'
import type {SceneNode} from '@open-pencil/scene-graph'
import {canEditMedia} from '@/app/editor/slides/media/actions'
import {readData,renderData,type DataBlock} from './model'

/** Relayout after a committed resize, never on every pointer movement. The response
 * joins that resize step so a single Undo restores the previous graph and bounds. */
export function syncDataSizes(editor:Editor){
  let updating=false
  return editor.onEditorEvent('history:changed',(reason,step)=>{
    if(updating||!step||(reason!=='record'&&reason!=='join'))return
    const changes=new Map<SceneNode,DataBlock>()
    for(const entry of step.changes){
      if(entry.kind!=='document')continue
      for(const update of entry.change.updated){
        const after=update.fields?.after
        if(!after||after.pluginData||!(after.width||after.height))continue
        const frame=editor.graph.getNode(update.id)
        if(frame?.type!=='FRAME'||!frame.pluginData.length)continue
        const block=readData(frame)
        if(block&&canEditMedia(editor,frame))changes.set(frame,block)
      }
    }
    if(!changes.size)return
    updating=true
    try{
      editor.recordEdit({label:step.label,selection:'keep',joinStep:step},()=>{
        for(const [frame,block] of changes)renderData(editor.graph,frame,block)
      })
      editor.requestRender()
    }finally{updating=false}
  })
}

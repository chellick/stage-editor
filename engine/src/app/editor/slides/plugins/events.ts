import type {EditorStore} from '@/app/editor/session'
import type {PluginEvent,PluginRun} from './interface'

type Change = {
  id:string
  type:'CREATE'|'DELETE'|'PROPERTY_CHANGE'
  parent:string|null
  properties:Set<string>
  origin:'LOCAL'|'REMOTE'
}
const renames:Record<string,string>={fontFamily:'fontName',fontWeight:'fontName',italic:'fontName',text:'characters',pluginData:'pluginData',childIds:'children',parentId:'parent',shapeWithTextType:'shapeType'}

/** A drag can update hundreds of fields before ending. Deliver coalesced events only
 * after the editor has committed the input and never call a plugin recursively. */
export function watchPluginChanges(
  editor:EditorStore,
  runner:PluginRun,
  busy:()=>boolean,
  enqueue:(event:PluginEvent,payload?:unknown)=>void
){
  const graph=editor.graph
  const changes=new Map<string,Change>()
  let selected=false,page=false
  let timer:ReturnType<typeof setTimeout>|undefined
  let disposed=false
  function due(){
    if(!timer&&!disposed)timer=setTimeout(deliver,35)
  }
  function deliver(){
    timer=undefined
    if(disposed||runner.closed||graph!==editor.graph)return
    if(busy()||editor.undo.isRecording||editor.state.editingTextId||editor.state.presentation){
      timer=setTimeout(deliver,120)
      return
    }
    const next=[...changes.values()].filter(item=>!item.parent||item.type==='PROPERTY_CHANGE'||changes.get(item.parent)?.type!==item.type)
    changes.clear()
    const sendSelection=selected,sendPage=page
    page=selected=false
    if(sendPage)enqueue('currentpagechange')
    if(sendSelection)enqueue('selectionchange')
    for(let i=0;i<next.length;i+=400){
      const documentChanges=next.slice(i,i+400).map(({id,type,properties,origin})=>({
        id,type,origin,...(type==='PROPERTY_CHANGE'?{properties:Array.from(properties)}:{})
      }))
      enqueue('documentchange',{documentChanges})
    }
  }
  function remember(id:string,type:Change['type'],parent:string|null,keys:string[]=[]){
    if(changes.size>=16000)return
    const before=changes.get(id)
    if(type==='DELETE'&&before?.type==='CREATE'){changes.delete(id);return}
    if(type==='PROPERTY_CHANGE'&&before?.type==='CREATE')return
    const properties=new Set(before?.properties)
    for(const key of keys)properties.add(renames[key]??key)
    const origin=graph.isWritingOutsideEdits?'REMOTE':'LOCAL'
    changes.set(id,{id,type,parent,origin,properties})
    due()
  }
  function watching(){return !busy()&&runner.listens('documentchange')}
  const release=[
    editor.onEditorEvent('selection:changed',()=>{
      if(!busy()&&runner.listens('selectionchange')){selected=true;due()}
    }),
    editor.onEditorEvent('page:changed',()=>{
      page=runner.listens('currentpagechange')
      selected=runner.listens('selectionchange')
      if(selected||page)due()
    }),
    editor.onEditorEvent('node:created',node=>{
      if(watching()&&!node.internalOnly)remember(node.id,'CREATE',node.parentId)
    }),
    editor.onEditorEvent('node:updated',(id,fields)=>{
      if(!watching())return
      const node=graph.getNode(id)
      if(!node||node.internalOnly)return
      remember(id,'PROPERTY_CHANGE',node.parentId,Object.keys(fields))
    }),
    editor.onEditorEvent('node:deleted',(id,parent)=>{
      if(watching())remember(id,'DELETE',parent)
    }),
    editor.onEditorEvent('node:reparented',(id,_old,parent)=>{
      if(watching())remember(id,'PROPERTY_CHANGE',parent,['parent'])
    }),
    editor.onEditorEvent('node:reordered',id=>{
      if(watching())remember(id,'PROPERTY_CHANGE',graph.getNode(id)?.parentId??null,['parent'])
    })
  ]
  return ()=>{
    disposed=true
    clearTimeout(timer)
    changes.clear()
    for(const stop of release)stop()
  }
}

import {resolveEditorProfile} from '@open-pencil/core'
import type {SceneNode} from '@open-pencil/scene-graph'
import {colorToFill} from '@open-pencil/scene-graph/color'
import {slideRows,slideSettings} from '@open-pencil/scene-graph/slides'
import {artTools,isArtTool,type ArtTool} from '@/app/editor/slides/graphics/tools'
import {stageAction} from '@/app/stage/session'
import {locale,messageStores} from '@open-pencil/vue/i18n'

import type {EditorStore} from '@/app/editor/active-store'
import {containsField,withField} from '@/app/editor/slides/metadata'

export type NativePlugin='numbers'|'progress'|'tidy'|ArtTool
export const builtinActions:NativePlugin[]=[...artTools,'numbers','progress','tidy']

export function pluginName(key:NativePlugin){
  if(isArtTool(key))return messageStores.graphics.get()[key]
  const ru=locale.get()==='ru'
  return {
    numbers:ru?'Нумерация слайдов':'Slide numbers',
    progress:ru?'Индикатор прогресса':'Progress bar',
    tidy:ru?'Разложить выделенное по сетке':'Arrange selection in grid'
  }[key]
}
function positions(nodes:SceneNode[]){
  const sorted=[...nodes].sort((a,b)=>a.y-b.y||a.x-b.x)
  const left=Math.min(...nodes.map(n=>n.x)),top=Math.min(...nodes.map(n=>n.y))
  const width=Math.max(...nodes.map(n=>n.width)),height=Math.max(...nodes.map(n=>n.height))
  const columns=Math.ceil(Math.sqrt(nodes.length))
  return sorted.map((n,i)=>({id:n.id,x:left+(i%columns)*(width+24),y:top+Math.floor(i/columns)*(height+24)}))
}
export function runBuiltin(store:EditorStore,id:NativePlugin){
  const profile=resolveEditorProfile(store.state)
  if(!profile.edits||profile.layerEdits!=='all')return
  if(isArtTool(id)){void stageAction(id);return}
  const {graph,state}=store
  const slides=slideRows(graph,state.currentPageId).flat()
  const label=pluginName(id)
  const ru=locale.get()==='ru'
  const selected=store.selectedNodes.value
  if(id==='tidy'&&(selected.length<2||selected.some(node=>node.locked||node.parentId!==selected[0]?.parentId||node.type.startsWith('SLIDE')))){
    throw Error(ru?'Выберите несколько слоёв в одном контейнере.':'Select at least two unlocked layers with the same parent.')
  }
  store.recordEdit({label,selection:'keep',ownStep:true},()=>{
    if(id==='tidy'){
      for(const {id,x,y} of positions(selected))graph.updateNode(id,{x,y})
      return
    }
    const field='generated-'+id
    const showing=slides.filter(s=>!slideSettings(s)?.skipped&&!s.locked)
    const previous=slides.filter(s=>!s.locked).flatMap(s=>graph.getChildren(s.id).filter(n=>containsField(n,field)))
    for(const node of previous)graph.deleteNode(node.id)
    if(previous.length===showing.length)return
    showing.forEach((s,i)=>{
      const scale=Math.min(s.width,s.height)/1080
      const color=s.fills.find(f=>f.type==='SOLID')?.color
      const dark=color&&.2126*color.r+.7152*color.g+.0722*color.b<.5
      const common={name:label,pluginData:withField({pluginData:[]},field,true)}
      if(id==='numbers'){
        const text=String(i+1).padStart(2,'0')+' / '+String(showing.length).padStart(2,'0')
        graph.createNode('TEXT',s.id,{...common,text,x:s.width-214*scale,y:s.height-76*scale,width:154*scale,height:32*scale,fontSize:24*scale,
          fontFamily:'Inter',fontWeight:550,textAutoResize:'NONE',textAlignHorizontal:'RIGHT',textAlignVertical:'CENTER',
          fills:[colorToFill(dark?'#FFFFFF':'#191919',graph.documentColorSpace)]})
      }else graph.createNode('RECTANGLE',s.id,{...common,x:0,y:s.height-8*scale,width:s.width*(i+1)/showing.length,height:8*scale,
        fills:[colorToFill('#FF5C16',graph.documentColorSpace)]})
    })
  })
  store.requestRender()
}

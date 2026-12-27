import {useDebounceFn} from '@vueuse/core'
import {onScopeDispose,watch,type ComputedRef} from 'vue'
import type {MenuEntry,MenuActionNode} from '@open-pencil/vue/editor/menu-model'
import {useMessages,locale} from '@open-pencil/vue/i18n'
import {useOpenOverlays} from '@open-pencil/vue/lifecycle/overlays'
import {useEditorStore} from '@/app/editor/active-store'
import {isMenuAction} from '@/app/shell/menu/entry'
import {activeTab} from '@/app/tabs'
import {stageHost,type NativeMenuEntry} from './host'
import {onStageCommand} from './session'

/** Keep the application menu in step with the document tab. No layer names,
 * contents or callbacks are needed on the other side of the process boundary. */
export function bindCanvasMenus(items:ComputedRef<MenuEntry[]>){
  const host=stageHost
  if(!host)return
  const store=useEditorStore()
  const t=useMessages('menu')
  const more=useMessages('slideCommands')
  const overlays=useOpenOverlays()
  const actions=new Map<string,MenuActionNode>()
  let last=''
  function convert(entries:MenuEntry[]):NativeMenuEntry[]{
    const out:NativeMenuEntry[]=[]
    for(const entry of entries){
      if(!isMenuAction(entry)){
        if(out.length&&out.at(-1)!==null)out.push(null)
      }else if(entry.sub){
        const children=convert(entry.sub)
        if(children.length)out.push({label:entry.label,children})
      }else if(entry.menuId&&(entry.action||entry.onCheckedChange)){
        actions.set(entry.menuId,entry)
        out.push({id:entry.menuId,label:entry.label,disabled:!!entry.disabled,checked:entry.onCheckedChange?!!entry.checked:undefined})
      }
    }
    if(out.at(-1)===null)out.pop()
    return out
  }
  const active=()=>activeTab.value?.store===store&&!store.state.presentation
  let disposed=false
  const update=()=>{
    if(disposed||!active()){last='';return}
    actions.clear()
    const targets=[t.value.object,t.value.text,t.value.arrange,more.value.vector]
    const groups=items.value.flatMap(entry=>isMenuAction(entry)&&entry.sub&&targets.includes(entry.label)?
      [{label:entry.label,items:convert(entry.sub)}]:[])
    const signature=JSON.stringify([locale.get(),groups])
    if(last===signature)return
    host.menus(locale.get(),groups,store.state.documentKind==='design')
    last=signature
  }
  const later=useDebounceFn(update,90,{maxWait:420})
  watch(()=>[store.state.selectedIds,store.state.currentPageId,store.state.sceneVersion,store.state.focusedSlideId,store.state.nodeEditState,store.state.nodeEditState?.selectedVertexIndices,store.state.editingTextId],()=>void later(),{flush:'post'})
  watch(()=>[active(),t.value.object,more.value.vector],update,{immediate:true,flush:'post'})
  onScopeDispose(()=>{disposed=true})
  onStageCommand(({command,tab})=>{
    if(!command.startsWith('canvas:')||activeTab.value?.id!==tab||!active()||overlays?.holdsKeys())return
    update()
    const item=actions.get(command.slice(7))
    if(!item||item.disabled)return
    if(item.onCheckedChange)item.onCheckedChange(!item.checked)
    else item.action?.()
  })
}

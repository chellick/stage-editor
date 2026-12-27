import {useEventListener} from '@vueuse/core'
import {onScopeDispose} from 'vue'
import {getActiveTabId} from '@/app/tabs'

type Listener=(e:KeyboardEvent)=>void
const active=new Map<string,Listener>()

/** The deck's key bindings precede the design editor. For example ⌘⇧\\
 * collapses the panels in a presentation but splits a design canvas. */
export function bindSlideShortcuts(){
  useEventListener(window,'keydown',event=>{
    if(event instanceof KeyboardEvent)active.get(getActiveTabId())?.(event)
  },{capture:true})
}
export function registerSlideShortcuts(tabId:string,listener:Listener){
  active.set(tabId,listener)
  onScopeDispose(()=>{if(active.get(tabId)===listener)active.delete(tabId)})
}

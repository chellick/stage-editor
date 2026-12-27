<script setup lang="ts">
import {defineAsyncComponent,nextTick,onBeforeUnmount,onDeactivated,onScopeDispose,ref,shallowRef,useTemplateRef,watch} from 'vue'
import {errorMessage} from '@open-pencil/std/errors'
import {useMessages} from '@open-pencil/vue/i18n'
import {useEditorStore} from '@/app/editor/active-store'
import {collectDrop,type DropRequest} from '@/app/editor/slides/plugins/drop'
import {getActiveTabId} from '@/app/tabs'
import {builtinActions,runBuiltin} from '@/app/editor/slides/plugins/builtins'
import {configOf,type Startup} from '@/app/editor/slides/plugins/parameters'
import {watchPluginChanges} from '@/app/editor/slides/plugins/events'
import type {Plugin,PluginPanel,PluginRun,PluginEvent} from '@/app/editor/slides/plugins/interface'
import {installed,lastKey,listPlugins,onPluginRequest} from '@/app/editor/slides/plugins/library'
import {toast} from '@/app/shell/ui'
import {onStageCommand,ownStageCommands,stageError} from '@/app/stage/session'
import PluginPanelView from './PluginPanel.vue'

const PluginInputs=defineAsyncComponent(()=>import('./PluginInputs.vue'))
const configuring=ref(false)
const PluginEditor=defineAsyncComponent(()=>import('./PluginEditor.vue'))
const {tabId}=defineProps<{tabId:string}>()
const store=useEditorStore()
const t=useMessages('plugins')
const script=ref<Plugin>()
const edit=ref(false)
const panel=shallowRef<PluginPanel|null>(null)
const frame=useTemplateRef<InstanceType<typeof PluginPanelView>>('frame')
const logs=ref<string[]>([])
const failed=ref(false)
const busy=ref(false)
let runner:PluginRun|undefined
let version=0
let messages:unknown[]=[]
type Input={value?:unknown;event?:PluginEvent}
let queued:Input[]=[]
let release:(()=>void)|undefined
let mounting=false

function log(value:string){
  if(!value)return
  logs.value=[...logs.value.slice(-59),value.slice(0,2500)]
}
function close(){
  version++
  release?.()
  release=undefined
  mounting=false
  runner?.close()
  runner=undefined
  panel.value=null
  busy.value=false
  messages=[]
  queued=[]
}
function reset(){
  close()
  configuring.value=false
  edit.value=false
  script.value=undefined
  logs.value=[]
  failed.value=false
}
onScopeDispose(store.onEditorEvent('graph:replaced',reset))
watch(()=>store.state.presentation?.id,value=>{if(value&&panel.value)reset()})
onDeactivated(reset)
onBeforeUnmount(reset)

function begin(){
  if(script.value&&configOf(script.value).parameters?.length){configuring.value=true;return}
  void execute(true)
}
function accept(options:Startup){
  configuring.value=false
  void execute(true,{},options)
}
async function execute(start:boolean,input:Input={},options:Startup={}) {
  const item=script.value
  if(!item||busy.value)return
  if(start){close();failed.value=false;logs.value=[]}
  const index=version
  busy.value=true
  try{
    if(start){
      const {makePlugin}=await import('@/app/editor/slides/plugins/runtime')
      if(index!==version)return
      const next=await makePlugin(store,{...item},{
        log,
        position:()=>frame.value?.position()??null,
        timer:value=>{if(index===version&&!busy.value&&panel.value)queue({event:'timer',value})},
        panel:config=>{
          if(index!==version)return
          if(config?.revision!==panel.value?.revision){mounting=true;messages=[]}
          panel.value=config
        },
        post:message=>{
          if(index!==version)return
          if(frame.value&&!mounting)frame.value.post(message)
          else if(messages.length<100)messages.push(message)
        }
      },options)
      if(index!==version){next.close();return}
      runner=next
      await next.start()
      if(index===version&&!next.closed&&panel.value){
        release=watchPluginChanges(store,next,()=>busy.value,(event,value)=>queue({event,value}))
      }
    }else if(input.event)await runner?.notify(input.event,input.value)
    else await runner?.send(input.value)
    if(index!==version)return
    if(start&&installed.value.some(s=>s.id===item.id)){
      localStorage.setItem(lastKey,item.id)
      localStorage.setItem(lastKey+':command',item.command??'')
    }
    if(runner?.closed){
      release?.()
      release=undefined
      panel.value=null
      if(!logs.value.length)log(t.value.ok)
      if(!edit.value)toast.info(logs.value.at(-1)??t.value.ok)
    }else if(panel.value){
      await nextTick()
      mounting=false
      for(const value of messages)frame.value?.post(value)
      messages=[]
    }
  }catch(error){
    if(index!==version)return
    release?.()
    release=undefined
    panel.value=null
    failed.value=true
    log(errorMessage(error))
    if(!edit.value)edit.value=true
  }finally{
    if(index===version){
      busy.value=false
      if(panel.value&&queued.length)void execute(false,queued.shift())
    }
  }
}
function queue(input:Input){
  if(busy.value){if(queued.length<50)queued.push(input);return}
  void execute(false,input)
}
function message(value:unknown){queue({value})}
async function drop(input:DropRequest){
  const run=runner
  if(!run||!run.listens('drop')||busy.value||getActiveTabId()!==tabId)return
  try{
    const graph=store.graph
    const location=await collectDrop(store,input,!!script.value?.design)
    if(!location||busy.value||runner!==run||store.graph!==graph||getActiveTabId()!==tabId)return
    await execute(false,{event:'drop',value:location.payload})
    if(!run.dropConsumed&&!failed.value&&runner===run&&store.graph===graph&&getActiveTabId()===tabId&&!input.fromPanel){
      const {placeFiles}=await import('@/app/document/io/place')
      if(store.graph===graph&&getActiveTabId()===tabId)await placeFiles(store,input.files,location.world)
    }
  }catch(error){stageError(error)}
}
async function stop(){
  const index=version
  if(!busy.value&&runner?.listens('close'))await execute(false,{event:'close'})
  if(version===index)close()
}
function launch(plugin:Plugin,editor:boolean){
  if(busy.value)return
  reset()
  script.value={...plugin}
  edit.value=editor
  if(!editor)begin()
}
ownStageCommands(()=>busy.value)
onPluginRequest(e=>{if(e.tab===tabId)launch(e.script,e.edit)})
onStageCommand(async e=>{
  if(e.tab!==tabId||e.command!=='rerun'||busy.value||edit.value||configuring.value||panel.value||store.state.presentation)return
  try{
    const last=localStorage.getItem(lastKey)
    const builtin=builtinActions.find(id=>id===last)
    if(builtin){runBuiltin(store,builtin);return}
    await listPlugins()
    const saved=installed.value.find(p=>p.id===last)
    if(saved)launch({...saved,command:localStorage.getItem(lastKey+':command')||saved.command},false)
    else toast.info(t.value.notInstalled)
  }catch(error){stageError(error)}
})
</script>
<template>
  <PluginInputs v-if="configuring&&script" :script="script" @close="configuring=false" @run="accept"/>
  <PluginEditor v-if="edit&&script&&!panel" v-model="script" :logs="logs" :failed="failed" :running="busy" @close="reset" @run="begin" @clear="logs=[];failed=false"/>
  <PluginPanelView v-if="panel" :key="panel.revision" ref="frame" :panel="panel" @message="message" @add="drop" @close="stop"/>
  <Teleport to="body">
    <div v-if="busy&&(!edit||panel)" class="fixed inset-0 z-[100] flex cursor-progress items-end justify-center pb-20" :class="panel?'':'bg-black/5'">
      <span v-if="!panel" class="rounded-lg bg-panel px-3 py-2 text-xs text-surface shadow-lg">{{t.running}}</span>
    </div>
  </Teleport>
</template>

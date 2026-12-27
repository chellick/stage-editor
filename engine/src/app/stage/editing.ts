import {computed,ref,shallowRef,watch,type Ref} from 'vue'
import {createActionRegistry,type CollabRoomTransport} from '@open-pencil/collab'
import {slideRows} from '@open-pencil/scene-graph/slides'
import {messageStores} from '@open-pencil/vue/i18n'
import {activeRoom,joinRoom,leaveRoom,roomById,roomForStore,shareDocument} from '@/app/collab/rooms'
import type {RoomSession} from '@/app/collab/session'
import type {EditorStore} from '@/app/editor/active-store'
import {toast} from '@/app/shell/ui'
import {activeTab,getTabForStore} from '@/app/tabs'
import {stageHost,type EditingSession,type EditingEvent,type StageHost} from './host'

interface Collaboration {
  session:EditingSession
  connected:Ref<boolean>
}
type Dialog='host'|'join'|'people'
export const editingDialog=ref<Dialog>()
const connections=shallowRef<Collaboration[]>([])
export const activeEditing=computed(()=>connections.value.find(c=>c.session.roomId===activeRoom.value?.roomId))
export const editingPeople=computed(()=>activeEditing.value?activeRoom.value?.peers.value??[]:[])
export function showEditors(view:Dialog='host'){
  if(!stageHost?.editOpen)return
  editingDialog.value=view==='host'&&activeEditing.value?'people':view
}

function channel(native:StageHost,sharing:Collaboration):CollabRoomTransport{
  const {session,connected}=sharing
  const {id,roomId}=session
  const peers=new Set<string>()
  let left=false
  let join:((id:string)=>void)|undefined
  let leave:((id:string)=>void)|undefined
  const block=4*1024*1024
  let sending=Promise.resolve()
  let receiving=Promise.resolve()
  const actions=createActionRegistry((name,data,peer)=>{
    if(left||!connected.value||!['sync-step1','sync-reply','awareness','yjs-update'].includes(name))return
    sending=sending.then(async()=>{
      if(left||!connected.value)return
      let offset=0
      do{
        const part=data.byteLength<=block&&data.byteLength===data.buffer.byteLength?data:new Uint8Array(data.subarray(offset,offset+block))
        await native.editData(id,name,part,peer,offset,data.byteLength)
        offset+=part.byteLength
      }while(!left&&offset<data.byteLength)
    }).catch(()=>stop('size'))
  })
  function stop(message?:'size'){
    if(left)return
    const room=roomById(roomId)
    if(room)leaveRoom(room)
    else void disconnect()
    const t=messageStores.lanEditing.get()
    if(message)toast.error(t[message])
    else toast.info(room?.hasDocument.value&&session.role==='join'?t.lost:t.ended)
  }
  async function received(event:EditingEvent){
    if(event.id!==id||left)return
    switch(event.type){
      case 'join':if(!peers.has(event.peer)){peers.add(event.peer);join?.(event.peer)}break
      case 'leave':if(peers.delete(event.peer))leave?.(event.peer);break
      case 'data':if(peers.has(event.peer))actions.deliver(event.name,event.data,event.peer);break
      case 'large':{
        if(!peers.has(event.peer)||event.length>256*1024*1024)throw Error('size')
        const bytes=new Uint8Array(event.length)
        for(let i=0;i<bytes.length&&!left;){
          const part=await native.editRead(id,event.file)
          if(!part.byteLength)throw Error('size')
          bytes.set(part,i)
          i+=part.length
        }
        if(!left)actions.deliver(event.name,bytes,event.peer)
        break
      }
      case 'retry':connected.value=false;break
      case 'connected':connected.value=true;break
      case 'end':stop();break
    }
  }
  const release=native.onEditEvent(event=>{
    if(event.id!==id||left)return
    receiving=receiving.then(()=>received(event)).catch(()=>stop('size'))
  })
  async function disconnect(){
    if(left)return
    left=true
    release()
    peers.clear()
    actions.clear()
    connections.value=connections.value.filter(c=>c!==sharing)
    await native.editStop(id).catch(()=>{})
  }
  return {
    makeAction:actions.makeAction,
    onPeerJoin(handler){join=handler;for(const peer of peers)queueMicrotask(()=>handler(peer))},
    onPeerLeave(handler){leave=handler},
    signalingConnected:()=>connected.value&&!left,
    discoveryMs:1500,media:null,leave:disconnect
  }
}
function initialSlide(room:RoomSession){
  const store=room.store
  const stop=watch(room.hasDocument,ready=>{
    if(!ready)return
    stop()
    requestAnimationFrame(()=>{
      if(!getTabForStore(store)||store.state.documentKind!=='slides')return
      const slide=slideRows(store.graph,store.state.currentPageId).flat()[0]
      if(slide&&!store.state.focusedSlideId)store.focusSlide(slide.id)
      store.zoomToFit()
    })
  })
  if(room.hasDocument.value)stop()
  return stop
}
/** The native channel waits for a listener before it releases the first peer or
 * sync packet. Open the document only after a validated invitation connects. */
export async function beginEditing(role:EditingSession['role'],value:string,source?:EditorStore) {
  const native=stageHost
  const t=messageStores.lanEditing.get()
  if(!native)throw Error(t.failed)
  if(role==='host'){
    if(!source||source.state.documentKind!=='slides'||source.state.hostRestrictions.readOnly)throw Error(t.startFailed)
    if(roomForStore(source))throw Error(t.otherRoom)
    let bytes=0
    for(const data of source.graph.images.values())bytes+=data.byteLength
    if(bytes>232*1024*1024)throw Error(t.size)
  }else if(!/^stage-edit:\/\/[0-9.]+:\d{4,5}\/[0-9a-f]{32}#[\w-]{43}$/.test(value.trim()))throw Error(t.invalid)
  const session=await native.editOpen(role,value.trim()).catch(()=>{throw Error(role==='host'?t.startFailed:t.failed)})
  const current={session,connected:ref(true)}
  const bridge=channel(native,current)
  const transport=()=>bridge
  let room:RoomSession|null=null
  try{
    if(roomById(session.roomId))throw Error(t.otherRoom)
    if(role==='host'&&source){
      if(activeTab.value?.store!==source||roomForStore(source))throw Error(t.otherRoom)
      room=shareDocument(source,session.roomId,transport)
    }else{
      room=joinRoom(session.roomId,{tabName:t.loadingDocument,transport})
      if(!room)throw Error(t.failed)
      initialSlide(room)
    }
    connections.value=[...connections.value,current]
    await native.editResume(session.id)
    return room
  }catch{
    if(room)leaveRoom(room)
    await bridge.leave()
    throw Error(role==='host'?t.startFailed:t.failed)
  }
}
export function stopEditing(){
  const room=activeRoom.value
  if(room&&activeEditing.value)leaveRoom(room)
  editingDialog.value=undefined
}

'use strict'
const {randomUUID}=require('node:crypto')
const {hostRoom,joinRoom,decode}=require('./service.cjs')
const {MAX}=require('./frames.cjs')
const BLOCK=4*1024*1024
const {networks}=require('../audience/server.cjs')

function bindEditing(main,bind) {
  const local=process.argv.includes('--editing-loopback-only')
  const rooms=new Map()
  function stopAll(){for(const entry of rooms.values())entry.channel.close()}
  function emit(message){
    if(!main.isDestroyed()&&!main.webContents.isDestroyed()&&!main.webContents.isCrashed())
      main.webContents.send('stage:edit-event',message)
  }
  bind('edit-networks',()=>networks(local))
  bind('edit-open',async (role,value)=>{
    if(!['host','join'].includes(role)||rooms.size>=6)throw Error('limit')
    if(role==='join'){
      const {roomId}=decode(value,local)
      for(const {channel} of rooms.values())if(channel.roomId===roomId)throw Error('duplicate')
    }
    const id=randomUUID()
    const queue=[]
    const downloads=new Map()
    let queued=0,active=false,pending=0
    function deliver(event){
      if(event.type!=='data'){emit({id,...event});return}
      const {name,peer,data}=event
      const length=data.byteLength
      // Never pass a small view backed by a very large socket buffer to IPC.
      if(length<=BLOCK){emit({id,name,peer,type:'data',data:new Uint8Array(data)});return}
      if(length>MAX||pending+length>MAX+BLOCK){rooms.get(id)?.channel.close();return}
      const file=randomUUID()
      downloads.set(file,{data,offset:0})
      pending+=length
      emit({id,type:'large',name,peer,file,length})
    }
    function send(event){
      if(event.type==='end')rooms.delete(id)
      if(active){deliver(event);return}
      if((queued+=event.data?.byteLength??1)>264*1024*1024||queue.length>=2000){
        if(event.type!=='end')rooms.get(id)?.channel.close()
        return
      }
      queue.push(event)
    }
    const channel=(role==='host'?hostRoom:joinRoom)(value,local,send)
    const guard=setTimeout(()=>channel.close(),30000)
    guard.unref()
    rooms.set(id,{channel,
      next(file){
        const item=downloads.get(file)
        if(!item)throw Error('expired')
        const end=Math.min(item.data.byteLength,item.offset+BLOCK)
        const block=new Uint8Array(item.data.subarray(item.offset,end))
        item.offset=end
        if(end===item.data.byteLength){
          downloads.delete(file)
          pending-=end
        }
        return block
      },
      resume(){
      clearTimeout(guard)
      active=true
      for(const event of queue.splice(0))deliver(event)
    }})
    try{
      const link=await channel.ready
      if(!rooms.has(id))throw Error('closed')
      return {id,roomId:channel.roomId,link,role}
    }catch(error){clearTimeout(guard);channel.close();throw error}
  })
  bind('edit-resume',id=>{
    const room=rooms.get(id)
    if(!room)throw Error('closed')
    room.resume()
  })
  bind('edit-read',(id,file)=>{
    const room=rooms.get(id)
    if(!room)throw Error('closed')
    return room.next(file)
  })
  bind('edit-data',(id,name,data,peer,offset,total)=>{
    const room=rooms.get(id)
    if(!room)return
    if(!(data instanceof Uint8Array)||data.byteLength>BLOCK||!Number.isSafeInteger(offset)||offset<0||
       !Number.isSafeInteger(total)||total>MAX||total<offset+data.byteLength)throw Error('size')
    if(!offset&&data.byteLength===total){room.channel.send(name,data,peer);return}
    if(!offset&&total>BLOCK&&data.byteLength===BLOCK&&!room.large){
      room.large={offset:0,total,name,peer,bytes:new Uint8Array(total)}
    }
    const job=room.large
    if(!job||job.offset!==offset||job.total!==total||job.name!==name||job.peer!==peer||!data.byteLength)throw Error('sequence')
    job.bytes.set(data,offset)
    job.offset+=data.byteLength
    if(job.offset===total){
      room.large=undefined
      room.channel.send(name,job.bytes,peer)
    }
  })
  bind('edit-stop',id=>rooms.get(id)?.channel.close())
  main.once('closed',stopAll)
  main.webContents.on('render-process-gone',stopAll)
  main.webContents.on('did-start-navigation',(_,url,inPlace,mainFrame)=>{if(mainFrame&&!inPlace)stopAll()})
  main.webContents.once('destroyed',stopAll)
}
module.exports={bindEditing}

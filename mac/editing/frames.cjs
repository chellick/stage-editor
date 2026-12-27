'use strict'
// Only the four document and cursor actions are routed. A participant cannot
// request host uploads, assistant actions, file commands, audio or app IPC.
const actions=['','yjs-update','sync-step1','sync-reply','awareness']
const JOIN=5, LEAVE=6, END=7, PING=8
const MAX=256*1024*1024
const HEADER=4+1+8
const broadcast='0000000000000000'
const validPeer=id=>typeof id==='string'&&/^[0-9a-f]{16}$/.test(id)

function allowed(op,length){
  if(op===1||op===3)return length<=MAX
  if(op===2||op===4)return length<=2*1024*1024
  return op>=JOIN&&op<=PING&&length===0
}
function write(socket,op,id=broadcast,data){
  if(!socket||socket.destroyed||socket.writableEnded||!validPeer(id))return
  const length=data?.byteLength??0
  if(!allowed(op,length)||socket.writableLength+length>MAX+8*1024*1024){
    socket.destroy()
    return
  }
  const header=Buffer.alloc(HEADER)
  header.writeUInt32BE(length)
  header[4]=op
  header.write(id,5,'hex')
  socket.cork()
  socket.write(header)
  if(length)socket.write(data)
  socket.uncork()
}
// A data event may span several messages or contain only a few header bytes.
// Allocate the body in proportion to bytes received, never to the advertised size.
function read(socket,receive){
  let used=0, parts=[], received=0, count=0, length=0, op=0, id=''
  const head=Buffer.alloc(HEADER)
  let start=Date.now()
  socket.on('data',bytes=>{
    try {
      while(bytes.length&&!socket.destroyed){
        if(used<HEADER){
          const n=Math.min(HEADER-used,bytes.length)
          bytes.copy(head,used,0,n)
          used+=n
          bytes=bytes.subarray(n)
          if(used<HEADER)continue
          if(Date.now()-start>1000){count=0;start=Date.now()}
          length=head.readUInt32BE(0)
          op=head[4]
          id=head.toString('hex',5,HEADER)
          if(!allowed(op,length)||++count>1800){socket.destroy();return}
        }
        const n=Math.min(length-received,bytes.length)
        if(n)parts.push(bytes.subarray(0,n))
        received+=n
        bytes=bytes.subarray(n)
        if(received!==length)continue
        const packet=parts.length===1?parts[0]:Buffer.concat(parts,length)
        used=received=0
        parts=[]
        if(op!==PING)receive(op,id,packet)
      }
    }catch{socket.destroy()}
  })
  socket.setTimeout(50000,()=>socket.destroy())
  socket.setKeepAlive(true,12000)
  socket.setNoDelay(true)
  const timer=setInterval(()=>write(socket,PING),12000)
  timer.unref()
  socket.once('close',()=>clearInterval(timer))
}
module.exports={actions,JOIN,LEAVE,END,broadcast,validPeer,write,read,MAX}

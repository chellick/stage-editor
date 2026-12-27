'use strict'
const tls=require('node:tls')
const net=require('node:net')
const {randomBytes}=require('node:crypto')
const {networks}=require('../audience/server.cjs')
const {actions,JOIN,LEAVE,END,broadcast,validPeer,write,read,MAX}=require('./frames.cjs')

// A fresh random secret for each share, authenticated directly by TLS-PSK.
// The room id is public. The secret never goes into a query, log or disk file.
const cipher='ECDHE-PSK-CHACHA20-POLY1305'
const profile={minVersion:'TLSv1.2',maxVersion:'TLSv1.2',ciphers:cipher}
const privateIP=ip=>net.isIPv4(ip)&&/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip)
const peer=()=>randomBytes(8).toString('hex')
const verify=socket=>socket.getProtocol()==='TLSv1.2'&&socket.getCipher()?.name===cipher
const MAX_GUESTS=8
function decode(text,local=false){
  if(typeof text!=='string'||text.length>220)throw Error('invite')
  const parsed=/^stage-edit:\/\/([0-9.]+):(\d{4,5})\/([a-f0-9]{32})#([A-Za-z0-9_-]{43})$/.exec(text.trim())
  if(!parsed)throw Error('invite')
  const [,host,port,roomId,key]=parsed
  if((local?host!=='127.0.0.1':!privateIP(host))||Number(port)<1024||Number(port)>65535)throw Error('address')
  const psk=Buffer.from(key,'base64url')
  if(psk.length!==32||psk.toString('base64url')!==key)throw Error('key')
  return {host,port:Number(port),roomId,psk}
}
function normalize(name,data,target){
  const op=actions.indexOf(name)
  if(op<=0||!(data instanceof Uint8Array)||data.byteLength>MAX||!validPeer(target))throw Error('data')
  return op
}
function delivered(send,op,id,data){
  send(op===JOIN?{type:'join',peer:id}:op===LEAVE?{type:'leave',peer:id}:
    {type:'data',peer:id,name:actions[op],data:new Uint8Array(data.buffer,data.byteOffset,data.byteLength)})
}

function hostRoom(address,local,send){
  if(!networks(local).some(item=>item.address===address))throw Error('address')
  const roomId=randomBytes(16).toString('hex')
  const self=peer(), psk=randomBytes(32)
  const guests=new Map(), sockets=new Set()
  let stopped=false
  const server=tls.createServer({
    ...profile,
    handshakeTimeout:5500,
    pskCallback:(_socket,id)=>id==='Stage1-'+roomId&&!stopped?psk:null
  })
  server.maxConnections=MAX_GUESTS+4
  server.on('connection',s=>{
    if(stopped||(local?s.remoteAddress!=='127.0.0.1':!privateIP(s.remoteAddress))){s.destroy();return}
    sockets.add(s)
    s.once('close',()=>sockets.delete(s))
    s.on('error',()=>s.destroy())
  })
  function route(from,op,target,data){
    if(from!==self&&(target===broadcast||target===self))delivered(send,op,from,data)
    if(target===broadcast){
      for(const [id,channel] of guests)if(id!==from)write(channel,op,from,data)
    }else if(target!==from&&target!==self){
      write(guests.get(target),op,from,data)
    }
  }
  server.on('secureConnection',socket=>{
    socket.on('error',()=>socket.destroy())
    if(stopped||guests.size>=MAX_GUESTS||!verify(socket)){socket.destroy();return}
    const id=peer()
    socket.once('close',()=>{
      if(!guests.delete(id)||stopped)return
      delivered(send,LEAVE,id)
      for(const other of guests.values())write(other,LEAVE,id)
    })
    read(socket,(op,target,data)=>{
      if(op>=JOIN){socket.destroy();return}
      if(!stopped)route(id,op,target,data)
    })
    write(socket,JOIN,self)
    for(const [other,channel] of guests){
      write(channel,JOIN,id)
      write(socket,JOIN,other)
    }
    guests.set(id,socket)
    delivered(send,JOIN,id)
  })
  function close(){
    if(stopped)return
    stopped=true
    for(const socket of guests.values()){write(socket,END);socket.end()}
    guests.clear()
    server.close()
    setTimeout(()=>{for(const socket of sockets)socket.destroy()},400).unref()
    send({type:'end'})
  }
  const ready=new Promise((resolve,reject)=>{
    server.once('error',()=>{reject(Error('listen'));close()})
    server.listen({host:address,port:0,backlog:12},()=>{
      if(stopped||!server.address()){reject(Error('closed'));return}
      resolve('stage-edit://'+address+':'+server.address().port+'/'+roomId+'#'+psk.toString('base64url'))
    })
  })
  return {roomId,ready,close,send(name,data,target=broadcast){
    const op=normalize(name,data,target)
    if(!stopped)route(self,op,target,data)
  }}
}

function joinRoom(text,local,send){
  const {host,port,roomId,psk}=decode(text,local)
  const peers=new Set()
  let current,stopped=false,connected=false,hadSession=false,attempt=0,retry,resolve,reject
  const ready=new Promise((ok,fail)=>{resolve=ok;reject=fail})
  function close(){
    if(stopped)return
    stopped=true
    clearTimeout(retry)
    current?.destroy()
    if(!hadSession)reject(Error('connect'))
    send({type:'end'})
  }
  function connect(){
    if(stopped)return
    const socket=tls.connect({
      host,port,...profile,
      pskCallback:()=>({identity:'Stage1-'+roomId,psk}),
      // PSK peers have no X.509 hostname. The only configured cipher suite
      // authenticates both peers with the secret in the invitation.
      checkServerIdentity:()=>undefined
    })
    current=socket
    const timeout=setTimeout(()=>socket.destroy(),6500)
    socket.on('error',()=>socket.destroy())
    socket.once('secureConnect',()=>{
      if(!verify(socket)||!socket.authorized){socket.destroy();return}
      read(socket,(op,id,data)=>{
        if(stopped)return
        if(op===END){close();return}
        if(op===JOIN){
          if(peers.size>=MAX_GUESTS||peers.has(id)){socket.destroy();return}
          peers.add(id)
          if(!connected){
            clearTimeout(timeout)
            connected=true
            attempt=0
            if(hadSession)send({type:'connected'})
            else {hadSession=true;resolve(null)}
          }
        }else if(op===LEAVE){peers.delete(id)}
        else if(!peers.has(id))return
        delivered(send,op,id,data)
      })
    })
    socket.once('close',()=>{
      clearTimeout(timeout)
      if(stopped)return
      for(const id of peers)delivered(send,LEAVE,id)
      peers.clear()
      if(!hadSession||attempt>=5){close();return}
      if(connected){connected=false;send({type:'retry'})}
      retry=setTimeout(connect,Math.min(800*2**attempt++,6000))
    })
  }
  connect()
  return {roomId,ready,close,send(name,data,target=broadcast){
    const op=normalize(name,data,target)
    // The Yjs state-vector exchange recovers local edits made during reconnect.
    if(!stopped&&connected)write(current,op,target,data)
  }}
}
module.exports={hostRoom,joinRoom,decode}

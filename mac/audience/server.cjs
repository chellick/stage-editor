'use strict'
const { spotlight } = require('./spotlight.cjs')
const { interactions } = require('./engagement.cjs')
const { createServer } = require('node:http')
const { networkInterfaces } = require('node:os')
const { randomBytes } = require('node:crypto')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const MAX_JOINED=600, MAX_STREAMS=180, MAX_SNAPSHOT=3*1024*1024
const ASSETS=new Map([
  ['', ['index.html','text/html']],
  ['room.js',['room.js','text/javascript']],
  ['spotlight.js',['spotlight.js','text/javascript']],
  ['room.css',['room.css','text/css']]
])
const allowed = ip => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(ip)
const secret=()=>randomBytes(18).toString('base64url')
const label=(s,n)=>typeof s==='string' && s.length<=n

function networks(loopbackOnly=false) {
  if(loopbackOnly)return [{name:'localhost',address:'127.0.0.1'}]
  const found=[]
  for(const [name,addresses] of Object.entries(networkInterfaces())) {
    for(const entry of addresses??[]) {
      if(!entry.internal && entry.family==='IPv4' && allowed(entry.address))
        found.push({name,address:entry.address})
    }
  }
  return found
}

// Project only the fields intended for spectators. No document, page, layer, note,
// local file or speaker-only result is part of this shared state. Private invitations
// and controller tokens are attached separately to their recipients' streams.
function publicState(input) {
  if(input?.paused===true)return {paused:true,polls:[]}
  const {slide,total,polls}=input??{}
  if(!Number.isSafeInteger(slide)||!Number.isSafeInteger(total)||slide<1||total<slide
    ||!Array.isArray(polls)||polls.length>64)throw Error('Invalid audience view')
  return {slide,total,paused:false,polls:polls.map(poll=>{
    const {key,kind,question,choices,tallies}=poll??{}
    if(!Number.isSafeInteger(key)||key<=0||!['poll','alignment','stamps'].includes(kind)||
      !label(question,260)||!Array.isArray(choices)||choices.length>24||
      !choices.every(choice=>label(choice,180)))throw Error('Invalid audience activity')
    const result={key,kind,question,choices:[...choices]}
    if(Array.isArray(tallies)&&tallies.length===choices.length&&tallies.every(n=>Number.isSafeInteger(n)&&n>=0))
      result.tallies=[...tallies]
    return result
  })}
}

function requestHeaders(res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Permissions-Policy','microphone=(), camera=(), geolocation=()')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'")
}
function end(res,code,content='',type='text/plain; charset=utf-8') {
  res.writeHead(code,{'Content-Type':type})
  res.end(content)
}

function startRoom({address,loopbackOnly=false,onVote,onCount,onStop,onInteraction=()=>{}}) {
  if(!networks(loopbackOnly).some(n=>n.address===address))throw Error('Choose a local network')
  const {configure,interact,isBlocked,clear}=interactions(onInteraction)
  const files=new Map()
  for(const [name,[file,type]] of ASSETS)
    files.set(name,{data:readFileSync(join(__dirname,file)),type:type+'; charset=utf-8'})
  const prefix='/'+secret()+'/'
  const cookieName='stage_'+secret().slice(0,8)
  const connections=new Set(),guests=new Map()
  let origin,host,image,revision=0,ended=false,timer,hostHeartbeat=Date.now()
  let view={paused:true,polls:[]}
  const handoff=spotlight({connections,emit:onInteraction,notify:broadcast,token:secret,blocked:isBlocked})
  const server=createServer({requestTimeout:8000,headersTimeout:8000,maxHeaderSize:4096},handle)
  server.maxConnections=360
  server.keepAliveTimeout=3000
  server.maxHeadersCount=40
  server.on('clientError',(_,socket)=>socket.destroy())

  function guestFrom(req) {
    const value=(req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))
    return guests.get(value?.slice(cookieName.length+1))
  }
  function joined() {
    const active=new Set()
    for(const {guest} of connections)if(!isBlocked(guest))active.add(guest.number)
    onCount(active.size,[...active])
  }
  function broadcast() {
    for(const client of connections)send(client)
  }
  function send(client) {
    if(client.res.destroyed)return
    if(client.res.writableLength>128*1024) { client.res.destroy(); return }
    if(isBlocked(client.guest)){
      client.res.write('data: {"blocked":true}\n\n')
      return
    }
    const selected=view.polls.map(p=>client.guest.chosen.get(p.key)??-1)
    client.res.write('data: '+JSON.stringify({...view,revision,selected,guest:client.guest.number,...handoff.state(client)})+'\n\n')
  }
  function stream(res,guest) {
    if(connections.size>=MAX_STREAMS)return end(res,503)
    const client={res,guest}
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Connection':'keep-alive'})
    res.write('retry: 2500\n\n')
    connections.add(client)
    res.once('close',()=>{
      if(connections.delete(client)){
        handoff.disconnect(client)
        joined()
      }
    })
    send(client)
    joined()
  }
  async function ballot(req,res,guest,action) {
    const size=Number(req.headers['content-length'])
    if(!Number.isSafeInteger(size)||size<=0||size>(action==='ask'?1500:512)||req.headers['transfer-encoding']||
       req.headers.origin!==origin||req.headers['content-type']!=='application/json')return end(res,403)
    const now=Date.now()
    if(action==='vote'){
      if(now-guest.last<180)return end(res,429)
      guest.last=now
    }
    const chunks=[]
    for await(const part of req)chunks.push(part)
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if(ended||view.paused||isBlocked(guest)||!body||typeof body!=='object')return end(res,409)
    if(action==='control')return end(res,handoff.control(guest,body,view,revision))
    if(body.revision!==revision)return end(res,409)
    if(action!=='vote')return end(res,interact(guest,action,body,view))
    const {key,index}=body
    const poll=view.polls.find(p=>p.key===key)
    if(!poll||!Number.isInteger(index)||index<0||index>=poll.choices.length)
      return end(res,409)
    const selected=guest.chosen.get(key)===index&&poll.kind!=='stamps'?-1:index
    if(selected<0)guest.chosen.delete(key)
    else guest.chosen.set(key,selected)
    onVote({key,index,voter:guest.id})
    end(res,200,JSON.stringify({selected}),'application/json')
  }
  function handle(req,res) {
    requestHeaders(res)
    if(ended || !host || req.headers.host!==host || !req.url?.startsWith(prefix))return end(res,404)
    if(req.headers.origin && req.headers.origin!==origin)return end(res,403)
    const name=req.url.slice(prefix.length)
    let guest=guestFrom(req)
    if(req.method==='GET' && !name && !guest) {
      if(guests.size>=MAX_JOINED)return end(res,503,'This session is full.')
      const token=secret()
      guest={id:'lan-'+secret(),number:guests.size+1,chosen:new Map(),last:0}
      guests.set(token,guest)
      res.setHeader('Set-Cookie',cookieName+'='+token+'; Path='+prefix+'; HttpOnly; SameSite=Strict; Max-Age=21600')
    }
    if(!guest)return end(res,403)
    if(req.method==='POST' && ['vote','react','ask','control'].includes(name)) {
      if(isBlocked(guest))return end(res,403)
      void ballot(req,res,guest,name).catch(()=>{if(!res.headersSent)end(res,400)})
      return
    }
    if(req.method!=='GET')return end(res,405)
    const asset=files.get(name)
    if(asset)return end(res,200,asset.data,asset.type)
    if(name==='events')return stream(res,guest)
    if(isBlocked(guest))return end(res,403)
    if(image && !view.paused && name==='slide-'+revision+'.jpg')return end(res,200,image,'image/jpeg')
    return end(res,404)
  }
  function publish(input,bytes) {
    if(ended)return
    const next=publicState(input)
    if(next.paused) {image=undefined;revision++}
    else if(bytes) {
      if(!(bytes instanceof Uint8Array)||bytes.length>MAX_SNAPSHOT||bytes[0]!==255||bytes[1]!==216)
        throw Error('Invalid JPEG snapshot')
      image=Buffer.from(bytes)
      revision++
    }else if(!image||next.slide!==view.slide)throw Error('Missing slide snapshot')
    if(configure(input,next))joined()
    handoff.configure(input,next)
    hostHeartbeat=Date.now()
    view=next
    broadcast()
  }
  function close() {
    if(ended)return
    ended=true
    clearInterval(timer)
    handoff.close()
    server.close()
    for(const {res} of connections)res.end('event: ended\ndata: {}\n\n')
    connections.clear()
    guests.clear()
    clear()
    image=undefined
    view={paused:true,polls:[]}
    server.closeIdleConnections()
    setTimeout(()=>server.closeAllConnections(),250).unref()
    onStop()
  }
  const ready=new Promise((resolve,reject)=>{
    server.once('error',error=>{
      reject(error)
      close()
    })
    server.listen({host:address,port:0,exclusive:true},()=>{
      if(ended){server.close(); reject(Error('Session has ended')); return}
      host=address+':'+server.address().port
      origin='http://'+host
      timer=setInterval(()=>{
        if(Date.now()-hostHeartbeat>45000)return close()
        for(const {res} of connections)if(!res.destroyed)res.write(': pulse\n\n')
      },12000)
      timer.unref()
      resolve(origin+prefix)
    })
  })
  return {ready,publish,close,pulse:()=>{hostHeartbeat=Date.now()}}
}

module.exports={networks,startRoom}

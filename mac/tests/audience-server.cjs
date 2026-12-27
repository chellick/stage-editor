'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {startRoom,networks}=require('../audience/server.cjs')

function setup() {
  const events={count:0,votes:[],closed:false}
  const room=startRoom({loopbackOnly:true,address:'127.0.0.1',
    onVote:vote=>events.votes.push(vote),
    onCount:count=>{ events.count=count },
    onStop:()=>{events.closed=true}
  })
  return {room,events}
}
const bytes=Uint8Array.of(255,216,1,2,3,255,217)
const poll={key:1,kind:'poll',question:'Where?',choices:['A','B'],speakerNote:'SECRET'}
const view={slide:1,total:2,polls:[poll],notes:'SECRET'}
async function join(url) {
  const response=await fetch(url)
  assert.equal(response.status,200)
  assert.match(response.headers.get('content-security-policy'),/default-src 'none'/)
  assert.match(await response.text(),/Stage Live/)
  return response.headers.get('set-cookie').split(';')[0]
}
function ballot(url,cookie,data) {
  return fetch(url+'vote',{method:'POST',headers:{cookie,origin:new URL(url).origin,'Content-Type':'application/json'},body:JSON.stringify(data)})
}

test('loopback-only test mode rejects any supplied network address',()=>{
  assert.deepEqual(networks(true),[{name:'localhost',address:'127.0.0.1'}])
  assert.throws(()=>startRoom({address:'0.0.0.0',loopbackOnly:true}),/local network/)
})
test('links are per-session, only the current frame is available, requests are bounded',async t=>{
  const {room,events}=setup()
  t.after(room.close)
  const url=await room.ready
  const cookie=await join(url)
  const headers={cookie}
  const origin=new URL(url).origin
  assert.equal((await fetch(origin)).status,404)
  assert.equal((await fetch(url+'../')).status,404)
  assert.equal((await fetch(url+'room.js')).status,403)
  assert.equal((await fetch(url+'events',{headers:{cookie,origin:'https://example.org'}})).status,403)
  const wrongHost=await new Promise((resolve,reject)=>{
    http.get(url,{headers:{Host:'example.org'}},res=>{res.resume();resolve(res.statusCode)}).on('error',reject)
  })
  assert.equal(wrongHost,404)
  assert.throws(()=>room.publish(view,Uint8Array.of(1)),/JPEG/)
  room.publish(view,bytes)
  assert.deepEqual(new Uint8Array(await(await fetch(url+'slide-1.jpg',{headers})).arrayBuffer()),bytes)
  assert.equal((await ballot(url,cookie,{revision:1,key:1,index:0})).status,200)
  assert.equal(events.votes.length,1)
  assert.equal((await ballot(url,cookie,{revision:1,key:1,index:1})).status,429)
  assert.equal((await ballot(url,cookie,{extra:'a'.repeat(700)})).status,403)
  room.publish({...view,slide:2},bytes)
  assert.equal((await fetch(url+'slide-1.jpg',{headers})).status,404)
  assert.equal((await ballot(url,await join(url),{revision:1,key:1,index:0})).status,409)
  room.publish({paused:true})
  assert.equal((await fetch(url+'slide-2.jpg',{headers})).status,404)
  assert.equal(events.votes.length,1)
  room.close()
  assert.equal(events.closed,true)
  await assert.rejects(fetch(url))
})

test('stream omits private metadata and hidden results, reveals tallies, and ends explicitly',async t=>{
  const {room,events}=setup()
  t.after(room.close)
  const url=await room.ready
  const cookie=await join(url)
  room.publish(view,bytes)
  const response=await fetch(url+'events',{headers:{cookie}})
  const stream=response.body.pipeThrough(new TextDecoderStream()).getReader()
  const first=(await stream.read()).value
  assert.equal(events.count,1)
  assert.match(first,/Where/)
  assert.doesNotMatch(first,/SECRET|tallies/)
  room.publish({...view,polls:[{...poll,tallies:[2,4]}]})
  assert.match((await stream.read()).value,/"tallies":\[2,4\]/)
  room.close()
  assert.match((await stream.read()).value,/event: ended/)
})

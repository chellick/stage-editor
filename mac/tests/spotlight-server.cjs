'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {startRoom}=require('../audience/server.cjs')
const {spotlight}=require('../audience/spotlight.cjs')

const shot=Uint8Array.of(255,216,1,2,3,255,217)
const view={slide:1,total:4,polls:[],private:'HIDDEN',notes:'HIDDEN',progress:{steps:2,played:0,ready:true}}
async function setup(t) {
  const events=[]
  const room=startRoom({loopbackOnly:true,address:'127.0.0.1',
    onVote:()=>{},onCount:()=>{},onInteraction:event=>events.push(event),onStop:()=>{}
  })
  t.after(room.close)
  const url=await room.ready
  const origin=new URL(url).origin
  const frame=(grant=null,patch={},bytes)=>room.publish({...view,controls:{blocked:[],spotlight:grant},...patch},bytes)
  frame(null,{},shot)
  async function guest(sameCookie) {
    const cookie=sameCookie??(await fetch(url)).headers.get('set-cookie').split(';')[0]
    const stream=await fetch(url+'events',{headers:{cookie}})
    const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer=''
    async function read(){
      for(;;){
        const index=buffer.indexOf('\n\n')
        if(index<0){const {value,done}=await reader.read();if(done)throw Error('Missing stream');buffer+=value;continue}
        const line=buffer.slice(0,index)
        buffer=buffer.slice(index+2)
        if(line.startsWith('data: ')){
          assert.doesNotMatch(line,/HIDDEN|notes|progress|private|request|blocked":\[/)
          return JSON.parse(line.slice(6))
        }
      }
    }
    const headers={cookie,origin,'Content-Type':'application/json'}
    async function post(action,ticket,extra={},overrides={}) {
      return (await fetch(url+'control',{method:'POST',headers:{...headers,...overrides},
        body:JSON.stringify({revision:1,action,ticket,...extra})})).status
    }
    const initial=await read()
    return {read,post,cookie,initial,close:()=>reader.cancel()}
  }
  return {events,room,guest,frame}
}

const options={timeout:8000}
test('only the accepting tab of the invited browser receives a private controller',options,async t=>{
  const {events,frame,guest}=await setup(t)
  const first=await guest(),second=await guest(),third=await guest(),tab=await guest(second.cookie)
  assert.deepEqual([first,second,third,tab].map(g=>g.initial.guest),[1,2,3,2])
  assert.equal(first.initial.control,undefined)
  assert.equal(await first.post('accept',''),403)
  const grant={guest:2,request:1}
  frame(grant)
  const offer=(await second.read()).control
  assert.equal(offer.state,'offer')
  const alternate=(await tab.read()).control
  assert.notEqual(alternate.ticket,offer.ticket)
  assert.equal((await first.read()).control,undefined)
  assert.equal((await third.read()).control,undefined)
  assert.equal(await first.post('accept',offer.ticket),403)
  assert.equal(await second.post('next',offer.ticket),409)
  assert.equal(await second.post('accept',offer.ticket,{}, {origin:'https://example.org'}),403)
  assert.equal(await second.post('accept',offer.ticket),200)
  const {ticket,state}= (await second.read()).control
  assert.equal(state,'live')
  assert.notEqual(ticket,offer.ticket)
  assert.equal(await tab.post('accept',alternate.ticket),403)
  assert.equal(await second.post('pulse',offer.ticket),403)
  for(const viewer of [first,third,tab]) {
    const message=await viewer.read()
    assert.equal(message.control,undefined)
    assert.equal(message.presenter,2)
    assert(!JSON.stringify(message).includes(ticket))
  }
  assert.equal(await first.post('next',ticket),403)
  assert.equal(await second.post('pulse',ticket),200)
  for(const action of ['stop','open','notes','pause','block','slide','export','previous'])
    assert.equal(await second.post(action,ticket),409)
  for(const target of [-1,0,1,5,1.3,'2',{}])assert.equal(await second.post('jump',ticket,{target}),409)
  assert.equal(await second.post('next',ticket,{revision:2}),409)
  assert.equal(await second.post('next',ticket,{text:'HIDDEN',request:8,guest:1,target:3}),200)
  assert.equal(await second.post('next',ticket),409)
  assert.deepEqual(events,[
    {type:'spotlight',status:'accepted',guest:2,request:1},
    {type:'navigate',action:'next',guest:2,request:1,slide:1,played:0}
  ])
  frame(grant,{progress:{played:1,steps:2,ready:false}},shot)
  assert.equal(await second.post('next',ticket,{revision:2}),409)
  frame(grant,{progress:{played:1,steps:2,ready:true}})
  await new Promise(resolve=>setTimeout(resolve,190))
  assert.equal(await second.post('jump',ticket,{revision:2,target:4}),200)
  assert.deepEqual(events.at(-1),{type:'navigate',guest:2,request:1,slide:1,played:1,action:'jump',target:4})
  frame(grant,{slide:4,progress:{played:0,steps:0,ready:true}},shot)
  assert.equal(await second.post('next',ticket,{revision:3}),409)
  assert.equal(await second.post('release',ticket),200)
  assert.equal(await second.post('pulse',ticket),403)
  assert.equal(events.at(-1).status,'released')
})

test('declining, leaving, blocking, host revocation and pausing cannot restore a previous grant',options,async t=>{
  const {events,frame,guest}=await setup(t)
  const a=await guest(),b=await guest()
  const invitation={guest:1,request:1}
  frame(invitation)
  const offered=(await a.read()).control
  await b.read()
  assert.equal(await a.post('decline',offered.ticket),200)
  assert.equal(events.at(-1).status,'declined')
  await a.read();await b.read()
  frame(invitation)
  assert.equal((await a.read()).control,undefined)
  assert.equal(await a.post('accept',offered.ticket),403)
  await b.read()
  frame({guest:1,request:2})
  assert.equal(await a.post('accept',(await a.read()).control.ticket),200)
  const {ticket}=(await a.read()).control
  await b.read(); await b.read()
  await a.close()
  assert.equal((await b.read()).presenter,undefined)
  assert.equal(events.at(-1).status,'ended')
  const reopened=await guest(a.cookie)
  assert.equal(reopened.initial.control,undefined)
  assert.equal(await reopened.post('next',ticket),403)
  frame({guest:2,request:3})
  const pending=(await b.read()).control
  frame(null)
  assert.equal((await b.read()).control,undefined)
  assert.equal(await b.post('accept',pending.ticket),403)
  frame({guest:2,request:4})
  assert.equal(await b.post('accept',(await b.read()).control.ticket),200)
  const key=(await b.read()).control.ticket
  frame(null,{controls:{blocked:[2],spotlight:{guest:2,request:4}}})
  assert.deepEqual(await b.read(),{blocked:true})
  assert.equal(await b.post('next',key),403)
  frame({guest:2,request:4})
  assert.equal((await b.read()).control,undefined)
  frame({guest:2,request:5})
  const next=(await b.read()).control
  frame(null,{paused:true})
  assert.equal((await b.read()).control,undefined)
  frame({guest:2,request:5},{},shot)
  assert.equal((await b.read()).control,undefined)
  assert.equal(await b.post('accept',next.ticket),403)
})

test('expired invites and missed controller pulses require a fresh invitation',t=>{
  let now=0,key=0
  const events=[]
  const client={guest:{number:1},res:{destroyed:false}}
  const api=spotlight({emit:e=>events.push(e),clock:()=>now,token:()=>String(++key),
    notify:()=>{},connections:new Set([client]),blocked:()=>false})
  t.after(api.close)
  const invite=request=>api.configure({...view,controls:{spotlight:{guest:1,request}}},view)
  const send=action=>api.control(client.guest,{ticket:api.state(client).control?.ticket,revision:1,action},view,1)
  invite(1)
  now+=46000
  assert.equal(send('accept'),403)
  assert.equal(events.at(-1).status,'expired')
  invite(2)
  assert.equal(send('accept'),200)
  now+=18000
  assert.equal(send('pulse'),200)
  now+=12000
  assert.equal(send('pulse'),200)
  now+=26000
  assert.equal(send('next'),403)
  assert.equal(events.at(-1).status,'expired')
  invite(2)
  assert.deepEqual(api.state(client),{})
})

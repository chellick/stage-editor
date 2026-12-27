'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {startRoom}=require('../audience/server.cjs')

const image=Uint8Array.of(255,216,1,2,3,255,217)
const poll={key:1,kind:'poll',question:'Where?',choices:['A','B']}
const view={slide:1,total:2,polls:[poll],notes:'PRIVATE'}
async function setup(t) {
  const events={count:0,votes:[],active:[],messages:[]}
  const room=startRoom({loopbackOnly:true,address:'127.0.0.1',
    onVote:vote=>events.votes.push(vote),
    onCount:(count,active)=>{events.count=count;events.active=active},
    onInteraction:event=>events.messages.push(event),
    onStop:()=>{}
  })
  t.after(room.close)
  const url=await room.ready
  const origin=new URL(url).origin
  const state={blocked:[],questions:true,reactions:true,feature:null,notes:'PRIVATE'}
  const frame=(patch,bytes)=>room.publish({...view,controls:{...state,...patch}},bytes)
  frame({},image)
  async function guest() {
    const cookie=(await fetch(url)).headers.get('set-cookie').split(';')[0]
    const stream=await fetch(url+'events',{headers:{cookie}})
    const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer=''
    async function read(){
      for(;;){
        const index=buffer.indexOf('\n\n')
        if(index<0){const {value,done}=await reader.read();if(done)throw Error('Missing stream');buffer+=value;continue}
        const line=buffer.slice(0,index)
        buffer=buffer.slice(index+2)
        if(line.startsWith('data: '))return JSON.parse(line.slice(6))
      }
    }
    const headers={cookie,origin,'Content-Type':'application/json'}
    async function post(name,data,overrides={}) {
      return (await fetch(url+name,{method:'POST',headers:{...headers,...overrides},body:JSON.stringify({revision:1,...data})})).status
    }
    async function jpeg(){
      return (await fetch(url+'slide-1.jpg',{headers:{cookie}})).status
    }
    return {read,post,jpeg}
  }
  return {events,room,guest,frame}
}

test('host approval is the only way to publish a received question',async t=>{
  const {guest,events,frame}=await setup(t)
  const one=await guest()
  const two=await guest()
  assert.equal((await one.read()).guest,1)
  assert.equal((await two.read()).guest,2)
  assert.equal(await one.post('ask',{text:'Как\nдела? \u202e <script>'}),200)
  assert.deepEqual(events.messages,[{type:'question',number:1,text:'Как дела? <script>',guest:1,slide:1}])
  frame({feature:'PRIVATE',answer:'PRIVATE'})
  assert.doesNotMatch(JSON.stringify(await two.read()),/Как|PRIVATE|answer|feature|blocked|active|controls/)
  frame({feature:1})
  assert.equal((await two.read()).feature,'Как дела? <script>')
  frame({feature:1,questions:false})
  assert.equal((await two.read()).feature,undefined)
  assert.equal(await two.post('ask',{text:'Hello?'}),409)
  assert.equal(await two.post('react',{kind:'clap'}),200)
  assert.deepEqual(events.messages[1],{guest:2,slide:1,type:'reaction',kind:'clap'})
})

test('blocking applies to frames, votes and questions for just the indicated browser session',async t=>{
  const {guest,events,frame}=await setup(t)
  const one=await guest()
  const two=await guest()
  await one.read()
  await two.read()
  assert.deepEqual(events.active,[1,2])
  assert.equal(await one.post('ask',{text:'A question?'}),200)
  frame({feature:1,blocked:[1]})
  assert.deepEqual(await one.read(),{blocked:true})
  const peer=await two.read()
  assert.equal(peer.guest,2)
  assert.equal(peer.feature,undefined)
  assert.deepEqual(events.active,[2])
  assert.equal(await one.jpeg(),403)
  assert.equal(await two.jpeg(),200)
  for(const action of ['vote','react','ask'])assert.equal(await one.post(action,{key:1,index:0,text:'OK',kind:'clap'}),403)
  assert.equal(await two.post('vote',{key:1,index:0}),200)
  frame({blocked:[]})
  assert.equal((await one.read()).guest,1)
  assert.deepEqual(events.active,[1,2])
  assert.equal(await one.jpeg(),200)
})
test('input, stale frames and reaction floods are bounded independently of poll votes',async t=>{
  const {guest,events,frame,room}=await setup(t)
  const one=await guest()
  assert.equal(await one.post('ask',{text:'Hi'},{origin:'https://example.org'}),403)
  assert.equal(await one.post('ask',{text:'Hi'},{'Content-Type':'text/plain'}),403)
  assert.equal(await one.post('ask',{text:'?'.repeat(1600)}),403)
  for(const text of ['?'.repeat(241),'   ',undefined,42])assert.equal(await one.post('ask',{text}),409)
  assert.equal(await one.post('react',{kind:'💀'}),409)
  assert.equal(await one.post('react',{kind:'heart',revision:2}),409)
  assert.equal(await one.post('react',{kind:'heart'}),200)
  assert.equal(await one.post('react',{kind:'heart'}),429)
  assert.equal(await one.post('vote',{key:1,index:0}),200)
  assert.equal(await one.post('ask',{text:'Q'}),200)
  assert.equal(await one.post('ask',{text:'Q'}),429)
  frame({reactions:false})
  assert.equal(await one.post('react',{kind:'sparkle'}),409)
  room.publish({paused:true})
  assert.equal(await one.post('react',{kind:'clap',revision:2}),409)
  assert.equal(events.messages.length,2)
})

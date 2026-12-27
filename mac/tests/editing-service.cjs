'use strict'
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const {randomBytes}=require('node:crypto')
const {hostRoom,joinRoom,decode}=require('../editing/service.cjs')
const loop='127.0.0.1'
async function main(){
  const events=[[],[],[]]
  const listener=i=>event=>events[i].push(event)
  const host=hostRoom(loop,true,listener(0))
  const rooms=[host]
  try{
    const url=await host.ready
    assert.throws(()=>decode(url,false))
    assert.throws(()=>decode(url.replace(loop,'example.com'),true))
    assert.throws(()=>decode(url.replace(loop,'8.8.8.8'),false))
    const invalid=joinRoom(url.split('#')[0]+'#'+randomBytes(32).toString('base64url'),true,()=>{})
    await assert.rejects(invalid.ready)
    assert.equal(events[0].length,0)
    for(const i of [1,2]){
      const channel=joinRoom(url,true,listener(i))
      rooms.push(channel)
      await channel.ready
    }
    await delay(120)
    const [main,a,b]=events
    assert.deepEqual(events.map(list=>list.length),[2,2,2])
    const payload=randomBytes(4*1024*1024+7)
    for(const action of ['yjs-update','awareness','sync-step1','sync-reply']){
      rooms[1].send(action,Buffer.from(action))
    }
    rooms[1].send('sync-reply',payload,a[1].peer)
    for(let i=0;i<60&&b.length<7;i++)await delay(60)
    assert.equal(main.length,6)
    assert.equal(a.length,2)
    assert.equal(b.length,7)
    assert.equal(main[2].peer,main[0].peer)
    assert.equal(main[3].name,'awareness')
    assert.deepEqual(Buffer.from(b.at(-1).data),payload)
    host.send('awareness',new Uint8Array([0,5,11]),main[0].peer)
    await delay(50)
    assert.equal(a.length,3);assert.equal(b.length,7)
    assert.throws(()=>host.send('upload',new Uint8Array([123])))
    rooms[2].close()
    await delay(100)
    assert.equal(a.at(-1).type,'leave')
    host.close()
    await delay(100)
    assert.equal(a.at(-1).type,'end')
    console.log('Verified TLS room, invitation checks, two peers, directed and broadcast messages, 4 MiB transfer, leaving and explicit host stop')
  }finally{for(const r of rooms)r.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

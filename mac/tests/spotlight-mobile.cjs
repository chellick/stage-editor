'use strict'
const {readFileSync}=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const {root}=require('./harness.cjs')
const {guests,eventually,hidden,photo,ready,slide,fits}=require('./spotlight-clients.cjs')
const {startRoom}=require('../audience/server.cjs')

async function run(){
 const image=readFileSync(path.join(root,'engine/public/orbit-cover.jpg'))
 const steps=[2,0,0]
 let grant=null,count=0,index=0,played=0,session
 const commands=[]
 const room=startRoom({address:'127.0.0.1',loopbackOnly:true,
   onCount:n=>{count=n},onVote:()=>{},onStop:()=>{},
   onInteraction(event){
     commands.push(event.type==='spotlight'?event.status:event.action)
     if(event.type==='spotlight'&&event.status!=='accepted')grant=null
     if(event.type!=='navigate')return
     update(false)
     if(event.action==='jump'){
       index=event.target-1
       played=0
     }else if(event.action==='next'){
       if(played<steps[index])played++
       else {index++;played=0}
     }else if(played>0)played--
     else {index--;played=steps[index]}
     setTimeout(()=>update(true,image),310)
   }
 })
 function update(ready=true,bytes){
   room.publish({slide:index+1,total:3,polls:[],progress:{ready,steps:steps[index],played},
     controls:{blocked:[],spotlight:grant}},bytes)
 }
 const url=await room.ready
 try{
  update(true,image)
  session=await guests(url)
  const a=await session.guest(),b=await session.guest('ru-RU',320,691),c=await session.guest('en-US',852,393,'dark')
  await eventually(()=>count===3,'three viewers')
  grant={request:1,guest:2}
  update()
  await b.locator('#accept').waitFor()
  await hidden(a,'#invite')
  await hidden(c,'#invite')
  await b.locator('#accept').click()
  await ready(b,0)
  await fits(b)
  await photo(b,'small')
  await b.locator('#next').tap()
  await ready(b,1)
  await b.keyboard.press('ArrowRight')
  await ready(b,2)
  await b.locator('#next').tap()
  await slide(a,2)
  await b.locator('#previous').tap()
  await ready(b,2)
  await b.locator('#number').fill('3')
  await b.locator('#number').press('Enter')
  await slide(a,3)
  assert(await b.locator('#next').isDisabled())
  await b.locator('#release').tap()
  await hidden(b,'#remote')
  grant={request:2,guest:3}
  update()
  await c.locator('#accept').tap()
  await c.locator('#remote').waitFor()
  await fits(c)
  await photo(c,'landscape')
  await c.close()
  await eventually(()=>count===2&&!grant,'revocation')
  await hidden(a,'#controller')
  assert.deepEqual(commands,['accepted','next','next','next','previous','jump','released','accepted','ended'])
  assert.deepEqual(session.errors,[])
  assert.deepEqual(session.network,[])
  console.log('Mobile and keyboard commands PASS',commands,'in three isolated contexts')
 }catch(error){
  console.log('Client errors',session?.errors,session?.posted,commands)
  throw error
 }finally{
  room.close()
  await delay(30)
  await session?.close()
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})

'use strict'
const path = require('node:path')
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')
const { launch, root } = require('./harness.cjs')

// Generate the standalone fixtures with sh mac/tests/media-fixtures.sh --large.
async function run(){
 const size = process.argv.includes('--500') ? 500 : 100
 const source=path.join(root,'engine/scratch/media/large/test-'+size+'.deck')
 const {app,win,id,errors,network,shot,openFile,finish,menu,profile}=await launch({
   name:'media-history-'+size,packaged:process.argv.includes('--release')
 })
 const notes=id('slide-notes-field')
 const first='Clip before correction'
 const last='Last-minute edit'
 const library=id('version-library')
 const rows=win.locator('[data-version]')
 const metrics=[]
 let measuring=false
 async function measure(){
   if(measuring)return
   measuring=true
   try{
     const sample=await app.evaluate(({app})=>{
       const list=app.getAppMetrics()
       const sum=entries=>Math.round(entries.reduce((n,entry)=>n+entry.memory.workingSetSize,0)/1024)
       return {renderer:sum(list.filter(entry=>entry.type==='Tab')),all:sum(list)}
     })
     metrics.push(sample)
   }finally{measuring=false}
 }
 const timer=setInterval(()=>measure().catch(()=>{}),100)
 async function timed(label,fn){
   const start=performance.now()
   metrics.length=0
   await win.evaluate(()=>{
     let last=performance.now()
     const frames=window.stageFrames=[]
     function tick(now){
       if(window.stageFrames!==frames)return
       if(now>last)frames.push(now-last)
       last=now
       requestAnimationFrame(tick)
     }
     requestAnimationFrame(tick)
   })
   await fn()
   const ms=Math.round(performance.now()-start)
   await delay(110)
   const frame=await win.evaluate(()=>{
     const values=window.stageFrames.sort((a,b)=>a-b)
     window.stageFrames=null
     return {count:values.length,max:Math.round(values.at(-1)),p95:Math.round(values[Math.floor(.95*values.length)])}
   })
   console.log(label,JSON.stringify({ms,peakRendererMiB:Math.max(...metrics.map(m=>m.renderer)),
      peakAppMiB:Math.max(...metrics.map(m=>m.all)),end:metrics.at(-1),frame}))
 }
 async function create(name){
   await notes.fill(name)
   await notes.blur()
   await timed('Version '+name,async()=>{
     await menu('Save to version history…')
     await id('version-name').fill(name)
     await id('save-version').click()
     await win.waitForFunction(name=>document.querySelector('[data-test-id=version-heading]')?.textContent===name,name)
   })
 }
 try{
   win.setDefaultTimeout(25000)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
   await id('deck-tools').waitFor()
   await delay(300)
   console.log('Profile',profile,'sample',size)
   await timed('Open',async()=>{
     await openFile(source)
     await win.waitForFunction(()=>/test/i.test(document.querySelector('[data-test-id=stage-bar] [role=tab][aria-selected=true]')?.innerText??'')&&!document.querySelector('[data-test-id=loading-file]'))
     await win.locator('[data-slide-id]').first().click()
   })
   await create(first)
   await win.keyboard.press('Escape')
   await library.waitFor({state:'hidden'})
   await create(last)
   const stored=await win.evaluate(async()=>{
     const db=await new Promise((ok,no)=>{const r=indexedDB.open('stage-slide-versions');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
     const read=name=>new Promise((ok,no)=>{const r=db.transaction(name).objectStore(name).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
     const all=await read('history'),chunks=await read('chunks')
     db.close()
     return {history:all.length,total:all.reduce((a,b)=>a+b.size,0),stored:chunks.reduce((a,b)=>a+b.size,0),parts:chunks.length}
   })
   console.log('Stored',stored)
   assert.equal(stored.history,2)
   assert(stored.stored<stored.total*.6)
   await rows.filter({hasText:first}).click()
   await timed('Restore',async()=>{
     await id('restore-version').click()
     await id('version-confirm').click()
     await library.waitFor({state:'hidden'})
     await win.waitForFunction(first=>document.querySelector('[data-test-id=slide-notes-field]')?.value===first,first)
   })
   await timed('Play restored',async()=>{
     await id('deck-play').click()
     await id('slides-present-current').click()
     await id('slides-presentation').waitFor()
     const overlay=win.locator('[data-slot=media-control]').first()
     await overlay.getByRole('button',{name:'Play or pause'}).click({position:{x:12,y:12}})
     await win.waitForFunction(()=>[...document.querySelectorAll('video')].some(v=>v.currentTime>1.15&&!v.paused&&v.videoWidth===1280))
   })
   await win.keyboard.press('Escape')
   await id('slides-presentation').waitFor({state:'hidden'})
   await menu('Show version history')
   await win.waitForFunction(()=>document.querySelectorAll('[data-version]').length===3)
   await shot('stage-video-history-'+size)
   assert.deepEqual(errors,[])
   assert.deepEqual(network,[])
 }catch(error){
   await shot('media-history-error').catch(()=>{})
   throw error
 }finally{
   clearInterval(timer)
   await finish()
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})

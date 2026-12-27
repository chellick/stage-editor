'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const {mkdtempSync,statSync}=require('node:fs')
const path=require('node:path')
const {setTimeout:pause}=require('node:timers/promises')
const assert=require('node:assert/strict')
const root=mkdtempSync(path.join(tmp,'recovery-check-'))
const dest=path.join(root,'After restart.deck')
const label='Личный черновик после тестового обрыва'
async function waitFor(fn){
 for(let attempt=0;attempt<130;attempt++){if(await fn())return;await pause(60)}
 throw Error('Wait failed '+fn.toString())
}
async function phase(which,profile){
 const h=await launch({profile,name:'recovery-'+which,packaged:process.argv.includes('--release'),locale:'ru'})
 const {app,win,id,menu,shot,errors,network,finish,saveTo,openFile}=h
 const cards=id('home-recovery').locator('[data-slot="document-entry"]')
 const note=id('slide-notes-field')
 const count=()=>win.locator('[data-slide-id]').count()
 let exited=false
 const recoverCount=()=>win.evaluate(async()=>{
    if(!(await indexedDB.databases()).some(x=>x.name==='open-pencil-recovery'))return []
    const db=await new Promise((ok,no)=>{
      const r=indexedDB.open('open-pencil-recovery')
      r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)
    })
    try{
       return await new Promise((ok,no)=>{
         const r=db.transaction('meta').objectStore('meta').getAll()
         r.onsuccess=()=>ok(r.result.map(v=>[v.documentName,v.byteLength]));r.onerror=()=>no(r.error)
       })
    }finally{db.close()}
 })
 try{
    win.setDefaultTimeout(5800)
    await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
    await note.waitFor({timeout:18000})
    if(which===1){
       await menu('Open example deck')
       await waitFor(async()=>await count()===6)
       await note.fill(label)
       await note.blur()
       const start=Date.now()
       await waitFor(async()=> (await recoverCount()).some(row=>row[1]>4500000))
       console.log('Auto recovery snapshot',await recoverCount(),Date.now()-start,'ms')
       await pause(500)
       assert.deepEqual(network,[])
       assert.deepEqual(errors,[])
       const ended=app.waitForEvent('close',{timeout:10000})
       // Only the isolated test instance exits, bypassing normal window close and unload.
       await app.evaluate(({app})=>{setTimeout(()=>app.exit(77),120)})
       await ended
       exited=true
       await pause(380)
    }else if(which===2){
       await id('stage-bar').getByRole('tab').first().click()
       await id('stage-example').waitFor()
       await cards.first().waitFor()
       assert.equal(await cards.count(),1)
       console.log('Recovery card',await cards.first().innerText())
       await waitFor(async()=>await cards.first().locator('img').evaluate(i=>i.naturalWidth)>0)
       await shot('recovery-home')
       await cards.first().locator('[data-slot="trigger"]').first().click()
       await waitFor(async()=>await count()===6&&await note.inputValue()===label)
       await shot('recovery-restored')
       const result=JSON.parse(await execute(h,`const slides=figma.getSlideGrid().flat()
       console.log(JSON.stringify({n:slides.length,clip:stage.getPlayback(slides[0])?.duration,chart:slides.some(s=>s.children.some(c=>stage.getData(c)?.type==='chart'))}))`))
       console.log('Restored',result)
       assert.equal(result.n,6)
       assert.equal(result.clip,8)
       await saveTo(dest)
       await menu('Save')
       await waitFor(()=>statSync(dest,{throwIfNoEntry:false})?.size>4500000)
       await menu('Close tab')
       await waitFor(async()=>!(await recoverCount()).length)
    }else{
       await id('stage-bar').getByRole('tab').first().click()
       await id('stage-example').waitFor()
       await pause(360)
       assert.equal(await cards.count(),0)
       await openFile(dest)
       await waitFor(async()=>await count()===6&&await note.inputValue()===label)
       console.log('Recovered file reopened. No recovery entry remained after save.')
    }
    assert.deepEqual(network,[])
    assert.deepEqual(errors,[])
    return h.profile
 }catch(e){if(!exited){console.log((await win.locator('body').innerText()).slice(-800),await recoverCount());await shot('recovery-failed').catch(()=>{})}throw e}
 finally{if(!exited)await finish()}
}
async function run(){
 const p=await phase(1)
 for(let i=2;i<=3;i++)await phase(i,p)
}
run().catch(e=>{console.error(e);process.exitCode=1})

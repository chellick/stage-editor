'use strict'
const assert=require('node:assert/strict')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const {mkdtempSync}=require('node:fs')
const {setTimeout:delay}=require('node:timers/promises')
const {launch,evidence,root,tmp}=require('./harness.cjs')
async function eventually(fn,label,timeout=9000){
  const max=Date.now()+timeout
  do{ if(await fn())return; await delay(50) }while(Date.now()<max)
  throw Error('Timed out waiting for '+label)
}
async function run(){
 const dir=mkdtempSync(path.join(tmp,'speaker-'))
 const sample=path.join(dir,'Keynote.deck')
 execFileSync('bun',['-e',"import {makeOfflineDeck} from './tests/helpers/export/offline-deck.ts'; await Bun.write(process.argv[1],await makeOfflineDeck())",sample],{cwd:path.join(root,'engine')})
 const {win,id,app,errors,network,shot,openFile,menu,finish}=await launch({
   name:'presenter-links',packaged:process.argv.includes('--release')
 })
 let speaker
 const snap=label=>speaker.screenshot({path:path.join(evidence,label+'.png'),animations:'disabled',scale:'css',timeout:8500})
 try{
   win.setDefaultTimeout(7500)
   await id('deck-tools').waitFor({timeout:18000})
   await openFile(sample)
   await eventually(async()=>await win.locator('[data-slide-id]').count()===4,'fixture deck')
   await win.locator('[data-slide-id]').first().click()
   await menu('Present with notes')
   const stage=id('slides-presentation')
   await stage.waitFor()
   await eventually(()=>app.windows().some(page=>page.url().includes('/pages/presenter.html#')),'presenter popup')
   speaker=app.windows().find(page=>page.url().includes('/pages/presenter.html#'))
   speaker.setDefaultTimeout(6500)
   const tool=key=>speaker.locator('[data-test-id="'+key+'"]')
   const notes=tool('presenter-notes')
   const current=tool('presenter-current')
   const counter=tool('presenter-counter')
   await eventually(async()=>await counter.innerText()==='1 of 3','first presented slide')
   assert.match(await notes.innerText(),/DO NOT SHARE <\/script>/)
   assert(!(await stage.innerText()).includes('DO NOT SHARE'))
   assert(!(await speaker.locator('body').innerText()).includes('PRIVATE SKIPPED'))
   await eventually(()=>current.evaluate(el=>el.complete&&el.naturalWidth===1280&&!!el.dataset.composite),'settled current page')
   await eventually(()=>speaker.locator('nav img').evaluateAll(els=>els.length===3&&els.every(img=>img.naturalWidth>0)),'visible filmstrip images')
   await stage.locator('[data-slide-link=URL]').first().waitFor()
   for(const name of ['Jump to start','Go home']){
     await speaker.keyboard.press('End')
     await eventually(async()=>await counter.innerText()==='3 of 3','third slide')
     await stage.locator('[data-slide-link=URL]').first().waitFor()
     await stage.getByRole('button',{name,exact:true}).first().click()
     await eventually(async()=>await counter.innerText()==='1 of 3','click '+name)
   }
   await speaker.keyboard.press('Escape')
   await stage.waitFor({state:'hidden'})
   await speaker.getByText('The presentation has ended').waitFor()
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
   console.log('Projector hyperlinks: jump by shape and text plus URL affordance verified.')
 }catch(error){
   await shot('stage-presenter-links-error').catch(()=>{})
   if(speaker){
     await snap('stage-presenter-links-error-window').catch(()=>{})
     console.log('Speaker',(await speaker.locator('body').innerText().catch(()=>'' )).slice(-600))
   }
   console.log('Projector',(await win.locator('body').innerText()).slice(-800))
   throw error
 }finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

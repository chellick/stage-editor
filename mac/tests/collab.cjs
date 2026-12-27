'use strict'
const {mkdtempSync,statSync}=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
async function run(){
 const option={args:['--editing-loopback-only'],packaged:process.argv.includes('--release')}
 const host=await launch({...option,name:'collab-host',locale:'en-US'})
 const guest=await launch({...option,name:'collab-guest',locale:'ru'})
 const file=path.join(mkdtempSync(path.join(tmp,'shared-')),'Second copy.deck')
 const count=(h,n)=>h.win.waitForFunction(n=>document.querySelectorAll('[data-slide-id]').length===n,n,{timeout:10000})
 const text=(h,expected)=>h.win.waitForFunction(expected=>document.querySelector('[data-test-id=slide-notes-field]')?.value===expected,expected,{timeout:7000})
 const people=(h,n)=>h.win.waitForFunction(n=>document.querySelector('[data-test-id=editing-status]')?.innerText.includes(String(n)),n,{timeout:7000})
 const slides=h=>h.win.locator('[data-slide-id]')
 const field=h=>h.id('slide-notes-field')
 async function input(h,note){
   await field(h).click()
   await field(h).fill(note)
   await field(h).blur()
   await delay(110)
 }
 const show=async h=>{await h.win.bringToFront();await delay(60)}
 try{
   for(const h of [host,guest]){
     h.win.setDefaultTimeout(5000)
     await h.app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
     await h.id('deck-tools').waitFor({timeout:18000})
     if(process.argv.includes('--debug')){
       const name=h===guest?'guest':'host'
       h.win.on('console',message=>{if(message.text().startsWith('lanLog'))console.log(name,message.text())})
       await h.win.evaluate(()=>{
         window.stageHost.onEditEvent(m=>console.log('lanLog',m.type,m.name,m.data?.byteLength))
         const obs=new MutationObserver(records=>{
          for(const record of records)for(const item of record.addedNodes)if(item instanceof Element&&item.matches('[role=status],[role=alert],[data-sonner-toast],li,[data-test-id=editing-error]'))console.log('lanLog',item.textContent?.slice(0,100))
         })
         obs.observe(document.body,{subtree:true,childList:true})
       })
       await h.app.evaluate(({ipcMain})=>{
         const original=ipcMain._invokeHandlers.get('stage:edit-data')
         if(original)ipcMain._invokeHandlers.set('stage:edit-data',async (...args)=>{
           try{return await original(...args)}catch(e){globalThis.collabFailure=String(e);throw e}
         })
       })
     }
   }
   await show(host)
   const sample=process.argv.includes('--sample')
   if(sample){
     await host.menu('Open example deck')
     await count(host,6)
     await slides(host).first().click()
   }
   const initial=sample?6:1
   await input(host,'Наша общая презентация')
   await host.id('deck-share').click()
   await host.id('editing-share').click()
   await host.id('editing-name').fill('Nika')
   await host.id('editing-start').click()
   await host.id('editing-code').waitFor()
   const invite=await host.id('editing-code').inputValue()
   assert.match(invite,/^stage-edit:\/\/127\.0\.0\.1:/)
   await host.win.keyboard.press('Escape')
   await people(host,1)
   await show(guest)
   await guest.menu('Join a document…')
   await guest.id('editing-name').fill('Лев')
   await guest.id('editing-invite').fill('not-an-invitation')
   await guest.id('editing-start').click()
   await guest.id('editing-error').waitFor()
   await guest.id('editing-invite').fill(invite)
   await guest.id('editing-start').click()
   await guest.id('editing-status').waitFor({timeout:10000})
   await people(guest,2)
   await people(host,2)
   await count(guest,initial)
   await slides(guest).first().click()
   await text(guest,'Наша общая презентация')
   console.log('Both peers see the same saved notes and both names')
   await guest.id('editing-status').click()
   await guest.win.locator('[data-edit-peer]').first().waitFor()
   assert.match(await guest.win.locator('[data-edit-peer]').first().innerText(),/Nika/)
   await guest.shot('collab-guest')
   await guest.win.keyboard.press('Escape')
   await input(guest,'Правка от Льва')
   await text(host,'Правка от Льва')
   await slides(guest).first().click()
   await guest.win.keyboard.press('Shift+KeyS')
   await count(guest,initial+1)
   await count(host,initial+1)
   await input(guest,'Второй слайд')
   await show(host)
   await slides(host).nth(1).click()
   await text(host,'Второй слайд')
   await host.id('deck-shapes').click()
   await host.win.locator('[data-shape=RECTANGLE]').click()
   await host.win.mouse.click(486,330)
   await host.id('shape-kind').waitFor()
   await delay(380)
   await host.shot('collab-host')
   await show(guest)
   await guest.shot('collab-after')
   const read=async()=>JSON.parse(await execute(guest,`const s=figma.getSlideGrid().flat(); console.log(JSON.stringify({n:s.length,first:stage.getNotes(s[0]),node:s[1].children.at(-1)?.type,second:stage.getNotes(s[1]),media:!!stage.getPlayback(s[0])}))`))
   const doc=await read()
   assert.equal(doc.n,initial+1)
   assert.equal(doc.second,'Второй слайд')
   assert.equal(doc.first,'Правка от Льва')
   assert.equal(doc.node,'SHAPE_WITH_TEXT')
   if(sample)assert.equal(doc.media,true)
   console.log('Synced structure and notes',doc)
   if(process.argv.includes('--comments')){
     const tool=h=>h.win.locator('[data-deck-tool=COMMENT]')
     const field=h=>h.win.locator('[data-slot=comment-composer] textarea').first()
     const thread=h=>h.win.locator('[data-slot=comment-thread]').first()
     const note='Здесь нужен кадр из видео'
     const reply='Добавлю после заголовка'
     await tool(guest).click()
     await guest.win.mouse.click(582,317)
     await field(guest).fill(note)
     await field(guest).press('Enter')
     await guest.win.getByText(note,{exact:true}).first().waitFor()
     await show(host)
     await tool(host).click()
     const card=host.win.locator('[data-slot=comment-list-item]').first()
     await card.waitFor()
     assert.match(await card.innerText(),/Лев/)
     await card.locator('button').first().click()
     await thread(host).waitFor()
     await field(host).fill(reply)
     await field(host).press('Enter')
     await guest.win.getByText(reply,{exact:true}).first().waitFor()
     await show(guest)
     await guest.shot('collab-thread')
     await thread(guest).locator('[data-command=comment-resolve]').click()
     await card.waitFor({state:'hidden'})
     console.log('Two-way comments roundtrip verified including reply, name and resolve')
   }
   await show(host)
   await host.id('editing-status').click()
   await host.id('editing-stop').click()
   for(const h of [host,guest])await h.id('editing-status').waitFor({state:'hidden',timeout:8500})
   await show(guest)
   await count(guest,initial+1)
   await guest.saveTo(file)
   await guest.menu('Save as…')
   for(let i=0;i<60;i++){
     try{if(statSync(file).size>500)break}catch{}
     await delay(100)
   }
   console.log('Independent copy bytes',statSync(file).size)
   assert(statSync(file).size>(sample?4_000_000:500))
   for(const h of [host,guest]){
     assert.equal(h.errors.length,0);assert.equal(h.network.length,0)
   }
 }catch(error){
   for(const [name,h] of [['host',host],['guest',guest]]){
     console.log('IPC failure',await h.app.evaluate(()=>globalThis.collabFailure))
     await h.shot('collab-'+name+'-err').catch(()=>{})
     console.log(name,(await h.win.locator('body').innerText()).slice(-900).replace(/stage-edit:\S+/g,'[invitation]'))
   }
   throw error
 }finally{await guest.finish();await host.finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

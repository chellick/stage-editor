'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {statSync,mkdtempSync}=require('node:fs')
const path=require('node:path')
const folder=mkdtempSync(path.join(tmp,'libraries-'))
const source=path.join(folder,'Studio.deck')
const deck=path.join(folder,'Campaign.deck')
const build=`
const mark=figma.createComponent()
mark.name='Orbit / Mark'
mark.resize(224,150)
mark.x=140;mark.y=140
mark.cornerRadius=40
mark.fills=[figma.util.solidPaint('#FB5B27')]
const icon=figma.createEllipse()
icon.resize(88,88)
icon.name='Moon'
mark.appendChild(icon)
icon.x=35;icon.y=31
icon.fills=[figma.util.solidPaint('#182646')]
const ring=icon.clone()
ring.name='Planet'
ring.x=97
ring.fills=[figma.util.solidPaint('#FFFFFF')]
console.log('made',mark.type,mark.children.length)`
const revise=`const c=stage.currentSlide.children.find(n=>n.type==='COMPONENT')
c.fills=[figma.util.solidPaint('#5326E4')]
c.children[0].x=16
console.log(c.name,c.children[0].x)`
const metrics=`const c=stage.currentSlide.children.find(n=>n.type==='INSTANCE')
console.log(JSON.stringify(c?[c.name,c.width,c.children.map(n=>[n.name,n.x]),c.fills[0].color,c.x,c.y]:stage.currentSlide.children.map(n=>n.type)))`
async function eventually(fn,label,timeout=9000){
 const end=Date.now()+timeout
 while(Date.now()<end){if(await fn())return;await pause(75)}
 throw Error(label)
}
async function phase(n,profile){
 const h=await launch({profile,name:'libraries-'+n,packaged:process.argv.includes('--release'),locale:process.argv.includes('--ru')?'ru':'en-US'})
 const {app,win,id,saveTo,openFile,menu,errors,shot,network,finish}=h
 const save=async dest=>{
   await saveTo(dest)
   await menu('Save as…')
   await eventually(()=>statSync(dest,{throwIfNoEntry:false})?.size>128,'Save failed')
   await pause(450)
 }
 const open=async dest=>{
   await openFile(dest);await pause(630)
 }
 const read=async()=>JSON.parse(await execute(h,metrics))
 const publish=async()=>{
   await menu('Publish on this Mac…')
   await id('library-publish-dialog').waitFor()
   if(n===1)await id('library-name').fill('Orbit Design')
   await pause(250)
   await shot('library-publish-'+n)
   await id('library-confirm').click()
   await id('library-publish-dialog').waitFor({state:'hidden'})
   await pause(300)
 }
 const browse=async()=>{
   await menu('Manage libraries…')
   await id('asset-libraries-dialog').waitFor()
 }
 const close=async()=>{
   await win.keyboard.press('Escape')
   await id('asset-libraries-dialog').waitFor({state:'hidden'})
   await pause(210)
 }
 try{
   win.setDefaultTimeout(4600)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
   await id('deck-tools').waitFor({timeout:18000})
   if(n===1){
     console.log(await execute(h,build))
     await publish()
     await save(source)
   }else if(n===2){
     await browse()
     const toggle=win.locator('[data-enable-library]').first()
     await toggle.click()
     await eventually(async()=>await toggle.getAttribute('aria-pressed')==='true','Enable')
     await shot('library-enable')
     await close()
     await win.keyboard.press('Shift+KeyI')
     await id('asset-item').waitFor()
     await pause(420)
     await shot('library-asset')
     await id('asset-item').focus()
     await win.keyboard.press('Enter')
     await id('asset-item').waitFor({state:'hidden'})
     await pause(410)
     let actual=await read()
     console.log('Placed:',actual)
     assert.equal(actual[0],'Orbit / Mark')
     assert.equal(actual[2][0][1],35)
     assert.ok(Math.abs(actual[4]-848)<4)
     assert.ok(Math.abs(actual[5]-465)<4)
     await save(deck)
   }else if(n===3){
     await open(source)
     console.log('Revise:',await execute(h,revise))
     await publish()
   }else if(n===4){
     await open(deck)
     await browse()
     await id('library-updates').click()
     await id('library-update-all').waitFor()
     await pause(420)
     await shot('library-compare')
     assert.equal(await id('library-update-all').isEnabled(),true)
     await id('library-update-all').click()
     await pause(390)
     if(await id('asset-libraries-dialog').isVisible())await close()
     await shot('library-updated')
     let actual=await read()
     console.log('Changed',actual)
     assert.equal(actual[2][0][1],16)
     assert.ok(actual[3].b>.84)
     await menu('Undo');await pause(200)
     let before=await read()
     console.log('Undo',before)
     assert.equal(before[2][0][1],35)
     await menu('Redo');await pause(200)
     assert.equal((await read())[2][0][1],16)
   }else{
     await browse()
     assert.equal(await win.locator('[data-enable-library]').count(),0)
     const waiting=win.waitForEvent('filechooser')
     await id('library-add-file').click()
     await (await waiting).setFiles(source)
     await eventually(async()=>await win.locator('[data-enable-library][aria-pressed="true"]').count()===1,'import')
     await close()
     console.log('Clean profile imported published components from source file')
   }
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
   return h.profile
 }catch(error){console.log((await win.locator('body').innerText()).slice(-800));await shot('libraries-failed').catch(()=>{});throw error}
 finally{await finish()}
}
async function run(){
 const p=await phase(1)
 for(let i=2;i<=4;i++)await phase(i,p)
 await phase(5)
}
run().catch(error=>{console.error(error);process.exitCode=1})

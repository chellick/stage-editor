'use strict'
const {launch,tmp}=require('./harness.cjs')
const {mkdtempSync,statSync}=require('node:fs')
const path=require('node:path')
const {setTimeout:pause}=require('node:timers/promises')
const assert=require('node:assert/strict')
const root=mkdtempSync(path.join(tmp,'save-race-'))
async function waitFor(fn){
 for(let attempt=0;attempt<110;attempt++){if(await fn())return;await pause(45)}
 throw Error('Wait failed '+fn.toString())
}
async function run(){
 const h=await launch({name:'save-race',packaged:process.argv.includes('--release')})
 const {app,win,id,menu,shot,errors,network,finish,saveTo,openFile}=h
 const alert=win.getByRole('alertdialog')
 const note=id('slide-notes-field')
 const first=path.join(root,'first.deck'),second=path.join(root,'second.deck')
 async function delayChoice(){
   await app.evaluate(({dialog})=>{
      globalThis.picked=false
      dialog.showSaveDialog=()=>new Promise(resolve=>{
        globalThis.picked=true
        globalThis.answerSave=resolve
      })
   })
   await menu('Save as…')
   await waitFor(()=>app.evaluate(()=>globalThis.picked))
 }
 async function answer(dest){
    await app.evaluate(({},dest)=>globalThis.answerSave(dest?{filePath:dest,canceled:false}:{canceled:true}),dest)
 }
 async function close(){
    await menu('Close tab')
    await pause(230)
    assert.equal(await alert.isVisible(),false,'Prompt before pending save finished')
    assert.ok(await note.isVisible(),'Closed a tab before save finished')
 }
 async function edit(value){
    await note.fill(value)
    await note.blur()
    await pause(100)
 }
 try{
    win.setDefaultTimeout(4500)
    await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
    await note.waitFor({timeout:18000})
    await edit('alpha')
    await delayChoice()
    await close()
    await answer(first)
    await id('stage-example').waitFor()
    assert.ok(statSync(first).size>500)
    console.log('Pending write waited before close')
    await openFile(first)
    await waitFor(async()=>await note.isVisible()&&await note.inputValue()==='alpha')
    await edit('beta')
    await delayChoice()
    await close()
    await answer(null)
    await alert.waitFor()
    await alert.getByRole('button',{name:'Cancel',exact:true}).click()
    assert.equal(await note.inputValue(),'beta')
    console.log('Cancelled write protected')
    await delayChoice()
    await edit('new idea after save began')
    await close()
    await answer(second)
    await alert.waitFor()
    await shot('save-close-safety')
    await alert.getByRole('button',{name:'Cancel',exact:true}).click()
    assert.equal(await note.inputValue(),'new idea after save began')
    console.log('New edit protected, pending write retained')
    const stamp=statSync(second).mtimeMs
    await saveTo(second)
    await menu('Save')
    await menu('Close tab')
    await id('stage-example').waitFor()
    assert.ok(statSync(second).mtimeMs>=stamp)
    await openFile(second)
    await waitFor(async()=>await note.isVisible()&&await note.inputValue()==='new idea after save began')
    console.log('Changes persisted across reopen')
    assert.deepEqual(network,[])
    assert.deepEqual(errors,[])
 }catch(e){console.log((await win.locator('body').innerText()).slice(-800));await shot('save-close-failed').catch(()=>{});throw e}
 finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

'use strict'
const {launch,root}=require('./harness.cjs')
const assert=require('node:assert/strict')
const path=require('node:path')
const {setTimeout:pause}=require('node:timers/promises')
const packaged=process.argv.includes('--release')
async function run(){
 let profile
 for(const pass of [1,2]){
   const h=await launch({name:'dock-'+pass,packaged,locale:'ru',profile})
   profile=h.profile
   const {app,win,id,shot}=h
   const current=()=>win.evaluate(()=>window.stageHost.dockCurrent())
   async function select(name){
     await id('dock-'+name).click()
     await win.waitForFunction(value=>document.querySelector('[data-test-id="dock-'+value+'"]')?.getAttribute('aria-pressed')==='true',name)
     assert.equal((await current()).name,name)
   }
   try{
     win.setDefaultTimeout(5800)
     await app.evaluate(({app,BrowserWindow,Menu})=>{
       BrowserWindow.getAllWindows()[0].setContentSize(1320,900)
       Menu.getApplicationMenu()?.getMenuItemById('theme-dark')?.click({},BrowserWindow.getAllWindows()[0])
       app.hide()
       const setIcon=app.dock.setIcon.bind(app.dock)
       globalThis.icons=[]
       app.dock.setIcon=image=>{globalThis.icons.push(image.getSize());return setIcon(image)}
     })
     await id('deck-tools').waitFor({timeout:35000})
     await pause(320)
     await app.evaluate(({BrowserWindow,Menu})=>Menu.getApplicationMenu().getMenuItemById('theme-dark').click({},BrowserWindow.getAllWindows()[0]))
     await id('deck-profile').click()
     await id('profile-dock').click()
     await id('dock-orange').waitFor()
     await pause(260)
     if(pass===1){
       assert.equal((await current()).name,'orange')
       for(const color of ['blue','pink','green','graphite','violet'])await select(color)
       await shot('dock-icons')
       await app.evaluate(({dialog})=>{dialog.showOpenDialog=async()=>({canceled:true,filePaths:[]})})
       await id('dock-custom').click()
       await pause(120)
       assert.equal((await current()).name,'violet')
       await app.evaluate(({dialog},image)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[image]})},path.join(root,'evidence/mcp-preview.png'))
       await select('custom')
       const sizes=await app.evaluate(()=>globalThis.icons)
       assert.equal(sizes.length,6)
       assert.deepEqual(sizes[0],{width:1024,height:1024})
       assert.deepEqual(sizes[5],{width:720,height:720})
       await win.evaluate(()=>window.stageHost.mcpEnable(false))
       console.log('PASS Dock native calls, preset, cancellation, custom image, crop')
     }else{
       assert.equal((await current()).name,'custom')
       assert.ok((await current()).preview.startsWith('data:image/png;base64,'))
       assert.equal((await win.evaluate(()=>window.stageHost.mcpStatus())).enabled,false)
       await id('dock-reset').click()
       await pause(200)
       assert.equal((await current()).name,'orange')
       console.log('PASS persistence on relaunch and restore default')
     }
     assert.deepEqual(h.errors,[])
     assert.deepEqual(h.network,[])
   }catch(error){await shot('dock-debug').catch(()=>{});throw error}
   finally{await h.finish()}
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})

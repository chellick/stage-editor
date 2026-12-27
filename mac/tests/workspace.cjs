const assert = require('node:assert/strict')
const {launch,tmp}=require('./harness.cjs')
const {writeFileSync}=require('node:fs')
const path=require('node:path')
async function run(){
 const {app,win,id,errors,shot,menu,finish}=await launch({name:'workspace',packaged:process.argv.includes('--release'),locale:process.argv.includes('--ru')?'ru':'en-US'})
 try{
   win.setDefaultTimeout(5000)
   await id('deck-tools').waitFor({timeout:15000})
   await win.waitForTimeout(500)
   const canvas=await win.locator('canvas').first().elementHandle()
   await shot('workspace-empty')
   const info=async()=>win.evaluate(()=>Object.fromEntries(['deck-left','deck-right','deck-play','slides-add','slides-templates','deck-tools','slide-notes-field','properties-tab-design','deck-share'].map(id=>{
     const node=document.querySelector('[data-test-id="'+id+'"]')
     const r=node?.getBoundingClientRect()
     return [id,r?[r.x,r.y,r.width,r.height].map(Math.round):null]
   })))
   console.log(await info())
   await id('slides-add').click()
   await id('slide-notes-field').fill('Careful typography Шрифт для заметок')
   await id('slide-notes-field').blur()
   await win.keyboard.press('Shift+KeyD')
   await id('layers-tree').waitFor()
   await win.waitForTimeout(220)
   await shot('workspace-design')
   assert(await canvas.evaluate(c=>c.isConnected),'Design mode disconnected the editing canvas')
   assert((await id('slide-notes-field').inputValue()).includes('Шрифт'))
   await win.keyboard.press('Shift+KeyD')
   await id('slide-inspector').waitFor()
   await id('slides-toggle-view').click()
   await win.waitForTimeout(220)
   await shot('workspace-grid')
   await id('slides-toggle-view').click()
   await id('slide-notes-field').waitFor()
   await id('deck-share').click()
   await win.locator('[data-deck-export="pdf"]').waitFor()
   await shot('workspace-share')
   await win.keyboard.press('Escape')
   await id('deck-file').click()
   await win.waitForTimeout(180)
   await shot('workspace-menu')
   await win.keyboard.press('Escape')
   // macOS may clamp native windows to the visible area of the current
   // display. Keep the requested CSS viewport and all reference bounds exact.
   const resize=async(width,height)=>{
     await app.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[width,height])
     await win.waitForTimeout(140)
     if(!await win.evaluate(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])){
       await win.setViewportSize({width,height})
     }
     await win.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])
   }
   await resize(904,1122)
   await win.waitForTimeout(350)
   await shot('workspace-reference-size')
   const bounds=await info()
   const ru=process.argv.includes('--ru')
   // Compare within the editor viewport. The native tab strip occupies the first 38 pixels.
   const measured=Object.fromEntries(Object.entries(bounds).map(([k,[x,y,w,h]])=>[k,[x,y-bounds['deck-left'][1],w,h]]))
   const reference={
      'deck-left':[0,0,240,1084],
      'deck-right':[664,0,240,1084],
      'deck-tools':[240,1024,424,48],
      'slides-templates':[8,104,198,24],
      'slides-add':[206,104,26,24],
      ...ru?{}:{'deck-play':[805,8,32,32],'deck-share':[841,8,55,32],'properties-tab-design':[672,48,53,24]}
   }
   console.log('At reference size',measured)
   const record={viewport:[904,1084],locale:ru?'ru':'en',reference,measured}
   writeFileSync(path.join(tmp,'reference-'+record.locale+'.json'),JSON.stringify(record,null,2))
   for(const [key,rect] of Object.entries(reference)){
     const tolerance=key==='deck-left'||key==='deck-right'||key==='deck-tools'?0:1
     for(let i=0;i<4;i++)assert(Math.abs(rect[i]-measured[key][i])<=tolerance,key+' bounds '+measured[key])
   }
   await shot('workspace-reference-'+record.locale)
   await resize(1320,800)
   await win.waitForTimeout(320)
   await shot('workspace-laptop')
   assert.equal(errors.length,0)
 }catch(e){
   await shot('workspace-error').catch(()=>{})
   console.log('Page',(await win.locator('body').innerText()).slice(0,600))
   throw e
 }finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

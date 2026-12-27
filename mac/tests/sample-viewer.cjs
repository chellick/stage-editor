'use strict'
// A local fixture viewer. It opens only the example produced by sample-export.cjs.
const fs=require('node:fs'),path=require('node:path')
if(process.versions.electron){
 const {app,BrowserWindow,session}=require('electron')
 app.whenReady().then(async()=>{
    session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,done)=>done({cancel:true}))
    const view=new BrowserWindow({width:1280,height:800,show:false,webPreferences:{
       contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false
    }})
    view.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    view.webContents.on('will-navigate',e=>e.preventDefault())
    await view.loadFile(path.resolve(__dirname,'../../release/Orbit/Orbit.html'))
 })
}else{
 const {root,tmp,evidence}=require('./harness.cjs')
 const {_electron}=require('playwright-core')
 const assert=require('node:assert/strict')
 const {setTimeout:pause}=require('node:timers/promises')
 async function run(){
    const profile=fs.mkdtempSync(path.join(tmp,'demo-preview-'))
    const app=await _electron.launch({executablePath:require('electron'),args:[__filename,'--user-data-dir='+profile,'--autoplay-policy=no-user-gesture-required']})
    try{
       const failures=[],origins=[]
       const page=await app.firstWindow()
       page.setDefaultTimeout(7500)
       page.on('pageerror',err=>failures.push(err.message))
       page.on('request',req=>{if(/^https?:/.test(req.url()))origins.push(new URL(req.url()).origin)})
       await page.locator('#picker option').nth(5).waitFor({state:'attached'})
       assert.equal(await page.locator('#picker option').count(),6)
       assert.equal(await page.locator('#memo').isVisible(),false)
       await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.2)
       const video=await page.locator('video').first().evaluate(v=>({size:[v.videoWidth,v.videoHeight],playing:!v.paused}))
       assert(video.playing)
       assert.deepEqual(video.size,[1920,1080])
       await page.screenshot({path:path.join(evidence,'orbit-html.png'),scale:'css'})
       await page.keyboard.press('ArrowRight')
       await pause(1200)
       assert.equal(await page.locator('#picker').inputValue(),'1')
       await page.locator('#picker').selectOption('3')
       const vote=page.getByRole('button',{name:/В восемь раз/})
       await vote.waitFor()
       const geometry=await vote.evaluate(button=>{
          const matrix=new DOMMatrix(getComputedStyle(button.closest('.activity')).transform)
          const dot=getComputedStyle(button,'::before')
          return {x:matrix.a,y:matrix.d,width:dot.width,height:dot.height,radius:dot.borderRadius}
       })
       assert.equal(geometry.x,geometry.y)
       assert.equal(geometry.width,geometry.height)
       assert.equal(geometry.radius,'50%')
       await vote.click()
       assert.equal(await vote.getAttribute('aria-pressed'),'true')
       await pause(320)
       await page.screenshot({path:path.join(evidence,'orbit-html-poll.png'),scale:'css'})
       await page.locator('#picker').selectOption('5')
       await pause(730)
       assert.equal(await page.locator('#picker').inputValue(),'5')
       assert.deepEqual(origins,[])
       assert.deepEqual(failures,[])
       console.log('PASS local HTML, 6 pages, embedded 1080p H.264 playback, navigation, vote and no presenter notes or network requests')
    } finally {await app.close()}
 }
 run().catch(error=>{console.error(error);process.exitCode=1})
}

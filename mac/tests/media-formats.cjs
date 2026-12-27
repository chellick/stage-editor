'use strict'
const path=require('node:path')
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const {launch,root}=require('./harness.cjs')

// Generate local samples with sh mac/tests/media-fixtures.sh. No network or microphone.
async function run(){
 const dir=path.join(root,'engine/scratch/media/large')
 const heavy=process.argv.includes('--large')
 const {app,win,id,menu,errors,network,finish,shot}=await launch({
   name:heavy?'media-500':'media-formats',packaged:process.argv.includes('--release')
 })
 const inspect=win.locator('[data-property=media]')
 const overlay=win.locator('[data-slot=media-control]')
 async function picker(target,file){
   const filechooser=win.waitForEvent('filechooser')
   await target.click()
   await (await filechooser).setFiles(path.join(dir,file))
 }
 async function start(){
   await win.evaluate(()=>{
     let last=performance.now()
     const frames=window.stageMediaFrames=[]
     function tick(now){
       if(window.stageMediaFrames!==frames)return
       if(now>last)frames.push(now-last)
       last=now
       requestAnimationFrame(tick)
     }
     requestAnimationFrame(tick)
   })
 }
 async function finishTiming(at){
   const stats=await win.evaluate(()=>{
     const frames=window.stageMediaFrames.sort((a,b)=>a-b)
     window.stageMediaFrames=null
     return {frames:frames.length,max:Math.round(frames.at(-1)),p95:Math.round(frames[Math.floor(.95*frames.length)])}
   })
   console.log('Timing', {elapsed:Math.round(performance.now()-at),...stats})
 }
 async function check(name,width,height){
   console.log('Opening',name)
   await start()
   const at=performance.now()
   await picker(id('deck-media'),name)
   await inspect.waitFor()
   const player=overlay.locator('video,audio')
   const play=inspect.getByRole('button',{name:'Play',exact:true})
   await play.click()
   await win.waitForFunction(()=>document.querySelector('[data-slot=media-control] :is(video,audio)')?.currentTime>.12)
   const result=await player.evaluate(el=>[el.videoWidth||0,el.videoHeight||0,el.duration,el.currentTime,el.error?.message])
   await finishTiming(at)
   assert.deepEqual(result.slice(0,2),[width,height])
   assert(result[2]>1.5)
   assert(!result[4])
   console.log('Playback',name,result)
   await inspect.getByRole('button',{name:'Pause',exact:true}).click()
   return player
 }
 async function blank(){
   const count=await win.locator('[data-slide-id]').count()
   await menu('New blank slide')
   await win.waitForFunction(n=>document.querySelectorAll('[data-slide-id]').length>n,count)
   await inspect.waitFor({state:'hidden'})
 }
 try{
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{}; BrowserWindow.getAllWindows()[0].setContentSize(1400,960)})
   win.setDefaultTimeout(heavy?30000:8000)
   await id('deck-media').waitFor({timeout:20000})
   if(heavy){
     await picker(id('deck-media'),'clip-500.mp4')
     const progress=id('media-transfer')
     await progress.waitFor()
     await win.waitForFunction(()=>+document.querySelector('[data-test-id=media-transfer] [role=progressbar]')?.getAttribute('aria-valuenow')>2)
     await shot('stage-video-ingest')
     await progress.getByRole('button',{name:'Cancel'}).click()
     await progress.waitFor({state:'hidden'})
     await delay(250)
     assert.equal(await inspect.count(),0)
     await check('clip-500.mp4',1280,720)
     await shot('stage-video-500')
     const quick=id('media-quick')
     await quick.getByRole('button',{name:'Trim media'}).click()
     const handle=quick.locator('[data-edge=start]')
     await handle.press('ArrowRight')
     assert.equal(await handle.getAttribute('aria-valuenow'),'0.1')
     await shot('stage-video-trim-canvas')
     await quick.getByRole('button',{name:'Crop video'}).click()
     await id('media-crop').getByRole('slider').fill('2')
     await id('media-pan').press('Shift+ArrowLeft')
     await shot('stage-video-crop-canvas')
     await id('media-crop').getByRole('button',{name:'Apply'}).click()
     await id('media-crop').waitFor({state:'hidden'})
     await picker(quick.getByRole('button',{name:'Replace media'}),'rotated.mov')
     await win.waitForFunction(()=>document.querySelector('[data-slot=media-control] video')?.videoWidth===640)
     assert.equal(await inspect.locator('[data-edge=start]').getAttribute('aria-valuenow'),'0.1')
     assert.match(await overlay.locator('video').evaluate(v=>v.style.transform),/matrix/)
     await win.keyboard.press('Meta+z')
     await win.waitForFunction(()=>document.querySelector('[data-slot=media-control] video')?.videoWidth===1280)
     await inspect.getByRole('button',{name:'Play',exact:true}).click()
     await win.waitForFunction(()=>document.querySelector('[data-slot=media-control] video')?.currentTime>.3)
     console.log('500 MiB cancellation, insert, trim, crop, replace and undo verified.')
   }else{
     for(const [name,w,h] of [['phone.mov',360,640],['rotated.mov',640,360],['muted.mov',1280,720],['silent.webm',320,180],...['aac','m4a','mp3','wav','flac'].map(ext=>['music.'+ext,0,0])]){
       await check(name,w,h)
       if(name==='rotated.mov')await shot('stage-video-hevc')
       await blank()
     }
     await picker(id('deck-media'),'sticker.gif')
     await win.locator('[data-slot=slide-media]').waitFor({state:'attached'})
     await delay(260)
     console.log('GIF decoded')
   }
   assert.deepEqual(errors,[])
   assert.deepEqual(network,[])
 }catch(e){
   await shot('media-probe-failure').catch(()=>{})
   throw e
 }finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

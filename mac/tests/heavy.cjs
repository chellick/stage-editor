'use strict'
const {createHash}=require('node:crypto')
const {spawn}=require('node:child_process')
const {statSync,mkdtempSync,writeFileSync}=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const {launch,tmp,root}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
async function hash(deck){
  const child=spawn('unzip',['-p',deck,'videos/*'])
  const digest=createHash('sha256')
  const result=new Promise(resolve=>child.once('close',code=>resolve(code)))
  for await (const chunk of child.stdout)digest.update(chunk)
  assert.equal(await result,0)
  return digest.digest('hex')
}
async function run(){
 const size=process.argv.includes('--500')?500:100
 const source=path.join(root,'engine/scratch/media/large/test-'+size+'.deck')
 const before=statSync(source)
 const dir=mkdtempSync(path.join(tmp,'video-test-'))
 const file=path.join(dir,'Roundtrip.deck')
 const h=await launch({name:'large-'+size,packaged:process.argv.includes('--release')})
 const {win,app,id,menu,finish,errors,shot,network,saveTo,openFile}=h
 const result={size,mode:process.argv.includes('--release')?'app':'dist'}
 const stats=async(label,job)=>{
   await win.evaluate(()=>{
     const marks=window.stageFrames=[]
     let last=performance.now()
     function frame(now){
       if(window.stageFrames!==marks)return
       const delta=now-last
       if(delta>0)marks.push(Math.round(delta))
       last=now
       requestAnimationFrame(frame)
     }
     requestAnimationFrame(frame)
   })
   const start=Date.now()
   await job()
   const ms=Date.now()-start
   await delay(120)
   const metric=await win.evaluate(()=>{
     const frames=window.stageFrames.sort((a,b)=>a-b)
     window.stageFrames=null
     return {frames:frames.length,p95:frames[Math.floor(frames.length*.95)],max:frames.at(-1),long:frames.filter(n=>n>80)}
   })
   result[label]={ms,...metric}
   console.log(label,ms,metric)
 }
 const field=id('slide-notes-field')
 const inspect=async()=>{
   const value=JSON.parse(await execute(h,`const n=figma.getSlideGrid().flat()[0].children
    console.log(JSON.stringify(n.map(layer=>[layer.name,stage.getPlayback(layer)?.start,stage.getPlayback(layer)?.end])))`))
   console.log('Clip data',value)
   assert.equal(value.length,2)
   assert.equal(value[0][1],1)
   assert.equal(value[0][2],3)
 }
 const note='Local edit '+size+' MiB'
 try{
   win.setDefaultTimeout(28000)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
   await id('deck-tools').waitFor()
   await delay(320)
   await stats('open',async()=>{
     await openFile(source)
     await win.waitForFunction(()=>/test/i.test(document.querySelector('[data-test-id=stage-bar] [role=tab][aria-selected=true]')?.innerText??'')&&!document.querySelector('[data-test-id=loading-file]'))
     await field.waitFor()
     await win.locator('[data-slide-id]').first().click()
   })
   await inspect()
   await stats('present',async()=>{
     await id('deck-play').click()
     await id('slides-present-current').click()
     await id('slides-presentation').waitFor()
     const overlay=win.locator('[data-slot=media-control]').first()
     await overlay.waitFor()
     const video=overlay.locator('video')
     if(await video.evaluate(v=>v.paused))await overlay.getByRole('button',{name:'Play or pause'}).click({position:{x:10,y:12},force:true})
     const playing=await video.evaluate(async v=>{
       const end=Date.now()+10000
       let previous=v.currentTime
       while(Date.now()<end){
         await new Promise(resolve=>setTimeout(resolve,130))
         if(v.videoWidth&&v.currentTime>1.1&&!v.paused&&v.currentTime>previous+.03)return [v.videoWidth,v.videoHeight,v.currentTime,v.getVideoPlaybackQuality().totalVideoFrames]
         previous=v.currentTime
       }
       return [0,v.currentTime,v.paused,v.error?.message]
     })
     console.log('Decoded video dimensions, t, frames',playing)
     assert.equal(playing[0],1280)
   })
   await shot('large-'+size+'-play')
   await win.keyboard.press('Escape')
   await id('slides-presentation').waitFor({state:'hidden'})
   await field.fill(note)
   await field.blur()
   await saveTo(file)
   await stats('save',async()=>{
     await menu('Save as…')
     for(let i=0;i<600&&!statSync(file,{throwIfNoEntry:false})?.size;i++)await delay(60)
     assert(statSync(file).size>size*1024*1024)
   })
   await delay(280)
   await menu('Close tab')
   await win.waitForFunction(()=>!/Roundtrip/i.test(document.querySelector('[data-test-id=stage-bar] [role=tab][aria-selected=true]')?.innerText??''))
   await stats('reopen',async()=>{
     await openFile(file)
     await win.waitForFunction(expected=>document.querySelector('[data-test-id=slide-notes-field]')?.value===expected,note)
   })
   await inspect()
   await shot('large-'+size+'-reopen')
   assert.equal(statSync(source).mtimeMs,before.mtimeMs)
   assert.equal(await hash(source),await hash(file))
   console.log('Matching SHA-256 for movie after save + load, original timestamp unchanged')
   assert.equal(errors.length,0);assert.equal(network.length,0)
 }catch(error){await shot('large-'+size+'-error').catch(()=>{});console.log((await win.locator('body').innerText()).slice(-400));throw error}
 finally{writeFileSync(path.join(tmp,'heavy-'+size+'.json'),JSON.stringify(result,null,2));await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

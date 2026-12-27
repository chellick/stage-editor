'use strict'
// Use the packaged editor and the same export controls as the person operating it.
// Keep all drafts in an isolated profile and publish only verified demo exports.
const {launch,tmp,root}=require('./harness.cjs')
const {unzipSync}=require('../../engine/node_modules/fflate')
const {mkdirSync,mkdtempSync,readFileSync,statSync,copyFileSync}=require('node:fs')
const {execFileSync}=require('node:child_process')
const {setTimeout:pause}=require('node:timers/promises')
const assert=require('node:assert/strict')
const path=require('node:path')
const folder=mkdtempSync(path.join(tmp,'demo-export-'))
async function run(){
 const h=await launch({name:'sample-export',packaged:process.argv.includes('--release'),locale:'en-US'})
 const {app,win,id,saveTo,menu,errors,network,finish,shot}=h
 const deliver=path.join(root,'release/Orbit')
 console.log('Temporary output',folder)
 async function save(ext,start) {
   const file=path.join(folder,'Orbit.'+ext)
   await saveTo(file)
   await start()
   for(let i=0;i<1800&&!statSync(file,{throwIfNoEntry:false})?.size;i++) {
     if(await id('movie-error').isVisible())throw Error(await id('movie-error').innerText())
     await pause(100)
   }
   const data=readFileSync(file)
   console.log(ext,data.length)
   return data
 }
 try{
   win.setDefaultTimeout(9000)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1450,904)})
   await id('deck-tools').waitFor({timeout:22000})
   await menu('Close tab')
   await id('stage-example').click()
   await win.locator('[data-slide-id]').nth(5).waitFor()
   await win.locator('[data-slide-id]').first().click()
   await pause(800)
   assert.match(await id('slide-notes-field').inputValue(),/два спутника/)
   const pdf=await save('pdf',()=>menu('Export PDF…'))
   const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs')
   const loading=pdfjs.getDocument({data:new Uint8Array(pdf),disableFontFace:true,useSystemFonts:true,isEvalSupported:false})
   try {
     const doc=await loading.promise
     assert.equal(doc.numPages,6)
     let links=0
     for(let i=1;i<=6;i++){
       const page=await doc.getPage(i)
       assert.equal(page.view[2]/page.view[3],16/9)
       for(const entry of await page.getAnnotations()){
         if(entry.dest) {const index=await doc.getPageIndex(entry.dest[0]);assert(index>=0&&index<6);links++}
       }
     }
     console.log('PDF links',links)
     assert(links>=1)
   }finally{await loading.destroy()}
   const office=unzipSync(await save('pptx',async()=>{
      await id('deck-share').click()
      await id('share-range').click()
      await win.locator('[data-range-mode=all]').click()
      await win.locator('[data-range-format=pptx]').click()
      assert(!await id('range-notes').isChecked())
      await pause(200)
      await shot('orbit-range')
      await id('range-export').click()
   }))
   assert.equal(Object.keys(office).filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).length,6)
   assert(!Object.keys(office).some(k=>k.startsWith('ppt/notesSlides/')))
   assert(Object.keys(office).some(k=>k.endsWith('.mp4')))
   assert(Object.keys(office).some(k=>k.startsWith('ppt/charts/')))
   const html=(await save('html',()=>menu('Export interactive HTML…'))).toString()
   assert(!html.includes('два спутника движутся'))
   assert(html.includes('video/mp4'))
   await menu('Export video…')
   await id('movie-export').waitFor()
   assert(!await id('movie-audio').isChecked())
   console.log('Movie plan',await id('movie-summary').innerText())
   await shot('orbit-movie')
   await save('mp4',()=>id('movie-save').click())
   await id('movie-export').waitFor({state:'hidden',timeout:15000})
   const video=path.join(folder,'Orbit.mp4')
   const report=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v','-show_entries','stream=duration,width,height,codec_name,nb_frames,r_frame_rate','-of','json',video],{encoding:'utf8'}))
   const stream=report.streams[0]
   console.log('Movie',stream)
   assert.equal(stream.codec_name,'h264')
   assert.equal(stream.width,1920)
   assert.equal(stream.height,1080)
   assert.equal(stream.r_frame_rate,'30/1')
   assert(Number(stream.duration)>=25)
   execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-i',video,'-f','null','-'])
   assert.deepEqual(errors,[]);assert.deepEqual(network,[])
   mkdirSync(deliver,{recursive:true})
   for(const ext of ['pdf','pptx','html','mp4'])copyFileSync(path.join(folder,'Orbit.'+ext),path.join(deliver,'Orbit.'+ext))
   console.log('PASS six-slide Orbit, linked PDF, PowerPoint with video and chart with no notes, offline HTML and H.264 video')
 }catch(err){
   console.log((await win.locator('body').innerText()).slice(-490));await shot('sample-export-error');throw err
 }finally{await finish()}
}
run().catch(err=>{console.error(err);process.exitCode=1})

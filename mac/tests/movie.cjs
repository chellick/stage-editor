'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {mkdtempSync,readFileSync,writeFileSync,existsSync,readdirSync} = require('node:fs')
const {setTimeout:delay} = require('node:timers/promises')
const {launch,root,tmp} = require('./harness.cjs')
const FF=x=>process.env[x.toUpperCase()]||x
function streams(file){
 return JSON.parse(execFileSync(FF('ffprobe'),['-v','error','-show_streams','-show_format','-of','json',file]))
}
function pixel(file,seconds){
 return [...execFileSync(FF('ffmpeg'),['-v','error','-ss',String(seconds),'-i',file,'-frames:v','1','-vf','crop=30:30:200:250,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-'])]
}
function energy(file,start,hz){
 const sr=8000
 const data=execFileSync(FF('ffmpeg'),['-v','error','-ss',String(start),'-t','0.5','-i',file,'-vn','-ac','1','-ar',String(sr),'-f','f32le','-'])
 let sin=0,cos=0
 for(let i=0;i<data.length/4;i++){
   const amp=data.readFloatLE(i*4)
   const theta=i*hz*2*Math.PI/sr
   sin+=Math.sin(theta)*amp
   cos+=Math.cos(theta)*amp
 }
 return Math.hypot(sin,cos)/(data.length/4)
}
async function run(){
 const dir=mkdtempSync(path.join(tmp,'video-'))
 const sample=path.join(dir,'Presentation.deck')
 const narration=path.join(dir,'Voice.wav')
 execFileSync('bun',['-e',"import {makeOfflineDeck} from './tests/helpers/export/offline-deck.ts'; await Bun.write(process.argv[1],await makeOfflineDeck(true))",sample],{cwd:path.join(root,'engine')})
 execFileSync(FF('ffmpeg'),['-v','error','-f','lavfi','-i','sine=frequency=660:sample_rate=48000:duration=20',narration])
 const {win,id,app,errors,network,shot,openFile,finish,menu,saveTo}=await launch({
   name:'movie',packaged:process.argv.includes('--release')
 })
 try{
   console.log('Files',dir)
   win.setDefaultTimeout(7500)
   await id('deck-tools').waitFor({timeout:18000})
   await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
   await openFile(sample)
   await win.locator('[data-slide-id]').nth(3).waitFor()
   const prop=k=>win.locator('[data-property="'+k+'"]').first()
   const choose=async(key,label)=>{
     await prop(key).click()
     await win.getByRole('option',{name:label,exact:true}).click()
   }
   const save=async(name)=>{
     const out=path.join(dir,name+'.mp4')
     await saveTo(out)
     await id('movie-save').click()
     const until=Date.now()+65000
     while(Date.now()<until&&!existsSync(out)){
       if(await id('movie-error').isVisible())throw Error(await id('movie-error').innerText())
       await delay(120)
     }
     assert(existsSync(out))
     await id('movie-export').waitFor({state:'hidden'})
     assert(!readFileSync(out).includes('DO NOT SHARE'))
     return out
   }
   await menu('Export video…')
   await id('movie-export').waitFor()
   assert(!(await id('movie-audio').isChecked()))
   await choose('movie-resolution','960 px')
   await choose('movie-fps','24 fps')
   await prop('movie-seconds').dblclick()
   await win.keyboard.press('Meta+a')
   await win.keyboard.type('2')
   await win.keyboard.press('Enter')
   await id('movie-audio').check()
   const [picker]=await Promise.all([win.waitForEvent('filechooser'),id('movie-narration').click()])
   await picker.setFiles(narration)
   await win.getByText('Voice.wav',{exact:true}).waitFor()
   await shot('stage-video-export')
   console.log('Summary',await id('movie-summary').innerText())
   const mixed=await save('Voice and clips')
   const info=streams(mixed)
   const [video,audio]=info.streams
   console.log('Export',video.codec_name,video.width,video.height,video.nb_frames,video.avg_frame_rate,audio.codec_name,info.format.duration)
   assert.equal(video.codec_name,'h264')
   assert.equal(video.width,960)
   assert.equal(video.height,540)
   assert.equal(video.avg_frame_rate,'24/1')
   assert.equal(audio.codec_name,'aac')
   assert.equal(audio.sample_rate,'48000')
   assert(Math.abs(Number(video.duration)-Number(audio.duration))<0.08)
   assert(Math.abs(Number(info.format.duration)-9)<0.08)
   const first=pixel(mixed,0.12),last=pixel(mixed,1.35)
   console.log('Cue frames',first,last)
   assert(first[0]>170&&first[2]<80)
   assert(last[2]>170&&last[0]<80)
   // Both the red and blue source frames acquire green from the overlay.
   assert(first[1]>=16&&first[1]<85)
   assert(last[1]>=16&&last[1]<85)
   const sung=energy(mixed,0.5,660)
   const inactive=energy(mixed,0.5,440)
   const mixedVoice=energy(mixed,5,660)
   const mixedClip=energy(mixed,5,440)
   console.log('Audible frequencies',sung,inactive,mixedVoice,mixedClip)
   assert(sung>0.015&&inactive<0.005&&mixedVoice>0.015&&mixedClip>0.015)
   await id('deck-share').click()
   await win.locator('[data-deck-export=movie]').click()
   await id('movie-export').waitFor()
   assert(!(await id('movie-audio').isChecked()))
   assert(!(await id('movie-narration').innerText()).includes('Voice.wav'))
   const original=path.join(dir,'Cancel.mp4')
   writeFileSync(original,'original')
   await saveTo(original)
   await id('movie-save').click()
   await id('movie-progress').waitFor()
   await id('movie-cancel').click()
   await delay(600)
   assert.equal(readFileSync(original,'utf8'),'original')
   assert(!readdirSync(dir).some(f=>f.endsWith('.stage-partial')))
   await menu('Export video…')
   await id('movie-export').waitFor()
   const silent=await save('Silent')
   assert.equal(streams(silent).streams.length,1)
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
 }catch(error){
   await shot('stage-video-export-error').catch(()=>{})
   console.log((await win.locator('body').innerText()).slice(-900))
   throw error
 }finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

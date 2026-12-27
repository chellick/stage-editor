'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {mkdtempSync,existsSync} = require('node:fs')
const {setTimeout:delay} = require('node:timers/promises')
const {launch,root,tmp} = require('./harness.cjs')
const FF=x=>process.env[x.toUpperCase()]||x
async function run(){
 const dir=mkdtempSync(path.join(tmp,'video-hd-'))
 const sample=path.join(dir,'Background.deck')
 const source=path.join(dir,'Source.mp4')
 const out=path.join(dir,'Movie.mp4')
 const colors=['red','green','blue']
 execFileSync(FF('ffmpeg'),['-v','error',...colors.flatMap(c=>['-f','lavfi','-i','color=c='+c+':s=1280x720:d=4:r=30']),'-f','lavfi','-i','sine=frequency=880:sample_rate=48000:duration=12','-filter_complex','[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]','-map','[v]','-map','3:a','-c:v','libx264','-preset','ultrafast','-g','30','-c:a','aac',source])
 execFileSync('bun',['-e',"import {makeMovieDeck} from './tests/helpers/export/movie-deck.ts'; await Bun.write(process.argv[2],await makeMovieDeck(new Uint8Array(await Bun.file(process.argv[1]).arrayBuffer())))",source,sample],{cwd:path.join(root,'engine')})
 const {win,id,app,errors,network,shot,openFile,finish,menu,saveTo}=await launch({
   name:'movie-hd',packaged:process.argv.includes('--release')
 })
 try{
   console.log('Files',dir)
   win.setDefaultTimeout(7500)
   await id('deck-tools').waitFor({timeout:18000})
   await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
   await openFile(sample)
   await id('deck-left').getByText('Background',{exact:true}).first().waitFor(); await delay(380)
   await menu('Export video…')
   await id('movie-export').waitFor()
   const seconds=win.locator('[data-property=movie-seconds]')
   await seconds.dblclick()
   await win.keyboard.press('Meta+a')
   await win.keyboard.type('16')
   await win.keyboard.press('Enter')
   await id('movie-audio').check()
   await saveTo(out)
   console.log('Summary',await id('movie-summary').innerText())
   await id('movie-save').click()
   const start=Date.now(),until=start+120000
   while(Date.now()<until&&!existsSync(out)){
     if(await id('movie-error').isVisible())throw Error(await id('movie-error').innerText())
     await delay(160)
   }
   console.log('Export ms',Date.now()-start)
   assert(existsSync(out))
   await id('movie-export').waitFor({state:'hidden'})
   const info=JSON.parse(execFileSync(FF('ffprobe'),['-v','error','-show_streams','-show_format','-of','json',out]))
   const [video,audio]=info.streams
   console.log('Export',video.codec_name,video.width,video.height,video.nb_frames,video.avg_frame_rate,audio.codec_name,info.format.duration)
   assert.equal(video.width,1920)
   assert.equal(video.height,1080)
   assert.equal(video.nb_frames,'480')
   assert.equal(audio.codec_name,'aac')
   for(const [time,index] of [[0.1,0],[2,1],[4.9,2],[5.5,0],[7.5,1],[10,2],[11,0],[15.9,2]]){
      const pixel=[...execFileSync(FF('ffmpeg'),['-v','error','-ss',String(time),'-i',out,'-frames:v','1','-vf','crop=30:30:200:250,scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-'])]
      console.log('frame',time,pixel)
      assert(pixel[index]>95)
      assert.equal(pixel.indexOf(Math.max(...pixel)),index)
   }
   const data=execFileSync(FF('ffmpeg'),['-v','error','-ss','10','-t','1','-i',out,'-vn','-ac','1','-ar','8000','-f','f32le','-'])
   let sin=0,cos=0
   for(let i=0;i<data.length/4;i++){
     sin+=data.readFloatLE(i*4)*Math.sin(i*2*Math.PI*1320/8000)
     cos+=data.readFloatLE(i*4)*Math.cos(i*2*Math.PI*1320/8000)
   }
   const energy=Math.hypot(sin,cos)/(data.length/4)
   console.log('1320Hz',energy)
   assert(energy>0.01)
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
 }catch(error){
   await shot('stage-video-export-hd-error').catch(()=>{})
   console.log((await win.locator('body').innerText()).slice(-900))
   throw error
 }finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

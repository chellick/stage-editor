'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const { mkdtempSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { launch, tmp } = require('./harness.cjs')

// Observe only the transfers from the actual player to the presentation GL surface.
// Registering another requestVideoFrameCallback in this test would change the cadence
// of Chromium's transparent video and could hide the bug.
async function observe(video, duration) {
  return video.evaluate(async (player, duration) => {
    const uploads = []
    const cleanups = []
    const view = player.closest('[data-test-id="slides-presentation"]')
    const start = performance.now()
    const quality = player.getVideoPlaybackQuality()
    try {
      for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
        for (const key of ['texImage2D','texSubImage2D']) {
          const original = context.prototype[key]
          context.prototype[key] = function(...args) {
            const result = original.apply(this, args)
            if (args.includes(player) && view.contains(this.canvas)) {
              uploads.push({ ms: performance.now() - start, time: player.currentTime })
            }
            return result
          }
          cleanups.push(() => { context.prototype[key] = original })
        }
      }
      await new Promise(resolve => setTimeout(resolve, duration))
      const seconds = (performance.now() - start) / 1000
      const gaps = uploads.slice(1).map((u,i) => u.ms - uploads[i].ms).sort((a,b) => a - b)
      return {
        canvas: [innerWidth,innerHeight], fullscreen: !!document.fullscreenElement,
        source: [player.videoWidth,player.videoHeight], rate: player.playbackRate,
        seconds, transfers:uploads.length, firstFive:uploads.filter(u=>u.ms<5000).length,
        fps:uploads.length/seconds, p95ms:gaps[Math.floor(0.95*gaps.length)], worstMs:gaps.at(-1),
        looped: uploads.some((u,i)=>i>0 && u.time < uploads[i-1].time - 1),
        totalVideoFrames: player.getVideoPlaybackQuality().totalVideoFrames - quality.totalVideoFrames
      }
    } finally { for (const restore of cleanups) restore() }
  }, duration)
}

async function run(){
  const fast = process.argv.includes('--60')
  const probe = process.argv.includes('--probe')
  const packaged = probe || process.argv.includes('--release')
  let clip
  if (fast) {
    clip = path.join(mkdtempSync(path.join(tmp,'video-rate-')),'60fps.mp4')
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=1920x1080:rate=60:duration=8',
      '-an','-vcodec','libx264','-preset','veryfast','-threads','4','-crf','20','-pix_fmt','yuv420p',clip])
  }
  const h=await launch({packaged,probe,name:fast?'video-rate-60':'video-rate',locale:'ru'})
  const {app,win,id,menu}=h
  try {
    win.setDefaultTimeout(12500)
    await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
    await id('slide-notes-field').waitFor({timeout:40000})
    if(fast) {
      const [chooser]=await Promise.all([win.waitForEvent('filechooser'),win.locator('[data-background=media]').first().click()])
      await chooser.setFiles(clip)
      await win.locator('[data-property=media]').first().waitFor()
    }else{
      await menu('Close tab')
      await id('stage-example').click()
      await win.waitForFunction(()=>document.querySelectorAll('[data-slide-id]').length===6)
      await win.locator('[data-slide-id]').first().click()
    }
    await id('deck-play').click()
    await id('slides-present-current').click()
    const show=id('slides-presentation')
    await show.waitFor()
    const video=show.locator('video').first()
    await win.waitForFunction(()=>[...document.querySelectorAll('[data-test-id=slides-presentation] video')].some(v=>v.currentTime>0.5&&!v.paused&&v.videoWidth===1920))
    const result=await observe(video,fast?5000:9600)
    console.log(JSON.stringify(result))
    assert(result.fullscreen,'Presentation left full screen during measurement')
    assert.deepEqual(result.source,[1920,1080])
    assert.equal(result.rate,1)
    if(!fast)assert(result.looped,'Playback must keep drawing across the loop')
    const fps=fast?60:30
    assert(result.fps >= fps*0.85 && result.fps < fps*1.1,'The canvas must follow the source rate')
    assert(result.p95ms < 2000/fps+8,'Frame updates must be evenly distributed')
    await win.keyboard.press('Escape')
    await show.waitFor({state:'hidden'})
    assert.deepEqual(h.errors,[])
    assert.deepEqual(h.network,[])
  }finally{await h.finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

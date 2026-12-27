'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const {launch,tmp} = require('./harness.cjs')

// Record the same Orbit poll as it enters and leaves the stage. A final screenshot
// alone misses the old poster that appeared for the duration of a transition.
async function record(win) {
  await win.evaluate(() => {
    const samples = []
    const start = performance.now()
    const first = document.querySelector('[data-interaction=poll]')
    let active = true
    let identity = first
    function frame() {
      const poll = document.querySelector('[data-interaction=poll]')
      const dot = poll?.querySelector('[data-live-choice] span.rounded-full')
      const rect = dot?.getBoundingClientRect()
      if (poll) identity ??= poll
      let opacity = 1
      for(let el=dot;el;el=el.parentElement) opacity *= Number(getComputedStyle(el).opacity)
      samples.push({
        ms: performance.now()-start, width: rect?.width??0, height: rect?.height??0,
        opacity:rect?.width ? opacity : 0, same: !poll || identity===poll,
        radius:dot ? getComputedStyle(dot).borderTopLeftRadius : ''
      })
      if(active) requestAnimationFrame(frame)
    }
    window.endRecording = () => {active=false; return samples}
    frame()
  })
}
async function stop(win) {
  const all=await win.evaluate(()=>window.endRecording())
  const visible=all.filter(f=>f.opacity>0.01)
  const partial=visible.filter(f=>f.opacity<0.99)
  const frames={frames:all.length,visible:visible.length,partial:partial.length,
    first:visible[0],last:visible.at(-1),changed:visible.some(f=>!f.same)}
  console.log(JSON.stringify(frames))
  return {visible,partial,frames}
}
function verify(trace) {
  assert(trace.partial.length>=2,'The live component must fade with its slide')
  assert(!trace.frames.changed,'The component must stay mounted')
  for(const sample of trace.visible) {
    assert(Math.abs(sample.width-sample.height)<.05,'Marker distorted during transition')
    assert(sample.radius==='50%'||parseFloat(sample.radius)>=14,'Marker lost its round corners')
  }
}
async function run(){
  const probe=process.argv.includes('--probe')
  const h=await launch({packaged:probe||process.argv.includes('--release'),probe,locale:'ru',name:'live-geometry'})
  const {win,app,id,menu}=h
  try{
    win.setDefaultTimeout(7500)
    await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
    await id('slide-notes-field').waitFor({timeout:40000})
    await menu('Close tab')
    const file=process.argv.find(arg=>arg.startsWith('--file='))
    if(file)await h.openFile(path.resolve(file.slice('--file='.length)))
    else await id('stage-example').click()
    await win.waitForFunction(()=>document.querySelectorAll('[data-slide-id]').length===6)
    await win.locator('[data-slide-id]').nth(2).click()
    const full=process.argv.includes('--fullscreen')
    if(!full) await win.evaluate(()=>{
      // Exercise Stage's windowed mode with different projector sizes in one run.
      Element.prototype.requestFullscreen=async()=>{throw new Error('Windowed test')}
    })
    await id('deck-play').click()
    await id('slides-present-current').click()
    const show=id('slides-presentation')
    await show.waitFor()
    const resize=async(w,h)=>{
      await show.evaluate((el,[width,height])=>{
        el.style.width=width+'px'
        el.style.height=height+'px'
      },[w,h])
      await win.waitForTimeout(100)
    }
    if(!full)await resize(1280,720)
    else await win.waitForFunction(()=>!!document.fullscreenElement)
    await win.waitForTimeout(270)
    await record(win)
    await win.keyboard.press('ArrowRight')
    await win.waitForTimeout(240)
    const capture=async label=>win.screenshot({path:path.join(tmp,'poll-'+label+'.png'),scale:'css'})
    await capture('enter')
    await win.waitForTimeout(360)
    const enter=await stop(win)
    const poll=show.locator('[data-interaction=poll]')
    await poll.waitFor()
    await capture('rest')
    const metrics=()=>poll.evaluate(el=>{
      const root=el.closest('[data-test-id=slides-presentation]').getBoundingClientRect()
      const answer=el.querySelector('[data-live-choice]')
      const dot=answer.querySelector('span.rounded-full').getBoundingClientRect()
      const text=el.querySelector('h3').getBoundingClientRect()
      const rect=el.getBoundingClientRect()
      const scale=Math.min(root.width/1920,root.height/1080)
      const x=root.x+(root.width-1920*scale)/2
      const y=root.y+(root.height-1080*scale)/2
      const local=r=>[r.width/scale,r.height/scale,(r.x-x)/scale,(r.y-y)/scale]
      return {viewport:[root.width,root.height],widget:local(rect),dot:local(dot),title:local(text)}
    })
    const baseline=await metrics()
    console.log(JSON.stringify(baseline))
    verify(enter)
    const near=(a,b)=>a.forEach((v,i)=>assert(Math.abs(v-b[i])<.15,JSON.stringify({a,b})))
    near(baseline.widget,[844,480,963,294])
    const diameter=28*844/920
    near(baseline.dot.slice(0,2),[diameter,diameter])
    if(!full) {
      for(const size of [[960,720],[1260,540],[600,780],[1280,720]]) {
        await win.evaluate(scale=>{document.documentElement.dataset.interfaceScale=scale},size[0]===600?'150':'100')
        await resize(...size)
        const view=await metrics()
        for(const key of ['widget','dot','title']) near(view[key],baseline[key])
        console.log('Consistent slide geometry',view.viewport)
      }
    }
    const choice=poll.locator('[data-live-choice="2"]')
    await choice.click()
    assert.equal(await choice.getAttribute('aria-pressed'),'true')
    await win.waitForTimeout(220)
    await record(win)
    await win.keyboard.press('ArrowRight')
    await win.waitForTimeout(650)
    verify(await stop(win))
    await poll.waitFor({state:'detached'})
    await win.keyboard.press('Escape')
    await show.waitFor({state:'hidden'})
    assert.deepEqual(h.errors,[])
    assert.deepEqual(h.network,[])
  }finally{await h.finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

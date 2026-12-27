'use strict'
const {launch}=require('./harness.cjs')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
async function run(){
 const ru=process.argv.includes('--ru')
 const h=await launch({name:'play-menu',locale:ru?'ru':'en-US',packaged:process.argv.includes('--release')})
 const {win,app,menu,id,errors,shot,network,finish}=h
 const play=id('deck-play'),choose=id('play-choices'),show=id('slides-presentation')
 const notes=()=>app.windows().find(p=>p.url().includes('/pages/presenter.html'))
 async function wait(fn,label){
  for(let i=0;i<100;i++){if(await fn())return;await pause(60)}
  throw Error('Wait failed '+label)
 }
 async function start(withNotes=false){
    await show.waitFor()
    if(withNotes){
      await wait(notes,'presenter')
      await notes().locator('[data-test-id="presenter-notes"]').waitFor()
    }else assert.ok(!notes())
    await pause(230)
    await win.keyboard.press('Escape')
    await show.waitFor({state:'hidden'})
    if(withNotes){
      const privateWindow=notes()
      assert.ok(privateWindow)
      await privateWindow.locator('[data-test-id="presenter-ended"]').waitFor({timeout:4000})
      await privateWindow.keyboard.down('Escape').catch(e=>{if(!privateWindow.isClosed())throw e})
      await wait(()=>!notes(),'close presenter')
    }
    await pause(180)
 }
 try{
    win.setDefaultTimeout(4800)
    await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(904,1122)})
    await id('deck-tools').waitFor({timeout:18000})
    await menu('Open example deck')
    await wait(async()=>await win.locator('[data-slide-id]').count()===6)
    await win.locator('[data-slide-id]').nth(2).click()
    await pause(420)
    await play.click()
    await choose.waitFor()
    assert.equal(await show.isVisible(),false)
    await wait(async()=>await choose.locator('img').first().evaluate(img=>img.naturalWidth>200),'thumb')
    await choose.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)))
    const bounds=await choose.boundingBox()
    const buttons=await choose.locator('button').evaluateAll(bs=>bs.map(el=>[el.dataset.testId,el.offsetWidth,el.offsetHeight,el.innerText.slice(0,39)]))
    const playRect=await play.boundingBox()
    console.log('Geometry',bounds,buttons,playRect)
    assert.equal(Math.round(bounds.width),368)
    assert.equal(Math.round(bounds.height),220)
    assert.equal(Math.round(playRect.width),32)
    assert.equal(Math.round(playRect.height),32)
    assert.ok(Math.abs((playRect.x+32)-(bounds.x+bounds.width))<3)
    assert.ok(Math.abs(buttons[0][1]-184)<=1)
    await shot('play-menu-'+(ru?'ru':'en'))
    await id('slides-present-current').focus()
    await win.keyboard.press('ArrowRight')
    assert.equal(await win.evaluate(()=>document.activeElement?.dataset.testId),'slides-present-notes')
    await win.keyboard.press('Enter')
    await start(true)
    await id('slides-present').click()
    await id('slides-present-start').click()
    await show.waitFor()
    assert.match(await show.getAttribute('aria-label'),/1.*6/)
    await start()
    for(const [keys,notes] of [['Meta+Alt+Enter',false],['Meta+Alt+Shift+Enter',true],['Meta+Enter',false]]){
      await win.keyboard.press(keys)
      await start(notes)
      console.log(keys,'passed')
    }
    assert.deepEqual(network,[])
    assert.deepEqual(errors,[])
 }catch(error){console.log((await win.locator('body').innerText()).slice(-600));await shot('play-menu-failed').catch(()=>{});throw error}
 finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

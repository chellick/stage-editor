'use strict'
const { chromium }=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path')
const { setTimeout: delay }=require('node:timers/promises')
const { launch,evidence }=require('./harness.cjs')
async function eventually(fn,label,timeout=10000){
  const limit=Date.now()+timeout
  do{
    if(await fn())return
    await delay(80)
  }while(Date.now()<limit)
  throw Error('Timed out waiting for '+label)
}
async function run(engage){
  const {win,id,errors,shot,finish,app,network,saveTo}=await launch({
    name:engage?'engagement':'audience',packaged:process.argv.includes('--release'),args:['--audience-loopback-only']
  })
  let browser
  const audienceErrors=[]
  try{
    win.setDefaultTimeout(7500)
    await id('deck-tools').waitFor({timeout:18000})
    const notes=id('slide-notes-field')
    await notes.fill('Speaker-only 567')
    await notes.blur()
    await id('slides-add').click()
    await eventually(async()=>await win.locator('[data-slide-id]').count()===2,'second slide')
    await win.locator('[data-slide-id]').first().click()
    await id('deck-actions').click()
    await id('deck-action-search').fill('poll')
    await win.locator('[data-action=insert-poll]').first().click()
    await id('live-question').fill('Where should we present next?')
    await id('live-question').blur()
    for(const [i,city] of ['Tokyo','Иркутск','Oslo'].entries()){
      const input=win.locator('[data-choice-input="'+i+'"]').first()
      await input.fill(city)
      await input.blur()
    }
    await id('deck-share').click()
    await id('audience-share').click()
    await id('audience-panel').waitFor()
    assert.match(await id('audience-privacy').innerText(),/unencrypted/)
    assert.equal(await id('audience-url').count(),0)
    await shot('stage-audience-start')
    await id('audience-start').click()
    await id('audience-qr').waitFor({timeout:13000})
    const url=(await id('audience-url').innerText()).trim()
    assert.equal(new URL(url).hostname,'127.0.0.1')
    browser=await chromium.launch({
      executablePath:process.env.STAGE_TEST_BROWSER,
      headless:true,args:['--disable-background-networking']
    })
    async function audience(locale) {
      const guest=await browser.newPage({locale,viewport:{width:393,height:852},deviceScaleFactor:1})
      guest.setDefaultTimeout(6000)
      guest.on('pageerror',error=>audienceErrors.push(String(error)))
      await guest.route('**/*',route=>{
        if(!route.request().url().startsWith(url))return route.abort()
        return route.continue()
      })
      await guest.goto(url,{waitUntil:'domcontentloaded'})
      await guest.locator('article').first().waitFor()
      await eventually(()=>guest.locator('#slide').evaluate(node=>node.naturalWidth>800),'audience image')
      assert(!(await guest.locator('body').innerText()).includes('Speaker-only'))
      assert((await guest.locator('h2').innerText()).includes('Where should'))
      return guest
    }
    const a=await audience('en-US')
    const b=await audience('ru-RU')
    await eventually(async()=>await id('audience-count').innerText()==='2','two independent viewers')
    if(engage){
      await engage({app,win,id,a,b,saveTo,shot,eventually,url})
      assert.deepEqual(network,[])
      assert.deepEqual(errors,[])
      assert.deepEqual(audienceErrors,[])
      return
    }
    await a.getByRole('button',{name:/Иркутск/}).click()
    await b.getByRole('button',{name:/Oslo/}).click()
    const live=win.locator('[data-interaction=poll]').first()
    await eventually(async()=>/· 2/.test(await live.innerText()),'two tallies on presenter screen')
    await eventually(async()=>await a.locator('button strong').nth(2).innerText()==='1','updated result on both devices')
    await shot('stage-audience-qr')
    await b.screenshot({path:path.join(evidence,'stage-audience-phone.png')})
    await id('audience-toggle').click()
    await live.getByRole('button',{name:'Hide results'}).click()
    await a.getByText('Results hidden',{exact:false}).first().waitFor()
    await b.getByText('Результаты скрыты',{exact:false}).first().waitFor()
    await live.getByRole('button',{name:'Reset results'}).click()
    await eventually(async()=>await a.locator('button[aria-pressed=true]').count()===0,'clear selected choice after reset')
    await id('audience-toggle').click()
    await id('audience-pause').click()
    await a.locator('#slide').waitFor({state:'hidden'})
    assert.equal(await a.locator('article').count(),0)
    await id('audience-pause').click()
    await a.locator('article').first().waitFor()
    await id('audience-toggle').click()
    const imageBefore=await a.locator('#slide').getAttribute('src')
    await win.keyboard.press('i')
    await id('show-ink').waitFor()
    await win.mouse.move(350,310)
    await win.mouse.down()
    await win.mouse.move(530,325,{steps:10})
    await win.mouse.up()
    await eventually(async()=>await a.locator('#slide').getAttribute('src')!==imageBefore,'new audience image after ink')
    await win.keyboard.press('a')
    await win.keyboard.press('b')
    await a.locator('#slide').waitFor({state:'hidden'})
    assert.equal(await a.locator('article').count(),0)
    await win.keyboard.press('b')
    await a.locator('article').first().waitFor()
    await win.mouse.click(100,250)
    await eventually(async()=>await a.locator('#counter').innerText()==='Slide 2 / 2','remote slide change')
    assert.equal(await a.locator('article').count(),0)
    await id('audience-toggle').click()
    await id('audience-stop').click()
    await a.locator('#status[data-mode=ended]').waitFor()
    await assert.rejects(fetch(url))
    await id('audience-start').click()
    await id('audience-url').waitFor()
    const second=(await id('audience-url').innerText()).trim()
    assert.notEqual(url,second)
    await win.keyboard.press('Escape')
    await id('slides-presentation').waitFor({state:'hidden'})
    await eventually(async()=>fetch(second).then(()=>false,()=>true),'server stopped on presentation exit')
    assert.deepEqual(errors,[])
    assert.deepEqual(audienceErrors,[])
    console.log('Verified desktop share, two isolated viewers, votes, hidden results, reset, pause, slide changes, link rotation and shutdown.')
  }catch(error){
    await shot('stage-audience-error').catch(()=>{})
    console.log('State',(await win.locator('body').innerText()).slice(-900))
    throw error
  }finally{await browser?.close();await finish()}
}
module.exports={run}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1})

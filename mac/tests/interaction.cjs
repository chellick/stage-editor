'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const {mkdtempSync,statSync,copyFileSync} = require('node:fs')
const {setTimeout:delay} = require('node:timers/promises')
const {chromium} = require('playwright-core')
const {pathToFileURL} = require('node:url')
const {launch,tmp} = require('./harness.cjs')

async function ready(file){
  for(let i=0;i<180;i++){if(statSync(file,{throwIfNoEntry:false})?.size>50)return;await delay(60)}
  throw Error('Missing '+file)
}
async function exercise(page){
  const screen=name=>page.locator('.stage-prototype[data-screen="'+name+'"]').waitFor()
  await screen('Day')
  const target=page.locator('.proto-target')
  assert.equal(await target.count(),1)
  const {x,y,width,height}=await target.boundingBox()
  const hover=()=>page.mouse.move(x+width/2,y+height/2)
  await hover()
  await screen('Hover')
  await page.mouse.move(x-width*.25,y)
  await screen('Day')
  await hover()
  await screen('Hover')
  await page.locator('.proto-drawing').evaluate(canvas=>{
    const ctx=canvas.getContext('2d')
    const samples=[]
    window.smartSamples=samples
    function sample(){
      const rgba=ctx.getImageData(0,canvas.height/2,canvas.width,1).data
      let min=640,max=0
      for(let x=Math.round(canvas.width*210/640);x<canvas.width*430/640;x++){
        if(rgba[x*4]>220&&rgba[x*4+1]>175){min=Math.min(min,x);max=Math.max(max,x)}
      }
      samples.push(Math.round((min+max)*320/canvas.width))
      if(samples.length<160)requestAnimationFrame(sample)
    }
    sample()
  })
  await page.mouse.down()
  await page.mouse.up()
  await screen('Night')
  const positions=await page.evaluate(()=>window.smartSamples)
  console.log('Thumb centres',positions.length,[...new Set(positions)].slice(0,20))
  assert.ok(positions.some(x=>x>302&&x<338),'No actual movement through the middle')
  assert.ok(positions.some(x=>x>360&&x<379),'Missing final position')
  await page.keyboard.press('Space')
  await screen('Day')
  await page.mouse.move(x-width*.25,y)
  await hover()
  await page.mouse.down()
  await page.mouse.up()
  await screen('Night')
  console.log('Hover, leave, click during hover, keyboard and Smart Animate passed')
}
async function run(){
 const dir=mkdtempSync(path.join(tmp,'smart-'))
 const example=path.join(dir,'Switch.fig')
 const design=path.join(dir,'Chain.fig'),copy=path.join(dir,'Restored.fig'),html=path.join(dir,'Switch.html')
 const probe=process.argv.includes('--probe')
 const h=await launch({probe,packaged:probe||process.argv.includes('--release'),name:'smart',locale:'ru'})
 const {app,win,id,menu,saveTo,openFile,errors,network,shot,finish}=h
 const close=async()=>{await win.keyboard.press('Escape');await id('design-preview').waitFor({state:'hidden'})}
 const links=win.locator('[data-design-link]'),rows=win.locator('[data-flow-index]')
 async function selectSwitch(){
   await id('design-prototype').click()
   await links.first().waitFor({state:'attached'})
   console.log('Links',await links.count())
   await win.locator('[data-design-edit]').first().dispatchEvent('click')
   await id('design-trigger').waitFor()
   await rows.first().click()
 }
 try{
  win.setDefaultTimeout(5800)
  await id('deck-tools').waitFor({timeout:35000})
  await app.evaluate(({app,BrowserWindow,Menu})=>{
    app.addRecentDocument=()=>{}
    const main=BrowserWindow.getAllWindows()[0]
    main.setContentSize(1440,900)
    Menu.getApplicationMenu().getMenuItemById('theme-dark').click({},main)
    app.hide()
  })
  await id('stage-new-design').click()
  await id('design-demo').click()
  await selectSwitch()
  assert.equal(await rows.count(),3)
  assert.equal(await id('design-transition').inputValue(),'smart')
  await delay(310)
  await shot('design-smart-panel')
  await id('design-play').click()
  await exercise(win)
  await shot('design-smart-preview')
  await saveTo(html)
  await id('design-export').click()
  await ready(html)
  await close()
  await saveTo(example)
  await menu('Save as…')
  await ready(example)
  console.log('HTML',html)
  if(process.env.STAGE_TEST_BROWSER){
    const browser=await chromium.launch({executablePath:process.env.STAGE_TEST_BROWSER,headless:true})
    try{
      const page=await browser.newPage({offline:true,viewport:{width:393,height:852}})
      page.setDefaultTimeout(5000)
      page.on('pageerror',err=>errors.push(String(err)))
      page.on('request',req=>{if(/^https?:/.test(req.url()))network.push(req.url())})
      await page.goto(pathToFileURL(html).href)
      await exercise(page)
    }finally{await browser.close()}
  }
  const screen=name=>win.locator('[data-test-id="design-preview"][data-screen="'+name+'"]').waitFor()
  await rows.nth(1).click()
  for (const event of ['press','drag','enter','leave','down','up']){
    await id('design-trigger').selectOption(event)
    await id('design-play').click()
    await screen('Day')
    const box=await win.locator('.proto-target').boundingBox()
    const cx=box.x+box.width/2,cy=box.y+box.height/2
    await win.mouse.move(cx,cy)
    if(event==='leave')await win.mouse.move(box.x-40,cy)
    if(['press','down','up','drag'].includes(event))await win.mouse.down()
    if(event==='drag')await win.mouse.move(cx+26,cy,{steps:4})
    if(event==='up')await win.mouse.up()
    await screen('Hover')
    if(event==='press'||event==='down'||event==='drag')await win.mouse.up()
    if(event==='up'||event==='press')await screen('Night')
    await close()
  }
  console.log('Press, drag, enter, leave, down, up verified')
  await id('design-trigger').selectOption('hover')
  await id('design-add').click()
  assert.equal(await rows.count(),4)
  await id('design-trigger').selectOption('press')
  await id('design-curve').waitFor({state:'hidden'})
  await id('design-earlier').click()
  assert.equal(await rows.nth(2).getAttribute('aria-pressed'),'true')
  await id('design-later').click()
  await id('design-disconnect').click()
  assert.equal(await rows.count(),3)
  await rows.first().click()
  await id('design-chain').click()
  await id('design-target').selectOption({label:'Hover'})
  await id('design-curve').selectOption('spring')
  await id('design-trigger').selectOption('click')
  await saveTo(design)
  await menu('Save as…')
  await ready(design)
  copyFileSync(design,copy)
  await openFile(copy)
  await win.locator('[role="tab"][aria-selected="true"]').filter({hasText:'Restored'}).waitFor()
  await selectSwitch()
  console.log('Restored',await rows.allTextContents())
  assert.equal(await rows.count(),4)
  await rows.last().click()
  assert.equal(await id('design-curve').inputValue(),'spring')
  await id('design-play').click()
  await win.locator('[data-screen="Day"] .proto-target').focus()
  await win.keyboard.press('Enter')
  await win.locator('[data-screen="Night"]').waitFor()
  await win.locator('[data-screen="Hover"]').waitFor()
  console.log('Chain, save, reopen and order verified',design)
  await close()
  assert.deepEqual(errors,[])
  assert.deepEqual(network,[])
 }catch(e){await shot('design-smart-failure').catch(()=>{});throw e}finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

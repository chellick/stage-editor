'use strict'
const {launch,root,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const {zipSync,strToU8}=require('../../engine/node_modules/fflate')
const {setTimeout:pause}=require('node:timers/promises')
const {mkdtempSync,readFileSync,writeFileSync}=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
async function run(){
 const h=await launch({name:'handbook',locale:'ru',packaged:process.argv.includes('--release')})
 const {win,app,menu,id,errors,shot,network,finish}=h
 const md=readFileSync(path.join(root,'PLUGINS.md'),'utf8')
 const blocks=Array.from(md.matchAll(/```(js|json|html)\n([^\x60]+?)\n```/g),match=>match[2])
 const dest=path.join(mkdtempSync(path.join(tmp,'guide-')),'Test.zip')
 async function close(){await win.keyboard.press('Escape');await pause(200)}
 try{
  win.setDefaultTimeout(5800)
  await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
  await id('deck-tools').waitFor({timeout:18000})
  const text=await execute(h,blocks[0])
  assert.match(text,/Добавлен номер 1/)
  const code='const layer=stage.currentSlide.children.at(-1);console.log(JSON.stringify({n:layer.characters,size:layer.fontSize,m:stage.getAnimation(layer)?.style}))'
  assert.deepEqual(JSON.parse(await execute(h,code)),{n:'01 / 1',size:36,m:'FADE'})
  writeFileSync(dest,zipSync({'manifest.json':strToU8(blocks[1]),'code.js':strToU8(blocks[2]),'ui.html':strToU8(blocks[3])}))
  await menu('Manage plugins…')
  const chooser=win.waitForEvent('filechooser')
  await id('plugin-import').click()
  await (await chooser).setFiles(dest)
  await id('plugin-run').click()
  const frame=win.frameLocator('[data-test-id=plugin-ui]')
  await frame.locator('#count').click()
  await frame.getByText('1',{exact:true}).waitFor()
  await shot('handbook-panel')
  await id('plugin-stop').click();await close()
  await menu('Undo')
  assert.equal(await execute(h,'console.log(stage.currentSlide.children.length)'),'0')
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  console.log('Both JavaScript listings and the HTML panel in PLUGINS.md passed, including Undo.')
 }catch(error){console.log((await win.locator('body').innerText()).slice(-400));await shot('handbook-failed').catch(()=>{});throw error}
 finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

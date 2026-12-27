'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const { readFileSync, mkdtempSync, statSync } = require('node:fs')
const { setTimeout: delay } = require('node:timers/promises')
const { launch, root, tmp } = require('./harness.cjs')
const { unzipSync, strFromU8 } = require(path.join(root, 'engine/node_modules/fflate'))

async function eventually(fn, label, timeout=16000) {
  const end=Date.now()+timeout
  do {
    if(await fn())return
    await delay(80)
  } while(Date.now()<end)
  throw new Error('Timed out waiting for '+label)
}
async function run(){
  const dir=mkdtempSync(path.join(tmp,'pptx-'))
  const pptx=path.join(dir,'Spotlight — тест.pptx')
  const deck=path.join(dir,'Spotlight — тест.deck')
  const clip=path.join(root,'engine/tests/fixtures/media/red-blue.webm')
  const {app,win,id,errors,shot,menu,saveTo,openFile,finish}=await launch({
    name:'pptx',packaged:process.argv.includes('--release')
  })
  try {
    await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
    const notes=id('slide-notes-field')
    const note='Видео • verified speaker notes'
    await notes.waitFor({timeout:18000})
    await notes.fill(note)
    await notes.blur()
    const file=win.waitForEvent('filechooser')
    await id('deck-media').click()
    await (await file).setFiles(clip)
    await win.locator('[data-property="media"]').waitFor({timeout:10000})
    await menu('New blank slide')
    await eventually(async()=>await win.locator('[data-slide-id]').count()===2,'second slide')
    await notes.fill('Second slide')
    await notes.blur()
    await saveTo(pptx)
    await menu('Export PowerPoint…')
    await eventually(()=>statSync(pptx,{throwIfNoEntry:false})?.size,'pptx export')
    const original=readFileSync(pptx)
    const files=unzipSync(original)
    const clipFiles=Object.keys(files).filter(name=>name.endsWith('.webm'))
    assert.equal(clipFiles.length,1)
    assert.deepEqual(Buffer.from(files[clipFiles[0]]),readFileSync(clip))
    assert.match(strFromU8(files['ppt/slides/slide1.xml']),/<p14:media /)
    await openFile(pptx)
    await eventually(async()=>await notes.inputValue()===note,'reopened first slide and notes')
    await id('deck-play').click()
    await id('slides-present-current').click()
    await id('slides-presentation').waitFor({timeout:5000})
    const overlay=win.locator('[data-slot="media-control"]')
    await overlay.getByRole('button',{name:'Play or pause'}).click({position:{x:10,y:12}})
    await eventually(async()=>overlay.locator('video').evaluate(video=>video.currentTime>.3),'embedded video playback')
    await shot('stage-pptx-playback')
    await win.keyboard.press('Escape')
    await id('slides-presentation').waitFor({state:'hidden',timeout:5000})
    await notes.fill('Imported and edited')
    await notes.blur()
    await saveTo(deck)
    await menu('Save')
    await eventually(()=>statSync(deck,{throwIfNoEntry:false})?.size,'edited .deck save')
    const saved=unzipSync(readFileSync(deck))
    assert.equal(Object.keys(saved).filter(name=>name.startsWith('videos/')&&!name.endsWith('/')).length,1)
    assert.deepEqual(readFileSync(pptx),original)
    const defaults=await app.evaluate(()=>globalThis.testSaveCalls)
    assert.ok(defaults.at(-1).endsWith('.deck'))
    assert.equal(errors.length,0)
    console.log('PPTX roundtrip',defaults,'source unchanged, notes and video verified')
  }catch(error) {
    await shot('stage-pptx-error').catch(()=>{})
    console.log('Dialogs',await app.evaluate(()=>globalThis.testSaveCalls))
    console.log('Page',(await win.locator('body').innerText()).slice(0,800))
    throw error
  }finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

'use strict'
const {launch,tmp,root}=require('./harness.cjs')
const {mkdtempSync,statSync,readFileSync,writeFileSync}=require('node:fs')
const {unzipSync,zipSync}=require('../../engine/node_modules/fflate')
const path=require('node:path')
const {setTimeout:pause}=require('node:timers/promises')
const assert=require('node:assert/strict')
const folder=mkdtempSync(path.join(tmp,'lost-'))
const dest=path.join(folder,'broken.deck')
const revived=path.join(folder,'revived.deck')
const sample=path.join(root,'engine/public/Orbit.deck')
const movie=path.join(root,'sample/Orbit.mp4')
const data=unzipSync(readFileSync(sample))
const key=Object.keys(data).find(s=>s.startsWith('videos/'))
assert.ok(key)
assert.ok(data[key].byteLength>4000000)
delete data[key]
writeFileSync(dest,zipSync(data,{level:1}))
async function waitFor(fn){
 for(let attempt=0;attempt<130;attempt++){if(await fn())return;await pause(60)}
 throw Error('Wait failed '+fn.toString())
}
async function run(){
 const h=await launch({name:'lost-media',packaged:process.argv.includes('--release'),locale:'ru'})
 const {app,win,id,menu,shot,errors,network,finish,saveTo,openFile}=h
 const missing=win.locator('[data-check-issue="missingClip"]')
 try{
    win.setDefaultTimeout(5800)
    await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
    await id('deck-tools').waitFor({timeout:18000})
    await openFile(dest);await waitFor(async()=>await win.locator('[data-slide-id]').count()===6)
    await pause(500)
    await id('deck-share').click()
    await id('share-check').click()
    await missing.waitFor()
    await shot('check-video')
    const choice=win.waitForEvent('filechooser')
    await missing.locator('[data-check-fix="replaceClip"]').click()
    await (await choice).setFiles(movie)
    await missing.waitFor({state:'hidden',timeout:8500})
    await id('check-empty').waitFor()
    await win.keyboard.press('Escape')
    await id('deck-check').waitFor({state:'hidden'})
    await pause(280)
    await saveTo(revived);await menu('Save')
    await waitFor(()=>statSync(revived,{throwIfNoEntry:false})?.size>4500000)
    const again=unzipSync(readFileSync(revived))
    assert.ok(again[key])
    assert.deepEqual(Buffer.from(again[key]),readFileSync(movie))
    assert.ok(!unzipSync(readFileSync(dest))[key])
    console.log('Offline report spotted absent media. Replacement put back the exact original payload in the new deck.')
    assert.deepEqual(network,[])
    assert.deepEqual(errors,[])
 }catch(e){console.log((await win.locator('body').innerText()).slice(-800));await shot('check-video-failed').catch(()=>{});throw e}
 finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

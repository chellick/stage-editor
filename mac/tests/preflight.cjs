'use strict'
const assert=require('node:assert/strict')
const path=require('node:path')
const {mkdtempSync,statSync,readFileSync}=require('node:fs')
const {setTimeout:pause}=require('node:timers/promises')
const {launch,tmp,root}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const create=`
const slides=figma.getSlideGrid().flat()
const first=slides[0],last=slides[slides.length-1]
last.isSkippedSlide=true
stage.setPlayback(first,{autoplay:true,loop:false,rate:1.5,start:1,end:7})
stage.setTransition(first,{style:'DISSOLVE',delay:1})
stage.setNotes(first,'PRIVATE_PAYLOAD_SAMPLE')
const box=figma.createRectangle();first.appendChild(box)
box.name='NO_EXPORT_ME';box.x=120;box.y=520
stage.setLink(box,last)
const text=figma.createText();first.appendChild(text)
await figma.loadFontAsync({family:'Inter',style:'Regular'})
text.fontSize=72;text.characters='АБВ ГДЕ ЖЗИ КЛМ НОП РСТ УФХ ЦЧШ ЩЪЫ ЬЭЮ Я'
text.name='Отрезан';text.textAutoResize='NONE';text.resize(352,104)
text.x=-44;text.y=110
const empty=figma.createSlide()
const rect=figma.createRectangle();empty.appendChild(rect)
rect.visible=false
stage.setLink(rect,last)
const low=figma.createSlide()
low.fills=[figma.util.solidPaint('#FFFFFF')]
const word=figma.createText();low.appendChild(word)
word.characters='Low';word.fills=[figma.util.solidPaint('#EEEEEE')]
word.x=65;word.y=56
const remote=figma.createRectangle()
low.appendChild(remote);remote.x=30;remote.y=300
stage.setLink(remote,'https://example.test/PRIVATE_LINK')
figma.currentPage.selection=[]
console.log(JSON.stringify({wanted:slides[1].id,first:first.id,last:last.id,link:box.id,text:text.id}))`
async function until(fn,reason,timeout=6500){
 const end=Date.now()+timeout
 while(Date.now()<end){if(await fn())return;await pause(50)}
 throw Error(reason)
}
async function run(){
 const h=await launch({name:'preflight',packaged:process.argv.includes('--release'),locale:'ru'})
 const {win,id,app,menu,saveTo,openFile,errors,shot,network,finish}=h
 const dir=mkdtempSync(path.join(tmp,'preflight-'))
 const file=path.join(dir,'check.json'),deck=path.join(dir,'repaired.deck')
 const rows=win.locator('[data-check-issue]')
 const byType=code=>win.locator('[data-check-issue="'+code+'"]')
 const count=async()=>await rows.evaluateAll(rs=>rs.map(r=>r.dataset.checkIssue))
 async function check(){
    await menu('Check presentation…')
    await id('check-stats').waitFor()
    await pause(140)
    if(await id('check-stale').isVisible()){await id('check-refresh').click();await pause(200)}
    assert.ok(!await id('check-stale').isVisible(),'Unexpected dirty state')
 }
 const close=async()=>{await win.keyboard.press('Escape');await id('deck-check').waitFor({state:'hidden'});await pause(150)}
 async function fix(q){
    const target=win.locator('[data-check-fix="'+q+'"]').first()
    await target.click()
    await pause(240)
    assert.equal(await id('check-stale').isVisible(),false,'stale after '+q)
    console.log(q,await count())
 }
 try{
    win.setDefaultTimeout(4500)
    await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
    await id('deck-tools').waitFor({timeout:18000})
    await menu('Open example deck')
    await until(async()=>await win.locator('[data-slide-id]').count()===6,'Open Orbit')
    await pause(480)
    await check()
    console.log('Orbit baseline',await count(),await id('check-stats').innerText())
    await shot('check-orbit')
    await close()
    const ids=JSON.parse(await execute(h,create))
    console.log('Sample loaded',ids)
    await pause(360)
    await check()
    console.log('Problems',await count(),await id('check-stats').innerText())
    await shot('check-problems')
    for(const expected of ['link','blank','skip','timing','outside','clips','faint']){
       assert.ok((await count()).includes(expected),'Not found '+expected)
    }
    await saveTo(file);await id('check-save').click()
    await until(()=>statSync(file,{throwIfNoEntry:false})?.size,'Save JSON report')
    const report=JSON.parse(readFileSync(file,'utf8'))
    assert.equal(report.summary.media,1)
    assert.equal(report.summary.slides,7)
    assert.equal(report.summary.total,8)
    assert.equal(report.items.length,await rows.count())
    assert.ok(!/PRIVATE|NO_EXPORT_ME|example\.test|\/Users\/|АБВ|\.mp4/i.test(JSON.stringify(report)))
    const row=byType('link').filter({hasText:'NO_EXPORT_ME'}).first()
    await row.locator('[data-check-link]').click()
    await id('check-slide').selectOption({value:ids.wanted})
    await shot('check-links')
    await id('check-relink').click()
    await row.waitFor({state:'hidden'})
    await pause(220)
    for(const item of ['extend','bring','fit','skipThis'])await fix(item)
    const hidden=byType('skip').first()
    await hidden.locator('[data-check-fix="unskip"]').click()
    await pause(300)
    await close()
    const read=`
const s=figma.getSlideGrid().flat(),f=s[0],box=f.findOne(n=>n.name==='NO_EXPORT_ME'),text=f.findOne(n=>n.name==='Отрезан')
const result={delay:stage.getTransition(f).timing.delay,target:stage.getLink(box).value===s[1].id,x:text.x,resize:text.textAutoResize,skipped:s.map(x=>x.isSkippedSlide)}
console.log(JSON.stringify(result))`
    const state=JSON.parse(await execute(h,read))
    console.log('Repaired',state)
    assert.equal(state.delay,4)
    assert.equal(state.target,true)
    assert.ok(state.x>=0)
    assert.equal(state.resize,'HEIGHT')
    assert.equal(state.skipped.filter(Boolean).length,1)
    await saveTo(deck);await menu('Save as…')
    await until(()=>statSync(deck,{throwIfNoEntry:false})?.size,'Save .deck')
    await openFile(deck);await pause(840)
    const again=JSON.parse(await execute(h,read))
    assert.deepEqual(again,state)
    await execute(h,`stage.setPlayback(figma.getSlideGrid()[0][0],{autoplay:false,controls:false}); console.log('Off')`)
    await check()
    await fix('enable')
    assert.equal(await byType('unplayable').count(),0)
    await close()
    await menu('Undo');await pause(270);await check()
    assert.equal(await byType('unplayable').count(),1)
    await byType('unplayable').locator('[data-check-go]').click()
    await id('deck-check').waitFor({state:'hidden'})
    await menu('New slide deck');await pause(270)
    await id('deck-fill-blank').click()
    await win.locator('[data-layout="full-image"]').first().click()
    await pause(310)
    await check()
    await byType('placeholder').waitFor()
    await byType('placeholder').locator('[data-check-go]').click()
    await id('deck-check').waitFor({state:'hidden'})
    await id('media-slot').waitFor()
    const chooser=win.waitForEvent('filechooser')
    await id('media-slot').click()
    await (await chooser).setFiles(path.join(root,'engine/public/orbit-cover.jpg'))
    await id('media-slot').waitFor({state:'hidden'})
    await pause(270)
    await shot('check-picture')
    await check()
    assert.equal(await byType('placeholder').count(),0)
    await close()
    await menu('Undo');await pause(230)
    await check()
    const choose=win.waitForEvent('filechooser')
    await byType('placeholder').locator('[data-check-fix="replaceClip"]').click()
    await (await choose).setFiles(path.join(root,'sample/Orbit.mp4'))
    await byType('placeholder').waitFor({state:'hidden',timeout:8500})
    assert.equal(await win.locator('[data-check-stat="media"]').innerText(),'1')
    await shot('check-done')
    console.log('Report, relink, time, repairs, undo, .deck, template photo and MP4 verified')
    assert.deepEqual(network,[])
    assert.deepEqual(errors,[])
 }catch(e){console.log((await win.locator('body').innerText()).slice(-900));await shot('check-failed').catch(()=>{});throw e}
 finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

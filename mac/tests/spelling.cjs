'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const path=require('node:path')
const {statSync,mkdtempSync}=require('node:fs')
const {setTimeout:pause}=require('node:timers/promises')
const file=path.join(mkdtempSync(path.join(tmp,'spelling-')),'Доклад.deck')
const make=`const normal={family:'Inter',style:'Regular'}
const bold={family:'Inter',style:'Bold'}
for(const f of [normal,bold])await figma.loadFontAsync(f)
const first=stage.currentSlide
function add(slide,text,y){
 const n=figma.createText()
 slide.appendChild(n)
 n.fontName=normal;n.characters=text;n.fontSize=64;n.x=128;n.y=y
 return n
}
const a=add(first,'Первая призентация на английском',160)
a.setRangeFontName(7,18,bold);a.setRangeFills(7,18,[figma.util.solidPaint('#FC6600')])
add(first,'Короткая призентация',440).locked=true
add(first,'New presentatin',628)
const second=figma.createSlide()
add(second,'Другая призентация',150)
add(second,'Кодовое имя миспелинго',420)
stage.setCurrentSlide(first)
figma.currentPage.selection=[a]
console.log('Made')`
const check=`const rows=figma.getSlideGrid().flat().flatMap(s=>s.children.filter(n=>n.type==='TEXT'))
console.log(JSON.stringify(rows.map(n=>[n.characters,n.getRangeFontName(7,8).style,Math.fround(n.getRangeFills(7,8)[0].color.r),n.locked])))`
async function run(){
 const options={locale:process.argv.includes('--en')?'en-US':'ru',packaged:process.argv.includes('--release')}
 const h=await launch({name:'spelling',...options})
 const {app,win,menu,id,saveTo,openFile,errors,network,finish,shot,profile}=h
 const inspect=async()=>JSON.parse(await execute(h,check))
 const word=s=>win.locator('[data-spell-word="'+s+'"]')
 const scope=async s=>win.locator('[data-spell-scope="'+s+'"]').click()
 const wait=async()=>win.locator('[data-test-id="spell-check"][aria-busy=false]').waitFor()
 const open=async()=>{await menu('Check spelling…');await wait()}
 const close=async()=>{await id('spell-close').click();await pause(290)}
 try{
    win.setDefaultTimeout(6400)
    await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
    await id('deck-tools').waitFor({timeout:18000})
    await pause(225)
    await execute(h,make)
    const before=await inspect()
    await open()
    console.log('Issues',await win.locator('[data-spell-word]').allTextContents())
    assert.equal(await word('призентация').count(),2)
    assert.equal(await word('presentatin').count(),1)
    await scope('selection');await wait()
    assert.equal(await word('призентация').count(),1)
    assert.equal(await word('presentatin').count(),0)
    await scope('slide');await wait()
    assert.equal(await word('presentatin').count(),1)
    await id('spell-language').selectOption('ru');await wait()
    assert.equal(await word('presentatin').count(),0)
    await id('spell-language').selectOption('auto');await wait()
    await scope('every');await wait()
    await word('призентация').first().click()
    await win.locator('[data-suggestion="презентация"]').click()
    await shot('spelling')
    await id('spell-all').click();await wait()
    assert.equal(await word('призентация').count(),0)
    await close()
    const changed=await inspect()
    console.log('Corrected',changed)
    assert.equal(changed[0][0],'Первая презентация на английском')
    assert.match(changed[0][1],/Bold/)
    assert(changed[0][2]>.9)
    assert.deepEqual(changed[1],before[1])
    assert.equal(changed[3][0],'Другая презентация')
    await menu('Undo');await pause(200);assert.deepEqual(await inspect(),before)
    await menu('Redo');await pause(200);assert.deepEqual(await inspect(),changed)
    await open()
    await word('presentatin').click()
    await win.locator('[data-suggestion="presentation"]').click()
    await id('spell-one').click();await wait()
    await word('миспелинго').click()
    await id('spell-learn').click()
    await id('spell-dictionary').click()
    await win.locator('[data-spelling-word="миспелинго"]').waitFor()
    await close()
    const after=await inspect()
    assert.equal(after[2][0],'New presentation')
    await saveTo(file);await menu('Save')
    for(let i=0;i<80&&!statSync(file,{throwIfNoEntry:false})?.size;i++)await pause(50)
    await openFile(file);await pause(950)
    assert.deepEqual(await inspect(),after)
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 }catch(error){await shot('spelling-error');console.log((await win.locator('body').innerText()).slice(-540));throw error}
 finally{await finish()}
 const next=await launch({name:'spelling-restart',profile,...options})
 try{
    await next.id('deck-tools').waitFor({timeout:18000})
    await next.menu('Check spelling…')
    await next.id('spell-dictionary').click()
    const row=next.win.locator('[data-spelling-word="миспелинго"]')
    await row.locator('button').click({timeout:4200})
    assert.equal(await row.count(),0)
    assert.deepEqual(next.errors,[]);assert.deepEqual(next.network,[])
    console.log('PASS EN + RU suggestions, lock and font attributes preserved, undo, .deck, custom dictionary after restart')
 }finally{await next.finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

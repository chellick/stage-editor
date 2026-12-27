'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const path=require('node:path')
const {statSync,mkdtempSync}=require('node:fs')
const {setTimeout:pause}=require('node:timers/promises')
const file=path.join(mkdtempSync(path.join(tmp,'fonts-')),'Шрифты.deck')
const make=`const normal={family:'Inter',style:'Regular'}
const bold={family:'Inter',style:'Bold'}
const other={family:'Manrope',style:'Regular'}
for(const f of [normal,bold,other])await figma.loadFontAsync(f)
const first=stage.currentSlide
function add(slide,name,y,f){
 const n=figma.createText()
 slide.appendChild(n)
 n.fontName=f;n.characters='Шрифт и цвет';n.fontSize=72;n.x=100;n.y=y;n.name=name
 return n
}
const a=add(first,'Mixed',140,normal)
a.setRangeFontName(0,5,bold);a.setRangeFontName(8,12,other)
a.setRangeFills(0,5,[figma.util.solidPaint('#FF6100')])
const b=add(first,'Locked',400,bold);b.locked=true
add(figma.createSlide(),'Second',190,bold)
stage.setCurrentSlide(first)
figma.currentPage.selection=[a]
console.log('Made')`
const check=`const rows=figma.getSlideGrid().flat().flatMap(s=>s.children.filter(n=>n.type==='TEXT'))
console.log(JSON.stringify(rows.map(n=>[n.name,n.getRangeFontName(0,1).family,n.getRangeFontName(0,1).style,n.getRangeFontName(8,9).family,n.getRangeFills(0,1)[0].color.r,n.characters])))`
async function run(){
 const h=await launch({name:'font-swap',locale:'ru',packaged:process.argv.includes('--release')})
 const {app,win,menu,id,saveTo,openFile,errors,network,finish,shot}=h
 const inspect=async()=>JSON.parse(await execute(h,check))
 const load=async scope=>{
  await menu('Replace fonts…')
  await win.locator('[data-font-scope="'+scope+'"]').click()
  await win.locator('[data-font-source="Inter"]').click()
 }
 const select=async name=>{
   await id('font-target').locator('[data-test-id=font-picker-trigger]').click()
   await win.locator('input[role="combobox"]').last().fill(name)
   await win.locator('[data-test-id=font-picker-item][data-name="'+name+'"]').click()
   await id('font-mapping').waitFor()
   await pause(210)
 }
 try{
    win.setDefaultTimeout(5200)
    await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
    await id('deck-tools').waitFor({timeout:18000})
    await pause(320)
    await execute(h,make)
    const before=await inspect(); console.log(before)
    await load('selection')
    await select('Tinos')
    await id('font-replace').click()
    await pause(290)
    const one=await inspect();console.log(one)
    assert.equal(one[0][1],'Tinos');assert.equal(one[0][3],'Manrope');assert.equal(one[2][1],'Inter')
    await menu('Undo');await pause(170)
    assert.deepEqual(await inspect(),before)
    await load('every')
    await select('Tinos')
    await shot('font-swap')
    await id('font-replace').click()
    await pause(240)
    const both=await inspect();console.log(both)
    assert.equal(both[0][1],'Tinos');assert.equal(both[2][1],'Tinos')
    assert.match(both[0][2],/Bold/);assert.equal(both[0][3],'Manrope');assert.equal(both[0][4],1)
    assert.deepEqual(both[1],before[1])
    await menu('Undo');await pause(160)
    assert.deepEqual(await inspect(),before)
    await menu('Redo');await pause(210)
    await saveTo(file);await menu('Save')
    for(let i=0;i<80&&!statSync(file,{throwIfNoEntry:false})?.size;i++)await pause(50)
    await openFile(file);await pause(990)
    assert.deepEqual(await inspect(),both)
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 }catch(error){await shot('font-swap-error');console.log((await win.locator('body').innerText()).slice(-540));throw error}
 finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

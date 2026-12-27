'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {statSync,mkdtempSync}=require('node:fs')
const path=require('node:path')
const source=path.join(mkdtempSync(path.join(tmp,'selection-')),'Selections.deck')
const make=`for(let i=0;i<3;i++){
 const r=figma.createRectangle();r.name=i==2?'Protected':'Patch'
 r.resize(180,120);r.x=130+i*230;r.y=778
 r.fills=[figma.util.solidPaint('#000000')]
 r.strokes=[figma.util.solidPaint('#000000')]
 r.strokeWeight=12
 if(i===2)r.locked=true
}
figma.currentPage.selection=[]
console.log('Added')`
const read=`const rows=stage.currentSlide.children.filter(x=>['Protected','Patch'].includes(x.name))
console.log(JSON.stringify(rows.map(n=>[n.name, n.fills[0].color.b, n.strokes[0].color.b,n.strokeWeight,n.boundVariables.fills?.[0]?.id,n.boundVariables.strokes?.[0]?.id])))`
async function run(){
 const h=await launch({name:'selection',locale:'ru',packaged:process.argv.includes('--release')})
 const {win,app,shot,id,menu,errors,network,finish,saveTo,openFile}=h
 const inspect=async()=>JSON.parse(await execute(h,read))
 const row=(hex,bound)=>win.locator('[data-paint-row="#'+hex+'"][data-bound-color="'+bound+'"]').first()
 const expand=async()=>{
  const header=id('selection-toggle')
  if(await header.getAttribute('aria-expanded')==='false')await header.click()
 }
 try{
    win.setDefaultTimeout(4900)
    await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
    await id('deck-tools').waitFor({timeout:18000})
    await id('deck-fill-blank').click()
    await win.locator('[data-layout=cover]').first().click()
    await id('template-gallery').waitFor({state:'hidden'})
    await pause(250)
    await execute(h,make)
    await expand()
    console.log('Selection',await id('selection-colors').innerText())
    await row('000000',true).waitFor()
    await row('000000',false).waitFor()
    await shot('selection-colors')
    await row('000000',false).locator('[data-test-id=selection-swatch]').click()
    await win.locator('[data-swatch="blue"]').first().click()
    await pause(230)
    const result=await inspect()
    console.log(result)
    assert(result.slice(0,2).every(r=>r[1]>.8&&r[2]>.8&&r[3]===12&&r[4]&&r[4]===r[5]))
    assert.deepEqual(result[2],['Protected',0,0,12,null,null])
    await menu('Undo');await pause(170)
    assert((await inspect()).every(r=>r[1]===0&&r[2]===0&&!r[4]&&!r[5]))
    await menu('Redo');await pause(160)
    await expand()
    await row('0C8CE9',true).locator('[data-test-id=selection-detach]').click()
    const detached=await inspect()
    assert(detached.slice(0,2).every(r=>r[1]>.8&&r[2]>.8&&r[3]===12&&!r[4]&&!r[5]))
    await expand()
    await row('0C8CE9',false).locator('[data-test-id=selection-match]').click()
    await pause(190)
    assert.equal(await execute(h,"console.log(figma.currentPage.selection.map(n=>n.name).join(' '))"),"Patch Patch")
    await execute(h,'figma.currentPage.selection=[stage.currentSlide.children.find(n=>n.name==="Patch")];console.log("Selected")')
    await id('selection-similar').click()
    assert.equal(await execute(h,"console.log(figma.currentPage.selection.map(n=>n.name).join(' '))"),"Patch Patch")
    await saveTo(source);await menu('Save')
    for(let i=0;i<80&&!statSync(source,{throwIfNoEntry:false})?.size;i++)await pause(60)
    await openFile(source);await pause(950)
    const after=await inspect()
    assert(after.slice(0,2).every(r=>r[1]>.8&&r[2]>.8&&r[3]===12&&!r[4]&&!r[5]))
    await id('notes-draft').click()
    assert.match(await id('assistant-task').inputValue(),/цифр|числ|Write|лица|реч|доклад/i)
    assert((await id('assistant-source').inputValue()).length>4)
    await shot('selection-speaker')
    await win.keyboard.press('Escape')
    assert.deepEqual(errors,[])
    assert.deepEqual(network,[])
 }catch(e){await shot('selection-error');throw e}
 finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

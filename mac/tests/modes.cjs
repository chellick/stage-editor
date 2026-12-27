'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {statSync,mkdtempSync}=require('node:fs')
const path=require('node:path')
const folder=mkdtempSync(path.join(tmp,'mode-test-'))
const source=path.join(folder,'Museum.deck')
const deck=path.join(folder,'Exhibition.deck')
const create=`
const ink=figma.createPaintStyle()
ink.name='Pine'
ink.paints=[figma.util.solidPaint('#137873')]
const big=figma.createTextStyle()
await figma.loadFontAsync({family:'Inter',style:'Bold'})
big.name='Billboard'
big.fontName={family:'Inter',style:'Bold'}
big.fontSize=129
big.lineHeight={unit:'PERCENT',value:115}
const set=figma.variables.createVariableCollection('Paper')
const defaultID=set.defaultModeId
set.renameMode(defaultID,'Day')
const night=set.addMode('Night')
const sheet=figma.variables.createVariable('Surface',set,'COLOR')
sheet.setValueForMode(defaultID,{r:1,g:.925,b:.824,a:1})
sheet.setValueForMode(night,{r:.177,g:.218,b:.369,a:1})
console.log('Added',ink.name,big.fontSize,sheet.name,night)`
const make=`const text=figma.createText()
await figma.loadFontAsync({family:'Inter',style:'Regular'})
text.name='Title'
text.fontSize=64
text.characters='Галерея'
text.x=180;text.y=260
figma.currentPage.selection=[text]
console.log('Text')`
const read=`const slide=stage.currentSlide,t=slide.children[0]
console.log(JSON.stringify({size:t.fontSize,color:t.fills[0].color,weights:t.fontName.style,style:t.textStyleId,fill:t.fillStyleId,modes:slide.explicitVariableModes,vars:slide.boundVariables}))`
async function eventually(fn,label,timeout=5000){
 const end=Date.now()+timeout
 while(Date.now()<end){if(await fn())return;await pause(60)}
 throw Error(label)
}
async function phase(n,profile){
 const h=await launch({profile,name:'modes-'+n,packaged:process.argv.includes('--release'),locale:'ru'})
 const {app,win,id,saveTo,openFile,menu,errors,shot,network,finish}=h
 const selector=q=>win.locator('['+q+']').first()
 const key=async k=>{await win.keyboard.press(k);await pause(130)}
 const save=async dest=>{
   await saveTo(dest)
   await menu('Save as…')
   await eventually(()=>statSync(dest,{throwIfNoEntry:false})?.size>128,'Save failed')
   await pause(450)
 }
 const show=async()=>JSON.parse(await execute(h,read))
 const choose=async(kind,label)=>{
   await selector('data-slide-style-picker='+kind).click()
   const row=win.locator('[role="option"]').filter({hasText:label}).first()
   await row.waitFor()
   await pause(180)
   await shot('modes-'+label)
   await row.click()
   await pause(370)
 }
 const background=async()=>id('slide-background').inputValue()
 try{
   win.setDefaultTimeout(4800)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
   await id('deck-tools').waitFor({timeout:18000})
   if(n===1){
     console.log(await execute(h,create))
     await menu('Publish on this Mac…')
     await id('library-name').fill('Gallery')
     await pause(260)
     await shot('modes-publish')
     await id('library-confirm').click()
     await id('library-publish-dialog').waitFor({state:'hidden'})
     await save(source)
   }else if(n===2){
     await menu('Manage libraries…')
     const toggle=selector('data-enable-library')
     await toggle.click()
     await eventually(async()=>await toggle.getAttribute('aria-pressed')==='true','Enable')
     await key('Escape')
     await id('asset-libraries-dialog').waitFor({state:'hidden'})
     await pause(270)
     console.log(await execute(h,make))
     await choose('text','Billboard')
     await choose('fill','Pine')
     const styled=await show()
     console.log('After styles',styled)
     assert.equal(styled.size,129)
     assert.equal(styled.weights,'Bold')
     assert.ok(styled.style&&styled.fill)
     assert.ok(styled.color.g>.43)
     await key('Escape')
     await id('slide-background').waitFor()
     await choose('fill','Surface')
     await id('slide-modes').waitFor()
     const before=await background()
     console.log('Day',before)
     assert.ok(before.startsWith('FFEC'))
     await selector('data-variable-mode-menu').click()
     await win.getByRole('menuitem',{name:/Paper/}).first().hover()
     const night=win.getByRole('menuitemradio',{name:'Night'})
     await night.waitFor()
     await shot('modes-choose')
     const nightBox=await night.boundingBox()
     await win.mouse.move(nightBox.x+nightBox.width-20,nightBox.y+14,{steps:20})
     await night.click()
     await pause(320)
     await shot('modes-night')
     let after=await background()
     console.log('Night',after)
     assert.ok(after.startsWith('2D38'))
     const result=await show()
     assert.equal(Object.keys(result.modes).length,1)
     await menu('Undo');await pause(240)
     assert.equal(await background(),before)
     await menu('Redo');await pause(240)
     assert.equal(await background(),after)
     await save(deck)
   }else{
     await openFile(deck);await pause(780)
     const last=await show()
     console.log('After reopen',last,await background())
     assert.equal(last.size,129)
     assert.equal(last.weights,'Bold')
     assert.ok(last.style&&last.fill)
     assert.equal(Object.keys(last.modes).length,1)
     assert.ok((await background()).startsWith('2D38'))
   }
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
   return h.profile
 }catch(error){console.log((await win.locator('body').innerText()).slice(-800));await shot('modes-failed').catch(()=>{});throw error}
 finally{await finish()}
}
async function run(){
 const p=await phase(1)
 for(let i=2;i<=3;i++)await phase(i,p)
}
run().catch(error=>{console.error(error);process.exitCode=1})

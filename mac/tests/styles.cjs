'use strict'
const {launch,tmp}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {statSync,mkdtempSync,readFileSync}=require('node:fs')
const path=require('node:path')
const folder=mkdtempSync(path.join(tmp,'styles-'))
const source=path.join(folder,'Studio.deck')
const deck=path.join(folder,'Gallery.deck')
const style=path.join(folder,'Gallery.style.json')
const metrics=`const rows=figma.getSlideGrid().flat().map(slide=>{
 const t=stage.getTheme(slide),h=slide.findAll(n=>n.type==='TEXT')[0]
 return {name:t.name,lib:t.library,v:t.revision,size:h?.fontSize,ref:h?.textStyleId,color:t.paints.find(p=>p.id==='paper').hex}
})
console.log(JSON.stringify(rows))`
async function eventually(fn,label,timeout=5000){
 const end=Date.now()+timeout
 while(Date.now()<end){if(await fn())return;await pause(75)}
 throw Error(label)
}
async function phase(n,profile){
 const h=await launch({profile,name:'styles-'+n,packaged:process.argv.includes('--release'),locale:'ru'})
 const {app,win,id,saveTo,openFile,menu,errors,shot,network,finish}=h
 const selector=q=>win.locator('['+q+']').first()
 const key=async k=>{await win.keyboard.press(k);await pause(140)}
 const save=async dest=>{
   await saveTo(dest)
   await menu('Save as…')
   await eventually(()=>statSync(dest,{throwIfNoEntry:false})?.size>128,'Save failed')
   await pause(450)
 }
 const open=async dest=>{
   await openFile(dest);await pause(630)
 }
 const check=async(size,v,total)=>{
  let state=JSON.parse(await execute(h,metrics))
  console.log('Styles',state)
  assert.equal(state.length,total)
  for(const s of state){
    assert.equal(s.size,size)
    assert.equal(s.v,v)
    assert.equal(s.name,'Импульс')
    assert.ok(s.lib&&s.lib===state[0].lib)
    assert.ok(s.ref&&s.ref===state[0].ref)
  }
  return state
 }
 async function revise(){
   await id('theme-edit').click()
   await selector('data-text-preset=title').click()
   await id('preset-size').fill('124')
   await id('preset-size').blur()
   await pause(310)
   await key('Escape')
   await selector('data-preset-color=paper').click()
   await id('preset-hex').fill('FFF1BC')
   await id('preset-hex').blur()
   await pause(240)
   await key('Escape')
   await key('Escape')
   await id('theme-editor').waitFor({state:'hidden'})
 }
 async function create(n=1){
   await id('deck-fill-blank').click()
   await selector('data-layout=cover').click()
   await id('template-gallery').waitFor({state:'hidden'})
   if(n===2){
     await id('slides-templates').click()
     await selector('data-template-slide').click()
     await eventually(async()=>await win.locator('[data-slide-id]').count()===2,'second slide')
   }
   await pause(230)
 }
 const browse=async()=>{
   await menu('Template style library…')
   await id('style-library').waitFor()
   await pause(230)
 }
 const close=async()=>{
   await key('Escape')
   await id('style-library').waitFor({state:'hidden'})
   await pause(210)
 }
 try{
   win.setDefaultTimeout(4500)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
   await id('deck-tools').waitFor({timeout:18000})
   if(n===1){
     await create()
     await id('slide-style').click()
     await id('theme-library').click()
     await id('style-name').fill('Импульс')
     await id('style-save').click()
     await id('style-export').waitFor()
     await pause(220)
     await shot('styles-save')
     await close()
     await check(96,1,1)
     await save(source)
   }else if(n===2){
     await create(2)
     await browse()
     await selector('data-style-card').click()
     await id('style-all').click()
     await id('style-library').waitFor({state:'hidden'})
     await check(96,1,2)
     await save(deck)
   }else if(n===3){
     await open(source)
     await revise()
     await check(124,1,1)
     await browse()
     await id('style-current').click()
     await id('style-replace').click()
     await id('style-history').waitFor()
     await saveTo(style)
     await id('style-export').click()
     await eventually(()=>statSync(style,{throwIfNoEntry:false})?.size>128,'style export')
     const json=JSON.parse(readFileSync(style))
     assert.ok(!json.theme.collection&&!json.theme.library&&!json.theme.styles[0].ref)
     assert.equal(json.theme.styles[0].size,124)
     await close()
     await check(124,2,1)
   }else if(n===4){
     await open(deck)
     await id('theme-update-badge').waitFor()
     await check(96,1,2)
     await id('theme-updates').click()
     await id('style-diff').waitFor()
     await pause(210)
     await shot('styles-compare')
     await id('style-update').click()
     await id('style-library').waitFor({state:'hidden'})
     const fresh=await check(124,2,2)
     assert.equal(fresh[0].color,'#FFF1BC')
     await shot('styles-updated')
     await menu('Undo');await pause(220)
     const old=await check(96,1,2)
     assert.equal(old[0].color,'#FFFFFF')
     await menu('Redo');await pause(220)
     await check(124,2,2)
     await browse()
     await id('style-history').selectOption({value:'1'})
     await id('style-revert').click()
     await id('style-update').waitFor()
     await id('style-update').click()
     await id('style-library').waitFor({state:'hidden'})
     await check(96,3,2)
   }else{
     await create()
     await browse()
     await id('style-file').setInputFiles(style)
     await id('style-apply').click()
     await id('style-library').waitFor({state:'hidden'})
     await check(124,1,1)
     await browse()
     await id('style-delete').click()
     await id('style-delete-confirm').click()
     await id('style-name').waitFor()
     await close()
     await check(124,1,1)
   }
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
   return h.profile
 }catch(error){console.log((await win.locator('body').innerText()).slice(-800));await shot('styles-failed').catch(()=>{});throw error}
 finally{await finish()}
}
async function run(){
 const p=await phase(1)
 for(let i=2;i<=4;i++)await phase(i,p)
 await phase(5)
}
run().catch(error=>{console.error(error);process.exitCode=1})

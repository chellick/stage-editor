'use strict'
const {readFileSync}=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {launch,root}=require('./harness.cjs')
const sharp=require('../../engine/tools/generate/brand/node_modules/sharp')

const options={locale:'ru',packaged:process.argv.includes('--release'),name:'canvas-theme'}
const sample=path.join(root,'release/Orbit.deck')
const bytes=readFileSync(sample)
const waitForTheme=async(h,mode,effective=mode)=>{
 await h.win.waitForFunction(({mode,effective})=>document.documentElement.dataset.theme===effective&&
   document.documentElement.dataset.themeSetting===mode&&localStorage.getItem('open-pencil:theme')===mode,
   {mode,effective},{timeout:4200})
 await pause(230)
 const application=await h.app.evaluate(({Menu,nativeTheme})=>({
   source:nativeTheme.themeSource,
   checked:['dark','light','auto'].filter(m=>Menu.getApplicationMenu().getMenuItemById('theme-'+m)?.checked)
 }))
 assert.deepEqual(application,{source:mode==='auto'?'system':mode,checked:[mode]})
 const colors=await h.win.evaluate(()=>['stage-bar','deck-left','deck-tools'].map(key=>{
   const style=getComputedStyle(document.querySelector('[data-test-id="'+key+'"]'))
   return [style.backgroundColor,style.color].map(c=>Number(c.match(/[0-9]+/)[0]))
 }))
 for(const [bg,ink] of colors)assert(effective==='dark'?bg<60&&ink>185:bg>190&&ink<70,JSON.stringify(colors))
}
async function capture(h,label,shade,positions){
 const image=await h.shot(label)
 const {data,info}=await sharp(image).removeAlpha().raw().toBuffer({resolveWithObject:true})
 function pixel(x,y){
  const offset=(y*info.width+x)*3
  return [...data.subarray(offset,offset+3)]
 }
 for(const [x,y] of positions){
  const actual=pixel(x,y)
  assert(actual.every(n=>Math.abs(n-shade)<=1),label+' '+x+','+y+' '+actual)
 }
 console.log(label,info.width,info.height,'canvas samples',positions.length,'RGB',pixel(...positions[0]))
 return {data,width:info.width}
}
async function welcome(h){
 h.win.setDefaultTimeout(5800)
 await h.app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{}; BrowserWindow.getAllWindows()[0].setContentSize(1587,894)})
 await h.id('slide-notes-field').waitFor({timeout:20000})
 await h.openFile(sample)
 await h.win.locator('[data-slide-id]').nth(5).waitFor()
 await h.win.locator('[data-slide-id]').nth(1).click()
 await pause(330)
}
async function run(){
 const h=await launch(options)
 const {win,app,id,menu,profile}=h
 const native=async mode=>app.evaluate(({Menu,BrowserWindow},m)=>Menu.getApplicationMenu().getMenuItemById('theme-'+m).click({},BrowserWindow.getAllWindows()[0],{}),mode)
 const gap=[[10,165],[800,75],[540,350],[543,450],[923,451],[684,828],[358,420]]
 try{
  await welcome(h)
  // Force a light system with a dark app. No change to macOS preferences.
  await win.emulateMedia({colorScheme:'light'})
  await id('deck-profile').click()
  await id('theme-dark').click()
  await waitForTheme(h,'dark')
  await capture(h,'canvas-dark-single',30,[[790,61],[790,720]])
  await id('slides-toggle-view').click()
  await pause(380)
  await capture(h,'canvas-dark-grid',30,[[720,447],[850,59]])
  await menu('Hide UI')
  await menu('Zoom to fit')
  await pause(440)
  const dark=await capture(h,'canvas-dark-hidden',30,gap)
  await win.emulateMedia({colorScheme:'dark'})
  await native('light')
  await waitForTheme(h,'light')
  const light=await capture(h,'canvas-light-hidden',245,gap)
  // Compare the interiors of all six thumbnails. Leave out selection
  // borders and anti-aliased edges blending into the surrounding canvas.
  assert.equal(dark.width,light.width)
  for(const y of [146,554])for(const x of [55,580,1105]){
   for(let v=y;v<y+238;v++){
    const start=(v*dark.width+x)*3,end=start+440*3
    assert(dark.data.subarray(start,end).equals(light.data.subarray(start,end)),'Slide colour changed in row '+v+' at x='+x)
   }
  }
  console.log('PASS 628320 unchanged slide pixels')
  await native('auto')
  await waitForTheme(h,'auto','dark')
  await capture(h,'canvas-auto-dark',30,gap)
  await win.emulateMedia({colorScheme:'light'})
  await waitForTheme(h,'auto','light')
  await capture(h,'canvas-auto-light',245,gap)
  await menu('Hide UI')
  await pause(230)
  await win.keyboard.press('Meta+KeyK')
  await id('deck-action-search').fill('темная тема')
  await win.locator('[data-action=theme-dark]').click()
  await waitForTheme(h,'dark')
  await id('deck-profile').click()
  await h.shot('canvas-theme-menu')
  await win.keyboard.press('Escape')
  assert.deepEqual(bytes,readFileSync(sample))
  assert.deepEqual(h.errors,[])
  assert.deepEqual(h.network,[])
 }catch(e){await h.shot('canvas-theme-failed');throw e}
 finally{await h.finish()}
 const reopened=await launch({...options,profile,name:'canvas-theme-reopened'})
 try{
  await welcome(reopened)
  await waitForTheme(reopened,'dark')
  await capture(reopened,'canvas-dark-restored',30,[[780,65],[768,721]])
  assert.deepEqual(reopened.errors,[])
  assert.deepEqual(reopened.network,[])
  console.log('PASS relaunch, system changes, native menu, quick actions, manual overrides, unchanged slide colours and file')
 }finally{await reopened.finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

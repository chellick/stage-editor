'use strict'
const {launch}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const populate=`
const f={family:'Inter',style:'Regular'}
await figma.loadFontAsync(f)
const marker=figma.createComponent()
marker.name='Marker'
marker.resize(285,172)
marker.x=590
marker.y=405
marker.fills=[figma.util.solidPaint('#0071DE')]
const type=figma.createText()
type.fontName=f
type.fontSize=75
type.characters='Focus'
type.name='Focus'
type.x=1040
type.y=442
figma.currentPage.selection=[marker]
console.log('done')`
const inspect=`
const nodes=figma.currentPage.findAll(n=>n.name==='Marker'||n.name==='Focus')
console.log(JSON.stringify({nodes:nodes.map(n=>({name:n.name,id:n.id,t:n.absoluteTransform,w:n.width,h:n.height})),v:{zoom:figma.viewport.zoom,bounds:figma.viewport.bounds,center:figma.viewport.center},selection:figma.currentPage.selection.map(n=>n.name)}))`
async function run(){
 const h=await launch({packaged:process.argv.includes('--release'),name:'grid-camera',locale:'en-US'})
 const {app,win,id,menu,shot}=h
 const read=async()=>JSON.parse(await execute(h,inspect))
 const press=async k=>{await win.keyboard.press(k);await pause(170)}
 const selectMode=async mode=>{await menu(mode);await pause(330)}
 const zoom=async n=>{
   await id('zoom-dropdown-trigger').click()
   await id('zoom-input').fill(String(n))
   await press('Enter')
   await pause(120)
 }
 const position=async(node,camera)=>{
   const area=await id('canvas-element').boundingBox()
   const r=camera.v.bounds
   return [area.x+(node.t[0][2]+node.w*.48-r.x)*camera.v.zoom,area.y+(node.t[1][2]+node.h*.48-r.y)*camera.v.zoom]
 }
 try{
  win.setDefaultTimeout(9000)
  await id('slide-notes-field').waitFor({timeout:17000})
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1480,905))
  await pause(290)
  await menu('New blank slide')
  await win.locator('[data-slide-id]').nth(1).waitFor()
  await menu('New blank slide')
  const rows=win.locator('[data-slide-id]')
  await rows.nth(2).waitFor()
  await rows.nth(1).click()
  await pause(320)
  await execute(h,populate)
  await selectMode('Grid view')
  const fit=await read()
  console.log('Initial grid',JSON.stringify(fit))
  await zoom(72)
  const v=await read()
  const marker=v.nodes.find(n=>n.name==='Marker'),title=v.nodes.find(n=>n.name==='Focus')
  assert(marker&&title)
  const pos=await position(marker,v)
  console.log('Zoomed grid',JSON.stringify(v),'marker',pos)
  await shot('grid-camera-zoom')
  await win.mouse.move(790,463)
  await win.keyboard.down('Space')
  await win.mouse.down()
  await win.mouse.move(1065,530,{steps:10})
  await win.mouse.up()
  await win.keyboard.up('Space')
  await pause(325)
  const moved=await read()
  console.log('Panned',moved.v)
  assert.notDeepEqual(v.v.center,moved.v.center)
  const markXY=await position(marker,moved)
  const textXY=await position(title,moved)
  console.log('Targets',markXY,textXY)
  const stable=async(label,selection)=>{
   await pause(210)
   assert.equal(await win.locator('[data-deck-view]').first().getAttribute('data-deck-view'),'grid',label)
   const result=await read()
   assert.deepEqual(result.v,moved.v,label)
   if(selection)assert.deepEqual(result.selection,selection,label)
   console.log('PASS',label,result.v.zoom,result.v.center,result.selection)
   return result
  }
  await win.mouse.click(...textXY)
  await stable('text selection',['Focus'])
  await win.mouse.click(...markXY)
  await stable('component selection',['Marker'])
  await shot('grid-camera-component')
  await win.mouse.click(730,711)
  await stable('clear selection',[])
  await win.mouse.dblclick(...textXY)
  await win.locator('textarea[data-canvas-text-input]').waitFor({state:'attached'})
  await pause(220)
  assert.equal(await id('zoom-dropdown-trigger').innerText(),'72%')
  await shot('grid-camera-edit')
  await press('Escape')
  await win.locator('textarea[data-canvas-text-input]').waitFor({state:'detached'})
  await stable('edit text in place')
  await selectMode('Design mode')
  await stable('switch to design')
  await id('layers-tree').waitFor()
  const layer=win.locator('[data-test-id="layers-item"]').filter({hasText:'Marker'}).first()
  const disclosure=id('layers-tree').locator('[data-slot=disclosure][aria-expanded=false]')
  for(let i=0;i<8&&!await layer.isVisible()&&await disclosure.count();i++){
   await disclosure.first().click()
   await pause(120)
  }
  await layer.click()
  await stable('layer tree selection',['Marker'])
  await press('ArrowRight')
  const edited=await stable('edit selected component',['Marker'])
  assert.notDeepEqual(edited.nodes.find(n=>n.name==='Marker').t,marker.t)
  await menu('Undo')
  const undone=await stable('undo component edit')
  assert.deepEqual(undone.nodes, moved.nodes,'undo restores both test objects')
  await selectMode('Design mode')
  await stable('close inspector')
  await selectMode('Hide UI')
  await id('zoom-dropdown-trigger').waitFor({state:'hidden'})
  await win.mouse.click(...textXY)
  await pause(170)
  await selectMode('Hide UI')
  await id('zoom-dropdown-trigger').waitFor()
  await stable('hidden UI selection',['Focus'])
  const toggle=async()=>{
   await id('slides-toggle-view').click()
   await pause(350)
  }
  await shot('grid-before-single')
  await toggle()
  await id('slide-notes-field').waitFor()
  await rows.nth(2).click()
  await pause(250)
  await zoom(115)
  assert.equal(await id('zoom-dropdown-trigger').innerText(),'115%')
  await toggle()
  await stable('return via toolbar after changing slide and slide zoom')
  await shot('grid-after-single')
  await win.mouse.dblclick(730,711)
  await id('slide-notes-field').waitFor()
  await selectMode('Grid view')
  await stable('double click into slide and return via menu')
  await zoom(92)
  const latest=await read()
  assert.equal(latest.v.zoom,.92)
  await selectMode('Slide view')
  await selectMode('New slide deck')
  await id('slide-notes-field').waitFor()
  await selectMode('Grid view')
  await zoom(44)
  assert.equal(await id('zoom-dropdown-trigger').innerText(),'44%')
  await selectMode('Slide view')
  await selectMode('Close tab')
  await rows.nth(2).waitFor()
  await selectMode('Grid view')
  assert.deepEqual((await read()).v,latest.v,'use the latest grid position')
  console.log('PASS repeated round trip at 92% with a second deck at 44%')
  await selectMode('Zoom to fit')
  assert.equal((await read()).v.zoom,fit.v.zoom)
  await selectMode('Slide view')
  await id('slide-notes-field').waitFor()
  assert.deepEqual(h.errors,[])
  assert.deepEqual(h.network,[])
  console.log('PASS explicit zoom to fit and single slide view')
 }catch(e){await shot('grid-camera-failed');console.error((await win.locator('body').innerText()).slice(0,480));throw e}
 finally{await h.finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

'use strict'
const assert=require('node:assert/strict')
const {launch}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const {setTimeout:pause}=require('node:timers/promises')
async function run(){
 const h=await launch({name:'vector',packaged:process.argv.includes('--release')})
 const {win,app,id,menu,errors,shot,network,finish}=h
 const key=async k=>{await win.keyboard.press(k);await pause(170)}
 const selectAction=async name=>{
   await key('Meta+KeyK')
   const item=win.locator('[data-action="slides-'+name+'"]')
   await item.waitFor({state:'attached'})
   await item.click()
   await pause(135)
 }
 const read=async()=>JSON.parse(await execute(h,`const n=stage.currentSlide.children[0]
 console.log(JSON.stringify({path:n.vectorNetwork,abs:n.absoluteTransform,zoom:figma.viewport.zoom,bounds:figma.viewport.bounds,nodes:figma.currentPage.selection.length}))`))
 try{
   win.setDefaultTimeout(3500)
   await id('deck-tools').waitFor({timeout:15000})
   await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1320,900))
   await pause(420)
   await key('Shift+KeyD')
   await execute(h,`
     const n=figma.createVector()
     await n.setVectorNetworkAsync({
       vertices:[{x:0,y:0},{x:500,y:0},{x:1100,y:0},{x:1100,y:450},{x:0,y:450}],
       segments:[{start:0,end:1},{start:1,end:2},{start:2,end:3},{start:3,end:4}],regions:[]
     })
     n.x=380;n.y=260;n.strokes=[figma.util.solidPaint('#3561df')];n.strokeWeight=12
     n.fills=[]
     figma.currentPage.selection=[n]
     console.log('ready')
   `)
   await key('Shift+Digit1')
   const before=await read()
   assert.equal(before.path.segments.length,4)
   const area=await id('canvas-element').boundingBox()
   const x=area.x+(before.abs[0][2]-before.bounds.x)*before.zoom
   const y=area.y+(before.abs[1][2]-before.bounds.y)*before.zoom
   console.log('first vertex',x,y,'scale',before.zoom)
   await selectAction('editPath')
   await win.mouse.click(x,y)
   await win.keyboard.down('Shift')
   await win.mouse.click(x,y+450*before.zoom)
   await win.keyboard.up('Shift')
   await pause(130)
   await shot('vector-points')
   await key('Meta+Shift+KeyJ')
   await shot('vector-join')
   await key('Escape')
   const after=await read()
   console.log('join',after.path.segments.at(-1),after.path.regions)
   assert.equal(after.path.segments.length,5)
   assert.equal(after.path.regions.length,1)
   assert(Math.abs(after.path.segments.at(-1).tangentStart.x)>100)
   await menu('Undo')
   await pause(170)
   let undone=await read()
   if(undone.path.segments.length===5){
     await menu('Undo');await pause(170);undone=await read()
   }
   assert.equal(undone.path.segments.length,4)
   console.log('PASS QuickJS vector import, coordinate selection, native smooth join, undo.')
   assert.deepEqual(errors,[])
   assert.deepEqual(network,[])
 }catch(e){await shot('vector-failure');throw e}finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

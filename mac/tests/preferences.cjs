'use strict'
const {launch}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const populate=`
await figma.loadFontAsync({family:'Inter',style:'Regular'})
for(let i=0;i<4;i++){
 const n=figma.createText()
 n.name="Text "+i
 n.characters=i===0?'Пример':'Строка '+i
 n.x=154;n.y=135+135*i;n.fontSize=i===1?52:78
 n.locked=i===3
}
figma.currentPage.selection=[stage.currentSlide.children[0]]
console.log('Added')`
const read=`const n=stage.currentSlide.children[0]
console.log(JSON.stringify({selection:figma.currentPage.selection.map(t=>t.name),opacity:n.opacity,angle:n.rotation,zoom:figma.viewport.zoom,center:figma.viewport.center}))`
const instances=`
const first=figma.createComponent();first.name='State=On';first.resize(90,90)
const second=figma.createComponent();second.name='State=Off';second.resize(90,90)
second.x=115
const set=figma.combineAsVariants([first,second],stage.currentSlide)
set.name='Control';set.x=540;set.y=480
for(let i=0;i<3;i++){
 const instance=(i===1?second:first).createInstance()
 stage.currentSlide.appendChild(instance);instance.x=840+i*165;instance.y=450;instance.name='Control '+i
}
figma.currentPage.selection=[stage.currentSlide.children.find(n=>n.name==='Control 0')]
console.log('Components')`
const ru=process.argv.includes('--ru')
const options={locale:ru?'ru':'en-US',packaged:process.argv.includes('--release')}
async function run(){
 const h=await launch({name:'preferences',...options})
 const {win,app,id,shot,errors,network,finish,profile}=h
 const inspect=async()=>JSON.parse(await execute(h,read))
 const k=async key=>{await win.keyboard.press(key);await pause(110)}
 const entry=name=>win.locator('[data-menu-command="slides-'+name+'"]')
 const prefs=async(key,checked)=>{
    await id('deck-file').click()
    await entry('preferences').hover()
    await entry(key).waitFor()
    if(checked===undefined){await pause(160);await shot('preferences');await k('Escape');await k('Escape');return}
    assert.equal(await entry(key).getAttribute('aria-checked'),String(checked))
    await entry(key).click()
    await pause(125)
    if(await entry('preferences').isVisible()){await k('Escape');await k('Escape')}
 }
 const match=async(name,screenshot=false)=>{
   await id('deck-file').click()
   await win.getByRole('menuitem',{name:ru?'Правка':'Edit',exact:true}).first().hover()
   await entry('selectSame').hover()
   await entry(name).waitFor()
   if(screenshot){await pause(200);await shot('preferences-match')}
   await entry(name).click()
   await pause(220)
   return (await inspect()).selection
 }
 try{
    win.setDefaultTimeout(5400)
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1320,900))
    await id('deck-tools').waitFor({timeout:18000})
    await pause(225)
    await execute(h,populate)
    await k('Digit5')
    assert.equal((await inspect()).opacity,0.5)
    await prefs('numbers',true)
    await k('Digit8')
    assert.equal((await inspect()).opacity,0.5)
    await prefs('rotation',false)
    await k('Meta+Alt+ArrowUp')
    const rotated=await inspect()
    console.log('Rotated',rotated)
    assert.equal(Math.round(Math.abs(rotated.angle)),1)
    await k('Meta+Alt+ArrowDown')
    assert.equal(Math.round(Math.abs((await inspect()).angle)),0)
    assert.deepEqual(await match('matchText',true),['Text 0','Text 2'])
    assert.deepEqual(await match('matchFont'),['Text 0','Text 1','Text 2'])
    await execute(h,instances)
    assert.deepEqual(await match('matchVariant'),['Control 0','Control 2'])
    assert.deepEqual(await match('matchInstance'),['Control 0','Control 1','Control 2'])
    await prefs('keyZoom',false)
    const start=await inspect()
    await k('Meta+Equal')
    const zoomed=await inspect()
    console.log('Key zoom',start,zoomed)
    assert(zoomed.zoom>start.zoom&&zoomed.center.x>start.center.x)
    await k('Shift+Digit1')
    const canvas=await id('canvas-element').boundingBox()
    const pos={x:canvas.x+canvas.width*.46,y:canvas.y+canvas.height*.36}
    const wheel=async dy=>{
       await win.mouse.move(pos.x,pos.y)
       await win.mouse.wheel(0,dy)
       await pause(145)
       return inspect()
    }
    await prefs('wheelZoom',false)
    const before=await inspect(),after=await wheel(-90)
    await prefs('invertZoom',false)
    const inverted=await wheel(-90)
    console.log('Wheel',before.zoom,after.zoom,inverted.zoom)
    assert(after.zoom>before.zoom&&inverted.zoom<after.zoom)
    await prefs('rightPan',false)
    await prefs('ctrlMenu',false)
    await prefs('keyZoom')
    const prePan=await inspect()
    await win.mouse.move(pos.x,pos.y)
    await win.mouse.down({button:'right'})
    await win.mouse.move(pos.x+104,pos.y+20,{steps:10})
    await win.mouse.up({button:'right'})
    await pause(250)
    const panned=await inspect()
    console.log('Pan',panned)
    assert(panned.center.x<prePan.center.x-10)
    assert.equal(panned.zoom,prePan.zoom)
    assert(Math.abs((panned.center.x-prePan.center.x)*prePan.zoom+104)<1)
    await win.mouse.click(pos.x,pos.y,{button:'right'})
    await win.locator('[role="menu"]').first().waitFor()
    await k('Escape')
    await pause(220)
    await win.keyboard.down('Control')
    await win.mouse.click(pos.x,pos.y)
    await win.keyboard.up('Control')
    await win.locator('[role="menu"]').first().waitFor()
    await k('Escape')
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 }catch(error){await shot('preferences-error');throw error}finally{await finish()}
 const second=await launch({profile,...options,name:'preferences-restart'})
 try{
   await second.id('deck-tools').waitFor({timeout:15000})
   await second.id('deck-file').click()
   await second.win.locator('[data-menu-command="slides-preferences"]').hover()
   for(const name of ['rotation','keyZoom','numbers','ctrlMenu','rightPan','wheelZoom','invertZoom']){
      const pref=second.win.locator('[data-menu-command="slides-'+name+'"]')
      assert.equal(await pref.getAttribute('aria-checked'),String(name!=='numbers'))
   }
   assert.deepEqual(second.errors,[]);assert.deepEqual(second.network,[])
   console.log('PASS matching properties, variants and instance families, seven input settings, pan vs context menu and persistence')
 }finally{await second.finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

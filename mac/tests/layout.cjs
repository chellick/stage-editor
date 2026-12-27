'use strict'
const {launch}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const populate=`
const frame=figma.createFrame();frame.name="Photo";frame.x=120;frame.y=80;frame.resize(810,650)
const rect=figma.createRectangle();frame.appendChild(rect);rect.resize(311,121);rect.x=130;rect.y=90
rect.fills=[figma.util.solidPaint('#FF6800')]
const comp=figma.createComponent();comp.name='Mark';comp.resize(480,380);comp.x=940;comp.y=250
comp.fills=[figma.util.solidPaint('#127AE7')]
const slot=figma.createFrame();slot.name="Brand";comp.appendChild(slot);slot.x=40;slot.y=40;slot.resize(200,120)
const inner=figma.createEllipse();slot.appendChild(inner);inner.x=20;inner.y=10
const ins=comp.createInstance();stage.currentSlide.appendChild(ins);ins.x=1300;ins.y=440;ins.name="Code"
ins.fills=[figma.util.solidPaint('#148834')]
const title=figma.createText();await figma.loadFontAsync({family:"Inter",style:"Regular"})
title.name='T';title.characters="Вступление";title.fontSize=67;title.x=150;title.y=805
figma.currentPage.selection=[frame]
console.log('Added')`
const read=`const [frame,comp,ins,title]=stage.currentSlide.children
const box=frame.children[0]
console.log(JSON.stringify({selection:figma.currentPage.selection.map(t=>t.name),box:[frame.x,frame.y,frame.width,frame.height,box.x,box.y],auto:frame.layoutMode,sw:frame.layoutSizingHorizontal,inside:box.layoutSizingHorizontal,slots:Object.values(comp.componentPropertyDefinitions).map(v=>v.type),fill:ins.fills[0]?.color,weight:title.fontWeight,indent:title.paragraphIndent,list:title.getRangeIndentation(0,1)}))`
async function run(){
 const h=await launch({name:'layout',packaged:process.argv.includes('--release'),locale:process.argv.includes('--ru')?'ru':'en-US'})
 const {win,app,id,shot,errors,network,finish,menu}=h
 const inspect=async()=>JSON.parse(await execute(h,read))
 const k=async key=>{await win.keyboard.press(key);await pause(140)}
 const command=async(key)=>{
   await pause(225)
   assert(await app.evaluate(({Menu,BrowserWindow},key)=>{
     const entry=Menu.getApplicationMenu().getMenuItemById('canvas:slides-'+key)
     if(!entry||!entry.enabled)return false
     entry.click({},BrowserWindow.getAllWindows()[0],{})
     return true
   },key),'Missing or disabled '+key)
   await pause(200)
 }
 const select=async(path)=>execute(h,'figma.currentPage.selection=[stage.currentSlide.children'+path+'];console.log("set")')
 const undo=async()=>{await menu('Undo');await pause(170)}
 try{
    win.setDefaultTimeout(4500)
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1320,900))
    await id('deck-tools').waitFor({timeout:18000})
    await pause(310)
    await execute(h,populate)
    await k('Meta+Alt+Shift+KeyR')
    const after=await inspect()
    console.log('Resized',after)
    assert.deepEqual(after.box,[250,170,311,121,0,0])
    await undo()
    assert.deepEqual((await inspect()).box,[120,80,810,650,130,90])
    await command('aspect')
    await undo()
    await command('addLayout')
    await execute(h,"const n=stage.currentSlide.children[0];n.layoutSizingHorizontal='FIXED';n.resize(440,n.height);console.log(n.layoutMode)")
    await command('hugWidth')
    assert.equal((await inspect()).sw,'HUG')
    await undo()
    await select('[0].children[0]')
    await command('fillWidth')
    const filled=await inspect();console.log('Filled',filled.box)
    assert.equal(filled.inside,'FILL')
    await select('[0]')
    await command('removeLayout')
    assert.equal((await inspect()).auto,'NONE')
    await select('[1].children[0]')
    await command('toSlot')
    const slotted=await inspect()
    console.log('Slot',slotted.slots)
    assert.deepEqual(slotted.slots,['SLOT'])
    await command('toFrame')
    assert.deepEqual((await inspect()).slots,[])
    await select('[1].children[0].children[0]')
    await command('slotWrap')
    assert.deepEqual((await inspect()).slots,['SLOT'])
    await undo()
    assert.deepEqual((await inspect()).slots,[])
    await select('[2]')
    await command('resetInstance')
    const reset=await inspect()
    assert(reset.fill.b>.85&&reset.fill.g<.5)
    await undo()
    assert((await inspect()).fill.g>.5)
    await command('goMain')
    assert.deepEqual((await inspect()).selection,['Mark'])
    await select('[3]')
    await k('Meta+Alt+Period')
    await k('Meta+BracketRight')
    const styled=await inspect()
    console.log('Text',styled.weight,styled.indent)
    assert.equal(styled.weight,500)
    assert.equal(styled.indent,16)
    await k('Meta+BracketLeft')
    await k('Meta+Alt+Comma')
    await k('Meta+Shift+Digit8')
    await k('Meta+BracketRight')
    const list=await inspect()
    assert.equal(list.weight,400)
    assert.equal(list.indent,0)
    assert.equal(list.list,2)
    await k('Shift+Digit1')
    await shot('menu-layout')
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    console.log('PASS Fit, original canvas position, undo, layout, slots, reset and jump to master, weight & list indentation')
 }catch(error){await shot('layout-error');throw error}finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

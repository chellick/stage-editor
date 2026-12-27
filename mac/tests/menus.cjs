'use strict'
const assert=require('node:assert/strict')
const {launch}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const {setTimeout:pause}=require('node:timers/promises')
const populate=`
const f={family:'Inter',style:'Regular'}
await figma.loadFontAsync(f)
const title=figma.createText()
title.fontName=f
title.characters='Весна в горах'
title.name='Сезон'
title.fontSize=92
title.x=150;title.y=130
for(let i=0;i<3;i++){
 const r=figma.createRectangle()
 r.name=i===2?'Lake':'Hill'
 r.fills=[figma.util.solidPaint(i===2?'#4CA0EC':'#14927A')]
 r.resize(390,310)
 r.x=150+i*488;r.y=419
 r.cornerRadius=32
}
figma.currentPage.selection=[title]
console.log('made')
`
const model=`
const slide=stage.currentSlide,t=slide.children[0],n=slide.children[1]
console.log(JSON.stringify({size:t.fontSize,align:t.textAlignHorizontal,case:t.textCase,decoration:t.textDecoration,selection:figma.currentPage.selection.map(n=>n.name),fills:n.fills.length,strokes:n.strokes.length,rotation:n.rotation,total:slide.children.length}))
`
async function run(){
 const ru=process.argv.includes('--ru')
 const h=await launch({name:'menus',packaged:process.argv.includes('--release'),locale:ru?'ru':'en-US'})
 const {win,app,id,menu,errors,shot,network,finish}=h
 const key=async k=>{await win.keyboard.press(k);await pause(95)}
 const group=async (name,cmd,shotName)=>{
   await id('deck-file').click()
   await win.getByRole('menuitem',{name,exact:true}).first().hover()
   const item=win.locator('[data-menu-command="slides-'+cmd+'"]')
   await item.waitFor()
   await pause(150)
   if(shotName)await shot(shotName)
   await item.click()
   await pause(125)
 }
 const action=async id=>{
   await key('Meta+KeyK')
   const el=win.locator('[data-action="slides-'+id+'"]')
   await el.waitFor({state:'attached'})
   await el.click()
   await pause(150)
 }
 const mode=async value=>win.locator('[data-deck-ui="'+value+'"]').first().waitFor()
 const read=async()=>JSON.parse(await execute(h,model))
 const select=async index=>execute(h,'figma.currentPage.selection=[stage.currentSlide.children['+index+']];console.log("ok")')
 try{
   win.setDefaultTimeout(3800)
   await id('deck-tools').waitFor({timeout:15000})
   await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1320,900))
   await pause(500)
   const native=async(id,click=false)=>app.evaluate(({Menu,BrowserWindow},args)=>{
     const entry=Menu.getApplicationMenu().getMenuItemById(args.id)
     if(!entry)return null
     if(args.click&&entry.enabled)entry.click({},BrowserWindow.getAllWindows()[0],{})
     return {label:entry.label,enabled:entry.enabled}
   },{id,click})
   const language=await native('action:New slide deck')
   assert.equal(language?.label,ru?'Новая презентация':'New slide deck')
   assert.equal((await native('canvas:slides-size-up'))?.enabled,false)
   console.log('Native first language',language)
   const canvas=await win.locator('canvas').first().elementHandle()
   await mode('full')
   await key('Meta+Shift+Backslash')
   await mode('minimal')
   await id('deck-restore').waitFor()
   await shot('menu-minimal')
   await key('Meta+Backslash')
   await mode('hidden')
   assert(!await id('deck-tools').isVisible())
   assert(await canvas.evaluate(c=>c.isConnected),'Canvas changed while hiding the UI')
   await key('Meta+Backslash')
   await mode('minimal')
   await id('deck-restore').click()
   await mode('full')
   await id('slide-notes-field').fill('Рабочее поле')
   await key('Shift+KeyX')
   await key('Meta+Shift+Backslash')
   await mode('full')
   assert((await id('slide-notes-field').inputValue()).includes('Рабочее поле'))
   await id('slide-notes-field').blur()
   console.log('Same canvas on hide/restore. Notes preserve focus.')
   const field=id('zoom-input')
   await id('zoom-dropdown-trigger').click()
   await field.waitFor()
   await pause(135)
   await shot('menu-zoom')
   await field.fill('49.5%')
   await key('Enter')
   assert.match(await id('zoom-dropdown-trigger').innerText(),/50%/)
   await id('zoom-dropdown-trigger').click()
   await id('zoom-labels').click()
   await key('Escape')
   await id('deck-outlines').waitFor({state:'attached'})
   await key('Shift+Digit1')
   await id('deck-help').click()
   await id('shortcuts-search').fill('Mod+Shift+J')
   assert.equal(await id('shortcuts-results').locator('kbd').count(),1)
   await shot('menu-keys')
   await key('Escape')
   await pause(180)
   assert.match(await execute(h,populate),/made/)
   await key('Meta+Shift+KeyX')
   await key('Meta+Shift+Period')
   await group(ru?'Текст':'Text','number','menu-text')
   await action('uppercase')
   await pause(125)
   assert.equal((await native('canvas:slides-center',true))?.enabled,true)
   await pause(125)
   await shot('menu-type')
   const text=await read()
   console.log('Text',text)
   assert.equal(text.decoration,'STRIKETHROUGH')
   assert.equal(text.size,93)
   assert.equal(text.case,'UPPER')
   assert.equal(text.align,'CENTER')
   await select(1)
   await key('Meta+Alt+KeyA')
   const matched=await read()
   console.log('Select matching',matched.selection)
   assert.deepEqual(matched.selection,['Hill','Hill'])
   await key('Shift+KeyX')
   const swapped=await read()
   console.log('Swap',swapped.fills,swapped.strokes)
   assert.equal(swapped.fills,0)
   assert.equal(swapped.strokes,1)
   await menu('Undo')
   await pause(165)
   assert.equal((await read()).fills,1)
   await group(ru?'Объект':'Object','rotateRight','menu-object')
   const rotated=await read()
   assert.equal(Math.abs(rotated.rotation),90)
   await key('Meta+KeyY')
   await shot('menu-outlines')
   await key('Meta+KeyY')
   await action('cover')
   await action('clearSlide')
   await pause(150)
   await menu('Undo')
   await pause(150)
   assert.equal((await read()).total,4)
   await id('deck-profile').click()
   await win.getByRole('menuitem',{name:ru?'English':'Русский',exact:true}).click()
   await pause(600)
   const switched=await native('action:New slide deck')
   assert.equal(switched?.label,ru?'New slide deck':'Новая презентация')
   console.log('Language switched live',switched.label)
   assert.deepEqual(errors,[])
   assert.deepEqual(network,[])
   console.log('PASS menu commands, shortcuts, zoom, typography, outline, selection, paint swap and undo')
 }catch(error){
   console.log('Focused:',await win.evaluate(()=>[document.activeElement?.outerHTML?.slice(0,250),document.querySelector('[data-deck-ui]')?.getAttribute('data-deck-ui')]))
   await shot('menus-failure')
   throw error
 }finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

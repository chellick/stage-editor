'use strict'
// Opt-in end-to-end check. Only the two synthetic text fields and prompts below
// are sent to ChatGPT. Never load a file or use the person's profile here.
const assert=require('node:assert/strict')
const {setTimeout:pause}=require('node:timers/promises')
const {launch}=require('./harness.cjs')
const {execute}=require('./execute.cjs')
const sample=`
const f={family:'Inter',style:'Regular'}
await figma.loadFontAsync(f)
const nodes=[]
for(const [characters,y,fontSize] of [['Планета с кольцами',376,116],['Наблюдения за ночным небом',550,52]]){
 const layer=figma.createText()
 layer.fontName=f
 layer.fontSize=fontSize
 layer.characters=characters
 layer.name='Synthetic'
 layer.x=180
 layer.y=y
 nodes.push(layer)
}
figma.currentPage.selection=nodes
console.log('done')`
const read=`console.log(JSON.stringify(stage.currentSlide.findAll(n=>n.type==='TEXT').map(n=>n.characters)))`
async function run(){
 const online=process.argv.includes('--online')
 const h=await launch({packaged:process.argv.includes('--release'),name:'gpt',locale:'ru'})
 const {win,app,id,menu,shot}=h
 const close=async()=>{await id('gpt-close').click();await pause(320)}
 const open=async()=>{await id('deck-gpt').click();await id('gpt-ready').waitFor({timeout:11000})}
 const request=async text=>{
  await id('gpt-prompt').fill(text)
  await id('gpt-send').click()
  await id('gpt-stop').waitFor()
  await id('gpt-stop').waitFor({state:'hidden',timeout:165000})
  const warning=win.locator('[data-test-id=gpt-panel] [role=alert]')
  if(await warning.count())throw Error(await warning.innerText())
 }
 try{
  win.setDefaultTimeout(7500)
  await id('deck-gpt').waitFor({timeout:20000})
  if(process.argv.includes('--dark')){
   await app.evaluate(({Menu,BrowserWindow})=>Menu.getApplicationMenu().getMenuItemById('theme-dark').click({},BrowserWindow.getAllWindows()[0]))
   await win.waitForFunction(()=>document.documentElement.dataset.theme==='dark')
  }
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,890))
  await pause(450)
  await execute(h,sample)
  const before=JSON.parse(await execute(h,read))
  assert.equal(before.length,2)
  await open()
  if(process.argv.includes('--astra')){
   await id('codex-chat-model').selectOption('gpt-6.3-astra',{timeout:14000})
   assert.equal(await id('codex-chat-model').inputValue(),'gpt-6.3-astra')
  }
  await id('gpt-scope').selectOption('slide')
  await pause(350)
  await shot('gpt-panel')
  const context=await id('gpt-context').textContent()
  assert.match(context,/Планета с кольцами/)
  assert.match(context,/Наблюдения за ночным небом/)
  assert.equal(await id('gpt-notes').isChecked(),false)
  console.log('PASS ChatGPT login and synthetic slide context')
  if(!online)return
  await request('Замени заголовок на «Кольца Сатурна», а подзаголовок на «Что видно в телескоп». Только эти две замены, без кавычек.')
  await id('gpt-apply').waitFor()
  const edits=win.locator('[data-test-id=gpt-edit]')
  assert.equal(await edits.count(),2)
  await shot('gpt-changes')
  await close()
  assert.deepEqual(JSON.parse(await execute(h,read)),before)
  await open()
  await id('gpt-apply').click()
  await id('gpt-done').waitFor()
  await pause(260)
  await shot('gpt-applied')
  await close()
  const edited=JSON.parse(await execute(h,read))
  assert.deepEqual(edited,['Кольца Сатурна','Что видно в телескоп'])
  await menu('Undo')
  await pause(300)
  assert.deepEqual(JSON.parse(await execute(h,read)),before)
  console.log('PASS live GPT edit, manual approval and single undo')
  await open()
  await id('gpt-scope').selectOption('none')
  await request('Продолжи тему из моего предыдущего запроса. Создай ровно два новых слайда о той же планете с короткими заметками. Упомяни название планеты в первом заголовке.')
  await id('gpt-insert').waitFor()
  await id('gpt-theme').selectOption('black')
  await pause(260)
  await shot('gpt-proposal')
  await id('gpt-insert').click()
  await win.locator('[data-slide-id]').nth(2).waitFor()
  await close()
  await pause(300)
  await win.locator('[data-slide-id]').nth(1).click()
  await pause(320)
  const content=await execute(h,read)
  assert.match(content,/Сатурн/i)
  assert((await id('slide-notes-field').inputValue()).length>0)
  await shot('gpt-created')
  console.log('PASS follow-up with no new slide context, two Black slides, editable notes')
  await open()
  await id('gpt-clear').click()
  assert.equal(await win.locator('[data-gpt-turn]').count(),0)
  assert.deepEqual(h.errors,[])
  assert.deepEqual(h.network,[])
 }catch(e){await shot('gpt-failure');console.error((await id('gpt-panel').textContent({timeout:1000}).catch(()=>''))?.slice(-470));throw e}
 finally{await h.finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

const assert = require('node:assert/strict')
const {launch}=require('./harness.cjs')
async function run(){
 const {win,id,errors,shot,network,finish}=await launch({name:'interactions',packaged:process.argv.includes('--release')})
 try{
  win.setDefaultTimeout(4500)
  await id('deck-tools').waitFor({timeout:15000})
  const selector=key=>win.locator('['+key+']').first()
  for (const kind of ['poll','stamps','alignment','prototype']){
    if(kind!=='poll')await id('slides-add').click()
    assert.equal(await id('deck-live').count(),0)
    await id('deck-actions').click()
    assert.equal(await win.locator('[data-action="live"]').count(),0)
    await id('deck-action-search').fill(kind)
    await selector('data-action=insert-'+kind).click()
    await id('live-inspector').waitFor()
    if(kind==='poll'){
      await id('live-question').fill('Where should we present next?')
      await id('live-question').blur()
      await id('live-add').click()
      for(const [i,name] of ['Tokyo','Иркутск','Oslo','Toronto'].entries()){
       const input=selector('data-choice-input="'+i+'"')
       await input.fill(name)
       await input.blur()
      }
      await win.waitForTimeout(300)
      await shot('interactions-inspector')
    }
    await id('live-try').click()
    const area=selector('data-interaction='+kind)
    await area.waitFor()
    if(kind==='prototype'){
     await area.locator('img').waitFor()
     await area.getByRole('button').last().click()
     await area.locator('img').waitFor()
     await shot('interactions-prototype')
     await area.locator('img').click()
     await area.waitFor({state:'hidden'})
     await selector('data-interaction=stamps').waitFor()
    }else{
     const answer=selector('data-live-choice="1"')
     if(kind==='poll')assert((await answer.innerText()).includes('Иркутск'))
     await answer.click()
     assert.equal(await answer.getAttribute('aria-pressed'),'true')
     await win.waitForTimeout(280)
     await shot('interactions-'+kind)
     await answer.click()
     assert.equal(await answer.getAttribute('aria-pressed'),String(kind==='stamps'))
     await area.getByRole('button',{name:'Reset results'}).click()
     assert.equal(await answer.getAttribute('aria-pressed'),'false')
    }
    await win.keyboard.press('Escape')
    await id('slides-presentation').waitFor({state:'hidden'})
    await id('deck-tools').waitFor()
    console.log('Verified',kind)
  }
  assert.equal(errors.length,0)
  assert.equal(network.length,0)
 }catch(e){await shot('interactions-error').catch(()=>{});console.error((await win.locator('body').innerText()).slice(0,800));throw e}
 finally{await finish()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

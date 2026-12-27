const assert = require('node:assert/strict')
/** Run through the same plugin editor that the person uses, including its undo transaction. */
async function execute({win,id},code,options={}){
  const editor=win.locator('[data-test-id="plugin-source"] .cm-content')
  if(!await editor.isVisible()){
    await id('deck-actions').click()
    await win.locator('[data-actions-tab="plugins"]').click()
    await id('plugin-new').click()
  }
  await editor.click()
  await win.keyboard.press('Meta+KeyA')
  await win.keyboard.insertText(code)
  await win.waitForTimeout(70)
  await id('plugin-run').click()
  await win.waitForFunction(()=>document.querySelector('[data-test-id="plugin-log"]')?.getAttribute('data-error')==='true'||(document.querySelector('[data-test-id="plugin-run"]')?.disabled===false&&!document.querySelector('[data-test-id="plugin-log"]')?.innerText.includes('Run your script')))
  const output=await id('plugin-log').innerText()
  assert.equal(await id('plugin-log').getAttribute('data-error'),'false',output)
  if(!options.keep){
    await win.keyboard.press('Escape')
    await id('plugin-run').waitFor({state:'hidden'})
    await win.waitForTimeout(170)
  }
  return output
}
module.exports={execute}

'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const { launch, root } = require('./harness.cjs')
const { execute } = require('./execute.cjs')

async function test() {
  const probe = process.argv.includes('--probe')
  const h = await launch({
    name: 'font-csp', locale: 'ru', probe,
    packaged: probe || process.argv.includes('--release')
  })
  const { win, app, menu, id, errors, network, finish } = h
  const upload = async (control, file) => {
    const chooser = win.waitForEvent('filechooser')
    await id(control).click()
    await (await chooser).setFiles(path.join(root, 'engine', file))
  }
  const item = family => win.locator('[data-test-id="font-picker-item"][data-name="' + family + '"]')
  const select = async family => {
    await item(family).click()
    await id('slide-font-picker').waitFor({ state: 'hidden' })
    await win.waitForFunction(name => document.querySelector('[data-test-id="font-picker-trigger"]')?.innerText.includes(name), family)
    console.log('Selected', family)
  }
  try {
    win.setDefaultTimeout(7500)
    await id('deck-tools').waitFor({ timeout: 35000 })
    const policy = await win.evaluate(async () => (await fetch('/')).headers.get('Content-Security-Policy'))
    assert.match(policy, /script-src 'self' 'wasm-unsafe-eval' blob:/)
    assert.doesNotMatch(policy, /'unsafe-eval'/)
    await app.evaluate(({ app, BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setContentSize(1320, 900)
      app.hide()
    })
    await win.evaluate(() => {
      window.fontViolations = []
      document.addEventListener('securitypolicyviolation', event => {
        window.fontViolations.push([event.effectiveDirective, event.blockedURI, event.sourceFile, event.lineNumber, event.columnNumber])
      })
    })
    await execute(h, `
      await figma.loadFontAsync({family: 'Inter', style: 'Regular'})
      const layer = figma.createText()
      layer.characters = 'Слайды ABC'
      layer.fontSize = 110
      layer.x = 280
      layer.y = 420
      figma.currentPage.selection = [layer]
      console.log('Text')`)
    for (const family of ['Arial', 'Manrope', 'Tinos']) {
      await id('font-picker-trigger').click()
      await id('font-search').fill(family)
      await select(family)
    }
    console.log('Catalog policy events', await win.evaluate(() => window.fontViolations))
    await menu('Fonts…')
    await id('font-settings-panel').waitFor()
    await upload('font-add', 'packages/core/assets/CaveatVariable.woff2')
    await win.locator('[data-font-file="CaveatVariable.woff2"]').waitFor()
    await win.keyboard.press('Escape')
    await id('font-settings-panel').waitFor({ state: 'hidden' })
    await id('font-picker-trigger').click()
    await win.locator('[data-font-tab="custom"]').click()
    await select('Caveat')
    await id('font-picker-trigger').click()
    await upload('font-picker-add', 'tests/fixtures/fonts/RobotoMono-Latin-wght.woff2')
    await id('font-import-success').waitFor()
    await select('Roboto Mono')
    assert.equal(await execute(h, 'console.log(figma.currentPage.selection[0].fontName.family)'), 'Roboto Mono')
    assert.deepEqual(await win.evaluate(() => window.fontViolations), [])
    assert.deepEqual(errors, [])
    assert.deepEqual(network, [])
    console.log('PASS local fonts, catalog and both WOFF2 import paths under CSP')
  } catch (error) {
    console.log('Policy events', await win.evaluate(() => window.fontViolations))
    console.log((await win.locator('body').innerText()).slice(-690))
    throw error
  } finally {
    await finish()
  }
}
test().catch(error => { console.error(error); process.exitCode = 1 })

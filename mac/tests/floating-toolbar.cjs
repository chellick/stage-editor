'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const { launch, evidence } = require('./harness.cjs')

async function run() {
  const probe = process.argv.includes('--probe')
  const h = await launch({
    name: 'floating-toolbar', locale: 'ru', probe,
    packaged: probe || process.argv.includes('--release')
  })
  const { win, app, id, errors, finish } = h
  const panel = id('deck-left')
  const palette = async (label, command) => {
    await win.keyboard.press('Meta+KeyK')
    await id('deck-action-search').fill(label)
    await win.locator('[data-action="' + command + '"]').first().click()
    await id('action-menu').waitFor({ state: 'hidden' })
  }
  const grid = async () => {
    await win.locator('[data-deck-view="grid"]').waitFor()
    await id('deck-grid').waitFor()
    assert.doesNotMatch(await panel.innerText(), /GPT|Codex|Локально/i)
    assert.equal(await panel.locator('[aria-label*="замет" i], [aria-label*="Замет"], [aria-label*="Codex"]').count(), 0)
    assert.equal(await panel.locator('button').last().getAttribute('aria-label'), 'Вид сетки')
    assert.ok(await id('deck-assistant').isVisible())
    assert.ok(await id('app-document-name').isVisible())
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
  }
  try {
    win.setDefaultTimeout(7500)
    await id('deck-tools').waitFor({ timeout: 35000 })
    await app.evaluate(({ BrowserWindow, Menu }) => {
      const main = BrowserWindow.getAllWindows()[0]
      main.setContentSize(1320, 900)
      Menu.getApplicationMenu().getMenuItemById('theme-dark').click({}, main)
    })
    await win.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
    assert.match(await id('deck-gpt').getAttribute('aria-label'), /Codex/)
    assert.equal((await id('deck-gpt').innerText()).trim(), '')
    await id('deck-gpt').click()
    await id('gpt-close').click()
    await id('slides-toggle-view').click()
    await win.mouse.move(640, 380)
    await grid()
    const box = await panel.boundingBox()
    await win.screenshot({
      path: path.join(evidence, 'floating-toolbar.png'), scale: 'css', animations: 'disabled',
      clip: { x: 0, y: 0, width: Math.ceil(box.x + box.width + 20), height: Math.ceil(box.y + box.height + 20) }
    })
    console.log('Floating toolbar', box, await panel.innerText())
    await palette('Codex', 'gpt')
    await id('gpt-close').click()
    await grid()
    await palette('Заметки докладчика', 'toggle-notes')
    await id('slide-notes-field').waitFor()
    await id('deck-notes-toggle').click()
    await id('slide-notes-field').waitFor({ state: 'hidden' })
    await id('deck-notes-toggle').click()
    await id('slide-notes-field').waitFor()
    await id('slides-toggle-view').click()
    await grid()
    assert.deepEqual(errors, [])
    console.log('PASS grid toolbar, sidebar chat, command palette, presenter notes and return to grid')
  } catch (error) {
    await h.shot('floating-toolbar-error').catch(() => {})
    throw error
  } finally {
    await finish()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })

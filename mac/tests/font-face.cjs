'use strict'
const assert = require('node:assert/strict')
const sharp = require('../../engine/tools/generate/brand/node_modules/sharp')
const { launch } = require('./harness.cjs')
const { execute } = require('./execute.cjs')

const create = `
const name = { family: 'Inter', style: 'SemiBold' }
await figma.loadFontAsync(name)
const layer = figma.createText()
layer.fontName = name
layer.characters = 'Слайды'
layer.fontSize = 190
layer.x = 220
layer.y = 330
figma.currentPage.selection = [layer]
console.log('Text')`

async function run() {
  const probe = process.argv.includes('--probe')
  const h = await launch({
    name: 'font-face', locale: 'ru', probe,
    packaged: probe || process.argv.includes('--release')
  })
  const { win, app, id, menu, shot, errors, finish } = h
  const face = id('font-face')
  const row = name => win.getByRole('option', { name, exact: true })
  const hover = async name => {
    await row(name).hover()
    await win.waitForTimeout(140)
  }
  const draw = async (x = 285, width = 465) => {
    const bytes = await win.screenshot({ scale: 'css', clip: { x, y: 180, width, height: 410 } })
    const pixels = await sharp(bytes).greyscale().raw().toBuffer()
    return pixels.reduce((sum, v) => sum + (v < 128 ? 1 : 0), 0)
  }
  const label = async () => (await face.innerText()).trim()
  try {
    win.setDefaultTimeout(5800)
    await id('deck-tools').waitFor({ timeout: 35000 })
    await app.evaluate(({ app, BrowserWindow, Menu }) => {
      const main = BrowserWindow.getAllWindows()[0]
      main.setContentSize(1320, 900)
      Menu.getApplicationMenu().getMenuItemById('theme-dark').click({}, main)
      app.hide()
    })
    await win.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
    await execute(h, create)
    await face.waitFor()
    await win.waitForTimeout(360)
    const base = await draw()
    assert.equal(await label(), 'SemiBold')
    await face.click()
    await hover('Thin')
    const thin = await draw()
    await shot('font-face-thin')
    await hover('Black')
    const black = await draw()
    await shot('font-face-black')
    console.log('Slide pixels', { base, thin, black })
    assert.ok(thin < base * 0.4 && black > base * 1.2)
    assert.equal(await row('SemiBold').getAttribute('aria-selected'), 'true')
    await win.mouse.move(640, 380)
    await win.waitForTimeout(140)
    assert.ok(Math.abs((await draw()) / base - 1) < 0.04, 'back to SemiBold')
    await hover('Bold')
    await win.keyboard.press('Escape')
    await row('Bold').waitFor({ state: 'hidden' })
    await win.waitForTimeout(140)
    assert.ok(Math.abs((await draw()) / base - 1) < 0.04, 'back to SemiBold')
    await face.click()
    for (const style of ['Light', 'ExtraBold', 'Thin', 'Black']) await row(style).hover()
    await row('Black').click()
    await win.waitForTimeout(220)
    assert.equal(await label(), 'Black')
    assert.ok(Math.abs((await draw()) / black - 1) < 0.04, 'same weight as the preview')
    await menu('Undo')
    await win.waitForTimeout(220)
    assert.equal(await label(), 'SemiBold')
    assert.ok(Math.abs((await draw()) / base - 1) < 0.04, 'back to SemiBold')
    await menu('Redo')
    await win.waitForTimeout(220)
    assert.equal(await label(), 'Black')
    assert.ok(Math.abs((await draw()) / black - 1) < 0.04, 'same weight as the preview')
    console.log('PASS hover, leave, Escape, fast switching, commit, undo and redo')
    await id('choose-type-style').click()
    const heading = win.locator('[data-type-style="title"]')
    await heading.hover()
    await win.waitForTimeout(170)
    const title = await draw()
    assert.ok(title > 450 && title < black / 2)
    await shot('font-face-title')
    await win.keyboard.press('Escape')
    await heading.waitFor({ state: 'hidden' })
    await win.waitForTimeout(170)
    assert.ok(Math.abs((await draw()) / black - 1) < 0.04)
    console.log('PASS title preset preview and cancellation')
    await win.mouse.dblclick(409, 353)
    await win.keyboard.press('Meta+ArrowRight')
    for (let i = 0; i < 3; i++) await win.keyboard.press('Shift+ArrowLeft')
    await win.waitForTimeout(140)
    const word = async () => [await draw(350, 130), await draw(536, 165)]
    const initial = await word()
    await face.click()
    await hover('Thin')
    const portion = await word()
    await shot('font-face-range')
    console.log('Selected text', initial, portion, await label())
    assert.ok(Math.abs(initial[0] - portion[0]) < initial[0] * 0.04)
    assert.ok(portion[1] < initial[1] * 0.5)
    assert.equal(await row('Black').getAttribute('aria-selected'), 'true')
    await row('Thin').click()
    await win.waitForTimeout(240)
    await win.keyboard.press('Escape')
    await win.waitForTimeout(180)
    const read = async () => JSON.parse(await execute(h, `
      const n = stage.currentSlide.children.at(-1)
      console.log(JSON.stringify([n.getRangeFontName(0, 3).style, n.getRangeFontName(3, 6).style]))`))
    assert.deepEqual(await read(), ['Black', 'Thin'])
    await menu('Undo')
    await win.waitForTimeout(170)
    assert.deepEqual(await read(), ['Black', 'Black'])
    console.log('PASS selected characters and one-step undo')
    await menu('Design mode')
    await win.locator('[data-design-mode="true"]').waitFor()
    await face.waitFor()
    await win.waitForTimeout(330)
    const design = await draw()
    await face.click()
    await hover('Light')
    assert.ok((await draw()) < design * 0.7)
    await win.mouse.click(815, 485)
    await row('Light').waitFor({ state: 'hidden' })
    await win.waitForTimeout(140)
    assert.equal(await label(), 'Black')
    assert.ok(Math.abs((await draw()) / design - 1) < 0.04)
    assert.deepEqual(errors, [])
    console.log('PASS Design mode hover and outside click')
  } catch (error) {
    await shot('font-face-error').catch(() => {})
    throw error
  } finally {
    await finish()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })

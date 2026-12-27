'use strict'
const path = require('node:path')
const { mkdtempSync, statSync, writeFileSync, readFileSync, copyFileSync } = require('node:fs')
const { setTimeout: delay } = require('node:timers/promises')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const { launch, root, tmp } = require('./harness.cjs')

// Generate test decks from engine/ with bun tests/helpers/export/long-deck.ts 100 (or 500).
const count = process.argv.includes('--500') ? 500 : 100
const label =
  process.argv
    .find((arg) => arg.startsWith('--label='))
    ?.slice(8)
    .replace(/[^a-zA-Z0-9-]/g, '') || 'run'
const name = 'long-' + count + '-' + label
const full = !process.argv.includes('--quick')
const stress = process.argv.includes('--stress')
const source = path.join(root, 'engine/scratch/media/long/Long-' + count + '.deck')

async function run() {
  const dir = mkdtempSync(path.join(tmp, name + '-'))
  const h = await launch({ name, packaged: process.argv.includes('--release') })
  const { app, win, id, openFile, menu, saveTo, errors, network, finish, shot } = h
  const result = { count, label, sourceBytes: statSync(source).size }
  const tree = id('slides-panel').getByRole('tree')
  const rows = tree.getByRole('treeitem')
  const notes = id('slide-notes-field')
  let current = null,
    pending = false
  const timer = setInterval(async () => {
    if (!current || pending) return
    const target = current
    pending = true
    try {
      const sample = await app.evaluate(({ app }) => {
        const list = app.getAppMetrics()
        const tabs = list.filter((item) => item.type === 'Tab')
        const rss = (entries) =>
          Math.round(entries.reduce((n, item) => n + item.memory.workingSetSize, 0) / 1024)
        return {
          renderer: rss(tabs),
          all: rss(list),
          cpu: tabs.reduce((n, item) => n + item.cpu.percentCPUUsage, 0)
        }
      })
      target.push(sample)
    } catch {
    } finally {
      pending = false
    }
  }, 100)
  async function measure(phase, fn) {
    await win.evaluate(() => {
      const task = (window.longDeck = { frames: [], long: [], start: performance.now() })
      let last = task.start
      task.obs = new PerformanceObserver((list) =>
        task.long.push(...list.getEntries().map((e) => Math.round(e.duration)))
      )
      task.obs.observe({ entryTypes: ['longtask'] })
      function tick(now) {
        if (window.longDeck !== task) return
        if (now > last) task.frames.push(Math.round(now - last))
        last = now
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    const metrics = (current = [])
    const started = performance.now()
    await fn()
    await win.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    )
    const ms = Math.round(performance.now() - started)
    await delay(105)
    current = null
    const stats = await win.evaluate(() => {
      const task = window.longDeck
      task.obs.disconnect()
      window.longDeck = null
      const f = task.frames.sort((a, b) => a - b)
      const tree = document.querySelector('[data-test-id=slides-panel] [role=tree]')
      return {
        urls: window.deckThumbnails?.size,
        frames: f.length,
        p95: f[Math.floor(f.length * 0.95)],
        max: f.at(-1),
        long: task.long.length,
        blocked: task.long.reduce((sum, v) => sum + v, 0),
        dom: tree?.querySelectorAll('*').length,
        pictures: tree?.querySelectorAll('img').length,
        scroll: Math.round(tree?.scrollTop || 0)
      }
    })
    const peak = (key) => Math.max(0, ...metrics.map((sample) => sample[key]))
    const cpu = metrics.reduce((v, sample) => v + sample.cpu, 0) / Math.max(1, metrics.length)
    result[phase] = {
      ms,
      ...stats,
      peakMiB: peak('renderer'),
      appMiB: peak('all'),
      cpu: Number(cpu.toFixed(1))
    }
    console.log(phase, JSON.stringify(result[phase]))
  }
  async function waitThumbs() {
    await win.waitForFunction(() => {
      const list = document.querySelector('[data-test-id=slides-panel] [role=tree]')
      if (!list) return false
      const area = list.getBoundingClientRect()
      const visible = Array.from(list.querySelectorAll('[data-slide-id]')).filter((item) => {
        const rect = item.getBoundingClientRect()
        return rect.top >= area.top && rect.bottom <= area.bottom && rect.height > 10
      })
      return (
        visible.length >= 2 && visible.every((item) => item.querySelector('img')?.naturalWidth > 0)
      )
    })
  }
  async function save(type, label) {
    const file = path.join(dir, 'Export.' + type)
    await saveTo(file)
    await menu(label)
    const end = Date.now() + 100000
    while (Date.now() < end && !statSync(file, { throwIfNoEntry: false })?.size) await delay(60)
    result[type + 'Bytes'] = statSync(file).size
    assert(result[type + 'Bytes'] > 1000)
    if (type === 'pptx') {
      const files = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n')
      assert.equal(files.filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).length, count)
      assert.equal(files.filter((k) => k.endsWith('.webm')).length, 1)
    }
  }
  try {
    win.setDefaultTimeout(28000)
    await app.evaluate(({ app, BrowserWindow }) => {
      app.addRecentDocument = () => {}
      BrowserWindow.getAllWindows()[0].setContentSize(1400, 960)
    })
    await id('deck-tools').waitFor()
    await delay(450)
    await win.evaluate(() => {
      const urls = (window.deckThumbnails = new Set())
      const create = URL.createObjectURL.bind(URL),
        revoke = URL.revokeObjectURL.bind(URL)
      URL.createObjectURL = (value) => {
        const id = create(value)
        if (value.type?.startsWith('image/')) urls.add(id)
        return id
      }
      URL.revokeObjectURL = (id) => {
        urls.delete(id)
        revoke(id)
      }
    })
    const profile = process.argv.includes('--profile')
      ? await win.context().newCDPSession(win)
      : null
    if (profile) {
      await profile.send('Profiler.enable')
      await profile.send('Profiler.start')
    }
    await measure('open', async () => {
      await openFile(source)
      await win.waitForFunction((count) => {
        const list = document.querySelector('[data-test-id=slides-panel] [role=tree]')
        return (
          !document.querySelector('[data-test-id=loading-file]') &&
          (list?.querySelectorAll('[data-slide-id]').length === count ||
            Number(list?.dataset.slideTotal) === count)
        )
      }, count)
      await notes.waitFor()
    })
    if (profile) {
      const result = await profile.send('Profiler.stop')
      writeFileSync(path.join(tmp, name + '.cpuprofile'), JSON.stringify(result.profile))
      await profile.detach()
    }
    await measure('firstPaint', waitThumbs)
    await shot('stage-' + name + '-ready')
    await measure('scroll', async () => {
      await tree.evaluate(async (list) => {
        const top = list.scrollTop,
          distance = Math.min(10000, list.scrollHeight - list.clientHeight - top)
        for (let n = 1; n <= 60; n++) {
          list.scrollTop = top + (distance * n) / 60
          await new Promise((resolve) => requestAnimationFrame(resolve))
        }
      })
    })
    await measure('settle', waitThumbs)
    if (stress) {
      await measure('traverse', async () => {
        await tree.evaluate(async (list) => {
          const offset = list.scrollHeight - list.clientHeight
          for (let step = 0; step < 600; step++) {
            list.scrollTop = (offset * step) / 599
            await new Promise((resolve) => requestAnimationFrame(resolve))
          }
        })
        await waitThumbs()
      })
      assert(result.traverse.urls <= 100, 'forgotten thumbnail URLs must be released')
      assert(result.traverse.pictures < 30, 'only nearby slide rows should be mounted')
    }
    await measure('jump', async () => {
      await tree.evaluate((list) => {
        list.scrollTop = list.scrollHeight
      })
      await waitThumbs()
      await rows.last().click()
      await win.waitForFunction(
        (n) =>
          document
            .querySelector('[data-test-id=slide-notes-field]')
            ?.value.startsWith('Briefing ' + n + ' '),
        count
      )
    })
    await measure('keyboard', async () => {
      for (let i = 0; i < 12; i++) {
        await win.keyboard.press('ArrowUp')
        await win.waitForFunction(
          (n) =>
            document
              .querySelector('[data-test-id=slide-notes-field]')
              ?.value.startsWith('Briefing ' + n + ' '),
          count - i - 1
        )
      }
    })
    await waitThumbs()
    await shot('stage-' + name + '-selected')
    await measure('notes', async () => {
      await notes.click()
      await win.keyboard.type(' Flight verified.')
      await notes.blur()
    })
    await measure('grid', async () => {
      await id('slides-toggle-view').click()
      await win.locator('[data-deck-view=grid]').waitFor()
    })
    await delay(440)
    await shot('stage-' + name + '-grid')
    await measure('single', async () => {
      await id('slides-toggle-view').click()
      await tree.waitFor()
      await waitThumbs()
    })
    const selected = tree.locator('[aria-selected=true]')
    await selected.first().waitFor()
    assert.equal(await selected.first().getAttribute('aria-posinset'), String(count - 12))
    assert(
      await selected.first().evaluate((item) => {
        const root = item.closest('[role=tree]').getBoundingClientRect()
        const box = item.getBoundingClientRect()
        return box.bottom > root.top && box.top < root.bottom
      }),
      'selected slide should remain in view after switching from grid'
    )
    if (full) {
      await measure('deck', () => save('deck', 'Save as…'))
      await measure('pptx', () => save('pptx', 'Export PowerPoint…'))
      await measure('pdf', () => save('pdf', 'Export PDF…'))
      const pdf = readFileSync(path.join(dir, 'Export.pdf'), 'latin1')
      assert.equal(pdf.match(/\/Type \/Page\b/g)?.length, count)
      assert.equal(pdf.match(/\/Subtype \/Image\b/g)?.length, 1)
      const pptxParts = execFileSync('unzip', ['-Z1', path.join(dir, 'Export.pptx')], {
        encoding: 'utf8'
      }).split('\n')
      assert.equal(pptxParts.filter((key) => /^ppt\/media\/.*\.(png|jpe?g)$/.test(key)).length, 1)
      const cover = execFileSync('unzip', ['-p', path.join(dir, 'Export.deck'), 'thumbnail.png'])
      const ratio = cover.readUInt32BE(16) / cover.readUInt32BE(20)
      assert(ratio > 1.65 && ratio < 1.88, 'file preview should show the cover slide')
      copyFileSync(path.join(dir, 'Export.deck'), path.join(dir, 'Restored.deck'))
      await measure('reopen', async () => {
        await openFile(path.join(dir, 'Restored.deck'))
        await win.waitForFunction((count) => {
          const tree = document.querySelector('[data-test-id=slides-panel] [role=tree]')
          return Number(tree?.dataset.slideTotal) === count && tree.scrollTop < 3
        }, count)
        await waitThumbs()
      })
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(network, [])
  } catch (error) {
    await shot(name + '-error').catch(() => {})
    console.log((await win.locator('body').innerText()).slice(-400))
    throw error
  } finally {
    clearInterval(timer)
    writeFileSync(path.join(tmp, name + '.json'), JSON.stringify(result, null, 2))
    await finish()
  }
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

import { allowAppBoot, APP_BOOT_TIMEOUT_MS, expect, test } from '#tests/e2e/fixtures'
import { testPath } from '#tests/helpers/paths'

test.use({ locale: 'en-US' })

test('dragging a movie crop updates its poster and playback together and is reversible', async ({
  page
}) => {
  allowAppBoot()
  await page.route('https://api.fontsource.org/**', (route) => route.fulfill({ json: [] }))
  await page.goto('/?new=slides')
  const insert = page.getByTestId('deck-media')
  await expect(insert).toBeEnabled({ timeout: APP_BOOT_TIMEOUT_MS })
  const file = page.waitForEvent('filechooser')
  await insert.click()
  await (await file).setFiles(testPath('fixtures/media/split.webm'))
  const overlay = page.locator('[data-slot=media-control]')
  const crop = page.getByTestId('media-crop-open')
  await expect(crop).toBeEnabled()
  const bounds = await overlay.boundingBox()
  if (!bounds) throw new Error('Expected selected video')
  async function sample() {
    if (!bounds) throw new Error('Expected selected video')
    const image = await page.screenshot({
      clip: {
        x: bounds.x + bounds.width * 0.75,
        y: bounds.y + bounds.height * 0.3,
        width: 4,
        height: 4
      }
    })
    return page.evaluate(
      async (data) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(data)], { type: 'image/png' })
        )
        const context = new OffscreenCanvas(1, 1).getContext('2d')
        if (!context) throw new Error('No 2D context')
        context.drawImage(bitmap, 0, 0)
        bitmap.close()
        const [red, , blue] = context.getImageData(0, 0, 1, 1).data
        return red - blue
      },
      [...image]
    )
  }
  await expect.poll(sample).toBeLessThan(-180)
  await crop.click()
  const editor = page.getByTestId('media-crop')
  await expect(editor).toBeVisible()
  await editor.getByRole('slider').fill('2')
  const pan = page.getByTestId('media-pan')
  await pan.hover()
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width + 8, bounds.y + bounds.height / 2, { steps: 10 })
  await page.mouse.up()
  await editor.getByRole('button', { name: 'Apply' }).click()
  await expect(editor).toBeHidden()
  await expect.poll(sample).toBeGreaterThan(180)
  await crop.click()
  await editor.getByRole('button', { name: 'Reset' }).click()
  await pan.press('Escape')
  await expect(editor).toBeHidden()
  await expect.poll(sample).toBeGreaterThan(180)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(sample).toBeLessThan(-180)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(sample).toBeGreaterThan(180)
  await page
    .locator('[data-property=media]')
    .getByRole('button', { name: 'Play', exact: true })
    .click()
  await expect(overlay).toHaveAttribute('data-playing', 'true')
  await expect.poll(sample).toBeGreaterThan(180)
})

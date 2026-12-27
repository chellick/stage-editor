import { allowAppBoot, APP_BOOT_TIMEOUT_MS, expect, test } from '#tests/e2e/fixtures'
import { testPath } from '#tests/helpers/paths'

test.use({ locale: 'en-US' })
// A three-second local VP9 clip. Its first second is red and its remaining two are blue.
test('a movie keeps its trim during playback and loops as a slide background', async ({ page }) => {
  allowAppBoot()
  await page.route('https://api.fontsource.org/**', (route) => route.fulfill({ json: [] }))
  await page.goto('/?new=slides')
  const insert = page.getByTestId('deck-media')
  await expect(insert).toBeEnabled({ timeout: APP_BOOT_TIMEOUT_MS })
  const file = page.waitForEvent('filechooser')
  await insert.click()
  await (await file).setFiles(testPath('fixtures/media/red-blue.webm'))

  const inspector = page.locator('[data-property="media"]')
  const overlay = page.locator('[data-slot="media-control"]')
  const movie = overlay.locator('video')
  const pixel = async () => {
    const rect = await overlay.boundingBox()
    if (!rect) throw new Error('Expected to see the movie')
    const image = await page.screenshot({
      clip: { x: rect.x + 12, y: rect.y + 12, width: 4, height: 4 }
    })
    return page.evaluate(
      async (data) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(data)], { type: 'image/png' })
        )
        const canvas = new OffscreenCanvas(1, 1)
        const context = canvas.getContext('2d')
        if (!context) throw new Error('A 2D context is required to read the frame')
        context.drawImage(bitmap, 0, 0)
        bitmap.close()
        const [red, , blue] = context.getImageData(0, 0, 1, 1).data
        return red - blue
      },
      [...image]
    )
  }
  await expect(overlay).toBeVisible()
  await expect.poll(pixel).toBeGreaterThan(180)
  const film = page.getByTestId('media-storyboard')
  await expect(film).toHaveAttribute('data-ready', 'true')
  const colors = await film.evaluate((node) => {
    if (!(node instanceof HTMLCanvasElement)) throw new Error('Expected the film strip')
    const ctx = node.getContext('2d')
    return [
      ctx?.getImageData(14, 15, 1, 1).data[0],
      ctx?.getImageData(node.width - 14, 15, 1, 1).data[2]
    ]
  })
  expect(colors[0]).toBeGreaterThan(200)
  expect(colors[1]).toBeGreaterThan(200)
  const handle = inspector.locator('[data-edge=start]')
  const edge = await handle.boundingBox()
  const track = await film.boundingBox()
  if (!edge || !track) throw new Error('Expected both trim handles')
  await page.mouse.move(edge.x + 4, edge.y + 9)
  await page.mouse.down()
  await page.mouse.move(edge.x + 4 + track.width * 0.5, edge.y + 9, { steps: 10 })
  await page.mouse.up()
  await expect
    .poll(async () => Number(await handle.getAttribute('aria-valuenow')))
    .toBeCloseTo(1.5, 1)
  await expect.poll(pixel).toBeLessThan(-180)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(handle).toHaveAttribute('aria-valuenow', '0')
  await handle.press('ArrowRight')
  await expect(handle).toHaveAttribute('aria-valuenow', '0.1')
  const trim = async (side: 'start' | 'end', value: number) => {
    const field = inspector.locator(`[data-trim="${side}"]`)
    await field.dblclick()
    await field.locator('input').fill(String(value))
    await page.keyboard.press('Enter')
  }
  await trim('start', 1)
  await trim('end', 2)
  await inspector.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(overlay).toHaveAttribute('data-playing', 'true')
  await expect(overlay).toHaveAttribute('data-playing', 'false')
  await expect(movie).toHaveJSProperty('currentTime', 2)
  await expect(overlay).toHaveAttribute('data-fallback', 'false')
  await expect.poll(pixel).toBeLessThan(-180)

  const rect = await overlay.boundingBox()
  await page.getByTestId('deck-play').click()
  await page.getByTestId('slides-present-current').click()
  const presenting = page.getByTestId('slides-presentation')
  await expect(presenting).toBeVisible()
  await expect(movie).toHaveJSProperty('currentTime', 1)
  await overlay.getByRole('button', { name: 'Play or pause' }).click({ position: { x: 10, y: 12 } })
  await expect(movie).toHaveJSProperty('currentTime', 2)
  await expect.poll(pixel).toBeLessThan(-180)
  await expect(presenting).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(presenting).toBeHidden()

  if (!rect) throw new Error('Expected the media controls to be visible')
  await page.mouse.click(rect.x + 12, rect.y + 12)
  await inspector.getByRole('button', { name: 'Set as slide background' }).click()
  await page.getByTestId('deck-play').click()
  await page.getByTestId('slides-present-current').click()
  await expect(presenting).toBeVisible()
  await expect(overlay).toHaveAttribute('data-playing', 'true')
  await expect(movie).toHaveJSProperty('muted', true)
  await expect(overlay.getByRole('button')).toHaveCount(0)
  const looped = await movie.evaluate((element) => {
    if (!(element instanceof HTMLVideoElement)) throw new Error('Expected a movie')
    return new Promise<number>((resolve) => {
      element.addEventListener('seeked', () => resolve(element.currentTime), { once: true })
    })
  })
  expect(looped).toBeGreaterThanOrEqual(1)
  expect(looped).toBeLessThan(1.5)
  await expect(overlay).toHaveAttribute('data-playing', 'true')
  await page.keyboard.press('Escape')
  await expect(presenting).toBeHidden()
})

import { Buffer } from 'node:buffer'

import { toUint8Array } from 'js-base64'

import { allowAppBoot, APP_BOOT_TIMEOUT_MS, expect, test } from '#tests/e2e/fixtures'
import { deckDriver } from '#tests/helpers/canvas/deck-driver'

test.use({ locale: 'en-US' })

test('the transition preview scrubs two matched layers and plays the same scene as Present', async ({
  page
}) => {
  allowAppBoot()
  await page.route('https://api.fontsource.org/**', (route) => route.fulfill({ json: [] }))
  await page.goto('/?new=slides')
  const animate = page.getByTestId('properties-tab-animate')
  await expect(animate).toBeVisible({ timeout: APP_BOOT_TIMEOUT_MS })
  const deck = deckDriver(() => page)
  const [[first]] = await deck.order()
  await deck.setMotionPair(first)
  await animate.click()
  await page.locator('[data-property="animate-transition-style"]').click()
  await page.getByRole('option', { name: 'Smart animate' }).click()
  expect(await deck.transitionStyle(first)).toBe('SMART_ANIMATE')
  const preview = page.locator('[data-slot="transition-preview"]')
  const seek = preview.getByRole('slider')
  await expect(seek).toBeEnabled()
  await seek.fill('500')
  const snapshot = await preview.locator('canvas').evaluate((canvas) => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Expected the preview')
    return canvas.toDataURL('image/png').split(',')[1]
  })
  expect(Buffer.from(toUint8Array(snapshot))).toMatchSnapshot('smart-animate-midpoint.png')
  await preview.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(seek).toHaveValue('1000')
  await seek.fill('0')
  await preview.getByRole('button', { name: 'Play', exact: true }).click()
  await preview.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(seek).not.toHaveValue('1000')
  await page.getByTestId('deck-play').click()
  await page.getByTestId('slides-present-current').click()
  await expect(page.getByTestId('slides-presentation')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await deck.presentation())?.index).toBe(1)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('slides-presentation')).toBeHidden()
})

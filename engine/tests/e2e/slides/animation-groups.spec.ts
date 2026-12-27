import { allowAppBoot, APP_BOOT_TIMEOUT_MS, expect, test } from '#tests/e2e/fixtures'
import { deckDriver } from '#tests/helpers/canvas/deck-driver'

test.use({ locale: 'en-US' })

test.beforeEach(async ({ page }) => {
  allowAppBoot()
  await page.route('https://api.fontsource.org/**', (route) => route.fulfill({ json: [] }))
  await page.goto('/?new=slides')
  await expect(page.getByTestId('properties-tab-animate')).toBeVisible({
    timeout: APP_BOOT_TIMEOUT_MS
  })
})

test('the transition accordion previews a style, applies the timing to all and can clear it', async ({
  page
}) => {
  const deck = deckDriver(() => page)
  const [[first]] = await deck.order()
  const second = await deck.setMotionPair(first)
  await deck.show(second)
  await deck.select([second])
  await page.getByTestId('properties-tab-animate').click()
  const header = page.getByTestId('animate-add-transition')
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await header.click()
  const select = page.locator('[data-property=animate-transition-style]')
  await select.click()
  await page.getByRole('option', { name: 'Push' }).click()
  expect(await deck.transitionStyle(second)).toBe('PUSH_FROM_LEFT')
  const accordion = page.getByTestId('animate-transition')
  await expect(accordion.getByTestId('animate-transition-duration')).toContainText('300')
  await accordion.locator('[data-property=animate-transition-timing]').click()
  await page.getByRole('option', { name: 'After delay' }).click()
  await expect(accordion.getByTestId('animate-transition-delay')).toContainText('800')
  await accordion.locator('[data-property=animate-transition-delay-presets]').click()
  await page.getByRole('option', { name: '1500ms', exact: true }).click()
  await accordion.getByTestId('animate-apply-all').click()
  expect(await deck.transitionStyle(first)).toBe('PUSH_FROM_LEFT')
  await deck.show(first)
  await deck.select([first])
  await expect(accordion.getByTestId('animate-transition-delay')).toContainText('1500')
  await select.click()
  await page.getByRole('option', { name: 'Move in' }).click()
  const preview = page.locator('[data-slot=transition-preview]')
  await expect(preview.getByRole('slider')).not.toHaveValue('0')
  await select.click()
  await page.getByRole('option', { name: 'None' }).click()
  expect(await deck.transitionStyle(first)).toBeUndefined()
  expect(await deck.transitionStyle(second)).toBe('PUSH_FROM_LEFT')
})

test('dragging onto an animation groups it and arrow keys switch between sequential and parallel', async ({
  page
}) => {
  const deck = deckDriver(() => page)
  const [[first]] = await deck.order()
  for (const name of ['One', 'Two', 'Three']) await deck.addAnimatedBox(first, name)
  await deck.show(first)
  await page.getByTestId('properties-tab-animate').click()
  const steps = page.getByTestId('animate-step')
  await expect(steps).toHaveCount(3)
  const labels = steps.locator('[data-property=animate-step-select]')
  await labels.nth(1).focus()
  await page.keyboard.press('ArrowRight')
  await expect(steps.nth(1)).toHaveAttribute('data-click', '1')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(steps.nth(1).getByRole('img', { name: 'With previous' })).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(steps.nth(1)).toHaveAttribute('data-click', '2')
  const from = await labels.nth(2).boundingBox()
  const to = await labels.nth(0).boundingBox()
  if (!from || !to) throw new Error('Rows not visible')
  await page.mouse.move(from.x + 8, from.y + 12)
  await page.mouse.down()
  await page.mouse.move(to.x + 48, to.y + 15, { steps: 10 })
  await page.mouse.up()
  await expect
    .poll(async () => (await deck.animations(first)).map(({ name, trigger }) => [name, trigger]))
    .toEqual([
      ['One', 'ON_CLICK'],
      ['Three', 'AFTER_PREVIOUS'],
      ['Two', 'ON_CLICK']
    ])
  await labels.nth(1).click()
  const settings = steps.nth(1).locator('[data-slot=animation-settings]')
  await settings.locator('[data-property=animate-layer-duration-presets]').click()
  await page.getByRole('option', { name: '200ms (Quick)' }).click()
  await expect(page.getByTestId('animate-scrub')).toHaveAttribute('max', '1400')
  await steps.nth(0).getByTestId('animate-remove-animation').click()
  await expect(steps.nth(0)).toHaveAttribute('data-click', '1')
  await expect(steps.nth(1)).toHaveAttribute('data-click', '2')
})

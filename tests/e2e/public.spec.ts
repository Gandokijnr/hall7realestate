import { expect, test } from '@playwright/test'

test('landing links to the shared registration form', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 })
  await page.goto('/')
  await expect(page).toHaveTitle('Hall 7 ERP')
  await expect(page.getByRole('link', { name: 'Hall 7', exact: true })).toBeVisible()
  const heading = page.getByRole('heading', { name: 'Find your next property' })
  await expect(heading).toBeVisible()
  await expect(heading.locator('..')).toHaveCSS('background-image', /linear-gradient.*hall-7-architecture\.jpg/)
  await page.getByRole('link', { name: 'Browse properties' }).click()
  await expect(page).toHaveURL(/#projects$/)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  const header = page.getByRole('banner')
  expect((await header.boundingBox())?.y).toBe(0)
  await expect(header.getByRole('link', { name: 'Sign in' })).toBeInViewport()
  await page.getByRole('link', { name: 'Make an enquiry' }).click()
  await expect(header.getByRole('link', { name: 'Hall 7', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Make a property enquiry' })).toBeVisible()
  await page.getByRole('link', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Hall 7', exact: true })).toBeVisible()
  await expect(page.getByLabel('First name')).toBeVisible()
  await expect(page.getByLabel('Confirm password')).toBeVisible()
})

test('anonymous visitors are redirected away from protected workspaces', async ({ page }) => {
  await page.goto('/dashboard/finance')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})

test('anonymous visitors cannot open the memo page or API', async ({ page, request }) => {
  await page.goto('/dashboard/memos')
  await expect(page).toHaveURL(/\/login$/)
  const inbox = await request.get('/api/memos')
  expect(inbox.status()).toBe(401)
})

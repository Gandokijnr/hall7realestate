import { expect, test } from '@playwright/test'

test('landing links to the shared registration form', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Hall 7 ERP')
  await expect(page.getByRole('link', { name: 'Hall 7', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Find your next property' })).toBeVisible()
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

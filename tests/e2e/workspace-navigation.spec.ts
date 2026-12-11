import { expect, test, type Page } from '@playwright/test'

async function signInFixture(page: Page, baseURL: string, role: 'ia' | 'customer' | 'admin' | 'director' | 'hod' | 'finance' | 'legal' | 'coo' | 'superAdmin' | 'projectOfficer') {
  const id = '00000000-0000-4000-8000-00000000010' + {
    ia:'1',customer:'2',admin:'3',director:'4',hod:'5',finance:'6',legal:'7',coo:'8',superAdmin:'9',projectOfficer:'0',
  }[role]
  const expires = Math.floor(Date.now() / 1000) + 3600
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const token = [encode({ alg:'HS256',typ:'JWT' }),encode({ sub:id,exp:expires,role:'authenticated' }),encode('local-fixture')].join('.')
  await page.context().addCookies([{
    name:'sb-127-auth-token',url:baseURL,value:'base64-' + encode({
      access_token:token,refresh_token:'local-fixture-refresh',token_type:'bearer',expires_at:expires,
      user:{ id,aud:'authenticated',role:'authenticated',email_confirmed_at:'2026-12-06T12:00:00Z' },
    }),
  }])
  return token
}

test('staff can collapse the sidebar and switch transaction views', async ({ page,baseURL },info) => {
  await signInFixture(page,baseURL!,'ia')
  await page.goto('/dashboard/marketing-sales')
  const sidebar = page.getByRole('navigation',{ name:'Workspace navigation' })
  await expect(page.getByRole('link',{ name:'Hall 7 home' })).toBeVisible()
  await expect(sidebar.getByRole('link',{ name:'Overview' })).toHaveAttribute('aria-current','page')
  await expect(sidebar.getByRole('link',{ name:'Internal memos' })).toBeVisible()
  await expect(page.getByRole('link',{ name:'TRX-2026-01' })).toBeVisible()
  await expect(sidebar.getByRole('link',{ name:'Overview' }).locator('span[aria-hidden="true"]')).toBeVisible()
  await page.screenshot({ path:info.outputPath('desktop-workspace.png') })
  await page.getByRole('button',{ name:'Collapse sidebar' }).click()
  await expect(page.getByRole('button',{ name:'Expand sidebar' })).toBeVisible()
  await expect(page.getByRole('complementary',{ name:'Sidebar' })).toHaveCSS('width','72px')
  await expect(sidebar.getByText('Internal memos',{ exact:true })).toBeHidden()
  await page.reload()
  await expect(page.getByRole('button',{ name:'Expand sidebar' })).toBeVisible()
  await page.getByRole('button',{ name:'Pipeline',exact:true }).click()
  await expect(page.getByRole('button',{ name:'Pipeline',exact:true })).toHaveAttribute('aria-pressed','true')
  await expect(page.getByRole('heading',{ name:'Offer letter' })).toBeVisible()
})

test('mobile navigation opens, dismisses and selects a destination', async ({ page,baseURL },info) => {
  await page.setViewportSize({ width:390,height:844 })
  await signInFixture(page,baseURL!,'ia')
  await page.goto('/profile')
  const toggle = page.getByRole('button',{ name:'Open navigation' })
  await toggle.click()
  const drawer = page.getByRole('dialog',{ name:'Workspace menu' })
  await expect(drawer.getByRole('button',{ name:'Close navigation' })).toBeFocused()
  await expect(page.locator('body')).toHaveCSS('overflow','hidden')
  await page.screenshot({ path:info.outputPath('mobile-navigation.png') })
  await page.keyboard.press('Escape')
  await expect(drawer).not.toBeVisible()
  await expect(page.locator('body')).not.toHaveCSS('overflow','hidden')
  await expect(toggle).toBeFocused()
  await toggle.click()
  await drawer.getByRole('link',{ name:'Internal memos' }).click()
  await expect(page).toHaveURL(/\/dashboard\/memos$/)
  await expect(drawer).not.toBeVisible()
})

test('the customer workspace is titled My Projects and shows property services', async ({ page,baseURL }) => {
  await signInFixture(page,baseURL!,'customer')
  await page.goto('/portal')
  await expect(page.getByRole('heading',{ name:'My Projects' })).toBeVisible()
  const sidebar = page.getByRole('navigation',{ name:'Workspace navigation' })
  await expect(sidebar.getByRole('link',{ name:'My Projects' })).toHaveAttribute('aria-current','page')
  await expect(sidebar.getByRole('link',{ name:'Book an inspection' })).toBeVisible()
  await expect(sidebar.getByRole('link',{ name:'Internal memos' })).toHaveCount(0)
})

test('Project Department updates a paid prospect stage and Admin sees it read-only', async ({ page,baseURL }) => {
  const recordId = '00000000-0000-4000-8000-000000000191'
  const stageId = '00000000-0000-4000-8000-000000000192'
  const nextStageId = '00000000-0000-4000-8000-000000000193'
  let currentStageId = stageId
  const hydrationWarnings:string[] = []
  page.on('console',message => {
    if (['warning','error'].includes(message.type()) && /hydration|mismatch|failed to resolve component/i.test(message.text())) {
      hydrationWarnings.push(message.text())
    }
  })
  await page.route(url => url.pathname === '/api/construction/paid-prospects',route => route.fulfill({ json:{
    total:1,page:1,records:[{
      id:recordId,current_milestone_id:currentStageId,property_type:'House',property_unit:'Unit 7',updated_at:'2026-12-10',
      customers:{full_name:'Amaka Obi'},client_accounts:{account_number:'H7-00000000010'},
      property_transactions:{reference_number:'TRX-PROJECT-001'},
      property_projects:{name:'Oak Court',location:'Ibadan'},
      milestones:[{id:stageId,name:'Foundation',sequence:1},{id:nextStageId,name:'Roofing',sequence:2}],
    }],
  } }))
  const stageUpdate = page.waitForRequest(request =>
    new URL(request.url()).pathname === '/api/construction/'+recordId+'/stage')
  await page.route(url => url.pathname === '/api/construction/'+recordId+'/stage',route => {
    currentStageId = route.request().postDataJSON().milestoneId
    return route.fulfill({ json:{ok:true} })
  })
  await signInFixture(page,baseURL!,'projectOfficer')
  await page.goto('/dashboard/construction')
  await expect(page.getByRole('heading',{ name:'Paid prospects' })).toBeVisible()
  await expect(page.getByRole('navigation',{ name:'Workspace navigation' }).getByRole('link',{ name:'Paid prospects' }))
    .toHaveAttribute('aria-current','page')
  await expect(page.getByText('Amaka Obi')).toBeVisible()
  await expect(page.getByText('Tracked properties',{ exact:true })).toHaveCount(0)
  await page.getByRole('combobox',{ name:'Current stage for Amaka Obi' }).selectOption(nextStageId)
  await page.getByRole('button',{ name:'Update stage' }).click()
  expect((await stageUpdate).method()).toBe('PUT')

  await page.route(url => url.pathname === '/api/construction',route => route.fulfill({ json:{
    total:1,page:1,metrics:{ total:1,active:1 },
    records:[{
      id:recordId,transaction_id:'00000000-0000-4000-8000-000000000194',project_id:'00000000-0000-4000-8000-000000000195',
      customer_id:'00000000-0000-4000-8000-000000000196',client_account_id:'00000000-0000-4000-8000-000000000197',
      advisor_id:'00000000-0000-4000-8000-000000000198',property_type:'House',property_unit:'Unit 7',
      current_milestone_id:currentStageId,tracking_type:'building',status:'in_progress',assigned_officer_id:null,
      commencement_date:'2026-12-01',expected_completion_date:'2027-12-01',overall_progress:20,
      created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-10T00:00:00Z',
      property_projects:{name:'Oak Court',location:'Ibadan'},
      client_accounts:{account_number:'H7-00000000010'},customers:{full_name:'Amaka Obi'},
      advisor:{first_name:'Ada',last_name:'Adesina'},assigned_officer:null,
      construction_milestones:[
        {id:stageId,name:'Foundation',sequence:1,status:'in_progress',progress:20,planned_completion:'2027-02-01'},
        {id:nextStageId,name:'Roofing',sequence:2,status:'upcoming',progress:0,planned_completion:'2027-04-01'},
      ],
    }],
  } }))
  await signInFixture(page,baseURL!,'admin')
  await page.goto('/dashboard/construction')
  const constructionRow = page.getByRole('row').filter({ hasText:'TRX-PROJECT-001' })
  await expect(constructionRow).toContainText('Roofing')
  await expect(constructionRow).not.toContainText('Foundation')
  await expect(page.getByRole('combobox',{ name:/Current stage/ })).toHaveCount(0)
  expect(hydrationWarnings).toEqual([])

  await signInFixture(page,baseURL!,'finance')
  await page.goto('/dashboard/construction')
  await expect(page.getByRole('heading',{ name:'Construction tracking' })).toBeVisible()
  await expect(page.getByRole('navigation',{ name:'Workspace navigation' }).getByRole('link',{ name:'Construction tracking' }))
    .toHaveAttribute('aria-current','page')
  await expect(page.getByText('TRX-PROJECT-001')).toBeVisible()
  await expect(page.getByText('Roofing')).toBeVisible()
  await expect(page.getByText('Amaka Obi')).toHaveCount(0)
  await expect(page.getByRole('combobox',{ name:/Current stage/ })).toHaveCount(0)
})

test('a client can find and preview their allocation map from My properties', async ({ page,baseURL,request }) => {
  const token = await signInFixture(page,baseURL!,'customer')
  const id = '00000000-0000-4000-8000-000000000111'
  const mapId = '00000000-0000-4000-8000-000000000180'
  await page.route('**/api/transactions/' + id, route => route.fulfill({ json:{
    sale:{ id, reference_number:'TRX-2026-01', stage:'client_account', standard_price:100000, final_price:100000 },
    allocationMap:{ id:mapId,plot:'Plot 20',street:'Cedar Avenue',version:2 },
    payments:[], documents:[], history:[], activity:[], verified:40000, balance:60000,
  } }))
  await page.goto('/portal')
  await expect(page.getByRole('row',{ name:/TRX-2026-02/ }).getByRole('link',{ name:'View allocation map' })).toHaveCount(0)
  await page.getByRole('row',{ name:/TRX-2026-01/ }).getByRole('link',{ name:'View allocation map' }).click()
  await expect(page).toHaveURL(/#client-project-map$/)
  const map = page.getByRole('region',{ name:'Allocation map' })
  await expect(map.getByText(/Plot 20.*Cedar Avenue/)).toBeVisible()
  await expect(map.getByRole('button',{ name:'Download allocation map' })).toBeVisible()
  const pdfResponse = page.waitForResponse(response => new URL(response.url()).searchParams.get('recordId') === mapId)
  await map.getByRole('button',{ name:'Preview allocation map' }).click()
  expect((await pdfResponse).headers()['content-type']).toContain('application/pdf')
  const preview = page.getByRole('dialog',{ name:'Allocation map preview' })
  await expect(preview).toBeVisible()
  await expect(preview.locator('iframe')).toHaveAttribute('src',/^blob:/)
  const unrelated = await request.get('/api/transactions/00000000-0000-4000-8000-000000000112/pdf', {
    headers:{ Authorization:'Bearer ' + token },
    params:{ kind:'allocation_map',recordId:mapId },
  })
  expect(unrelated.status()).toBe(404)
})

test('each department has shortcuts for its work and shortcuts open the matching records', async ({ page,baseURL }) => {
  const workspaces = [
    ['ia','marketing-sales','Register a prospect'],
    ['hod','marketing-sales','Review concessions'],
    ['admin','administration','Open client files'],
    ['director','management','Review concessions and counteroffers'],
    ['coo','management','Track investment documents'],
    ['finance','finance','Review payments'],
    ['superAdmin','marketing-sales','Manage users and roles'],
  ] as const
  const shortcuts = page.getByRole('region',{ name:'Quick actions' })
  for (const [role, section, action] of workspaces) {
    await signInFixture(page,baseURL!,role)
    await page.goto('/dashboard/' + section)
    await expect(shortcuts.getByText(action,{ exact:true })).toBeVisible()
    await expect(page.getByRole('navigation',{ name:'Workspace navigation' }).getByRole('link',{ name:'Construction tracking' }))
      .toBeVisible()
  }

  await signInFixture(page,baseURL!,'legal')
  await page.goto('/dashboard/legal')
  await expect(page.getByRole('heading',{ name:'Legal dashboard' })).toBeVisible()
  const legalWork = page.getByRole('region',{ name:'Available work' })
  await expect(legalWork.getByRole('link',{ name:'Internal memos' })).toBeVisible()
  await expect(page.getByRole('link',{ name:'Construction tracking' })).toBeVisible()
  await expect(page.getByText('Open investment documents',{ exact:true })).toHaveCount(0)
  await legalWork.getByRole('link',{ name:'Internal memos' }).click()
  await expect(page.getByRole('heading',{ name:'Internal memos' })).toBeVisible()

  await signInFixture(page,baseURL!,'finance')
  await page.setViewportSize({ width:390,height:844 })
  await page.goto('/dashboard/finance')
  const query = page.waitForRequest(request => new URL(request.url()).searchParams.get('stage') === 'payment')
  await shortcuts.getByRole('button',{ name:/Review payments/ }).click()
  await query
  await expect(page.getByText('Showing stage: Payment')).toBeVisible()
  await expect(page.getByRole('heading',{ name:/Transactions/ })).toBeFocused()
  await page.getByRole('button',{ name:'Clear filters' }).click()
  await expect(page.getByText('Showing stage: Payment')).toHaveCount(0)
})

test('Finance sees only payment-related client summaries, not prospect lists or stage browsing', async ({ page,baseURL,request }) => {
  const token = await signInFixture(page,baseURL!,'finance')
  await page.goto('/dashboard/finance')
  const transactions = page.getByRole('region',{ name:'Transactions' })
  const agreed = transactions.getByRole('row').filter({ hasText:'Tobi Lawal' })
  await expect(agreed).toContainText('₦85,000,000.00')
  await expect(agreed).toContainText('₦15,000,000.00')
  const prospect = transactions.getByRole('row').filter({ hasText:'Amaka Obi' })
  await expect(prospect).toHaveCount(0)
  await expect(page.getByRole('region',{ name:'Quick actions' }).getByText('View registered prospects',{ exact:true }))
    .toHaveCount(0)
  await expect(transactions.getByText('View sales by stage',{ exact:true })).toHaveCount(0)
  await expect(transactions.getByLabel('Stage')).toHaveCount(0)
  const prospectFilter = await request.get('/api/workspace?stage=prospect',{ headers:{ Authorization:'Bearer ' + token } })
  expect(prospectFilter.status()).toBe(403)
})

test('a workspace tab opens while its data request is still pending', async ({ page,baseURL }) => {
  await signInFixture(page,baseURL!,'ia')
  await page.goto('/profile')
  await expect(page.getByRole('heading',{ name:'My profile' })).toBeVisible()
  await page.getByRole('button',{ name:'Collapse sidebar' }).click()
  await expect(page.getByRole('button',{ name:'Expand sidebar' })).toBeVisible()

  const authCalls: string[] = []
  await page.route(url => ['/auth/v1/user','/rest/v1/profiles'].includes(url.pathname),async route => {
    authCalls.push(route.request().method() + ' ' + new URL(route.request().url()).pathname)
    await route.continue()
  })
  let releaseMemos!: () => void
  const memoResponse = new Promise<void>(resolve => { releaseMemos = resolve })
  await page.route(url => url.pathname === '/api/memos',async route => {
    await memoResponse
    await route.fulfill({ json:{ threads:[],hasNext:false } })
  })
  const pendingRequest = page.waitForRequest(request => new URL(request.url()).pathname === '/api/memos')
  await page.getByRole('link',{ name:'Internal memos' }).click()
  try {
    await pendingRequest
    await expect(page.getByRole('heading',{ name:'Internal memos' })).toBeVisible()
    await expect(page.getByText('Loading memos…')).toBeVisible()
    expect(authCalls).toEqual([])
  } finally {
    releaseMemos()
  }
  await expect(page.getByText('No memos yet.')).toBeVisible()
})

test('project prices group while typing and submit as an exact decimal', async ({ page,baseURL }) => {
  await signInFixture(page,baseURL!,'admin')
  await page.route(url => url.pathname === '/api/projects/manage',async route => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ json:{ ok:true } })
    }
    return route.fulfill({ json:{ projects:[],total:0 } })
  })
  const hydrated = page.waitForResponse(response => response.request().method() === 'GET'
    && new URL(response.url()).pathname === '/api/projects/manage')
  await page.goto('/dashboard/projects')
  await hydrated
  const price = page.getByLabel('Standard price (₦)')
  await price.pressSequentially('100000')
  await expect(price).toHaveValue('100,000')
  await page.getByLabel('Project name').fill('Test property')
  await expect(price).toHaveValue('100,000.00')
  await page.getByLabel('Location').fill('Abuja')
  await page.getByLabel('Category').fill('Residential')
  await price.fill('₦ 1,234,567.5')
  const submitted = page.waitForRequest(request => request.method() === 'POST'
    && new URL(request.url()).pathname === '/api/projects/manage')
  await page.getByRole('button',{ name:'Save project' }).click()
  expect((await submitted).postDataJSON()).toMatchObject({ standard_price:'1234567.50' })
  await expect(page.getByText('Project saved.')).toBeVisible()
})

test('the project API accepts imported IDs and shows which field failed validation', async ({ page,baseURL }) => {
  const token = await signInFixture(page,baseURL!,'admin')
  const headers = { Authorization:'Bearer ' + token,Accept:'application/json' }
  const data = {
    id:'1c072e99-98c9-d3d9-bb20-0a6d81ddf5d7',name:'The Cape',location:'Apo Saraji',category:'Residential',
    description:'Updated project description.',standard_price:'0.00',status:'upcoming',property_types:[],
  }
  const saved = await page.request.post('/api/projects/manage',{ headers,data })
  expect(saved.status()).toBe(200)
  expect(await saved.json()).toEqual({ ok:true,id:data.id })
  const invalid = await page.request.post('/api/projects/manage',{ headers,data:{ ...data,status:'active' } })
  expect(invalid.status()).toBe(400)
  expect(await invalid.json()).toMatchObject({ data:{ detail:'Standard price: An active project needs a price greater than zero.' } })
})

test('an IA saves a lead with property type, proposed price and source', async ({ page,baseURL }) => {
  await signInFixture(page,baseURL!,'ia')
  await page.goto('/profile')
  await page.route(url => url.pathname === '/api/projects/prospect-options',route => route.fulfill({ json:{ projects:[{
    id:'1c072e99-98c9-d3d9-bb20-0a6d81ddf5d7',name:'The Cape',location:'Apo Saraji',
    standard_price:80000,property_types:['Land','House'],company_code:'hall_7',status:'active',
  },{
    id:'00000000-0000-4000-8000-000000000177',name:'District 57 Estate',location:'Karsana East',
    standard_price:0,property_types:['Shops','Lands','Church'],company_code:'step_1',status:'upcoming',
  }] } }))
  await page.route('**/api/transactions/00000000-0000-4000-8000-000000000111',route => route.fulfill({ json:{
    sale:{ id:'00000000-0000-4000-8000-000000000111',advisor_id:'00000000-0000-4000-8000-000000000101',
      reference_number:'TRX-2026-01',stage:'prospect',standard_price:80000,final_price:null },
    identity:{ email:'prospect@example.com' },payments:[],documents:[],history:[],activity:[],verified:0,balance:null,
  } }))
  await page.getByRole('link',{ name:'Register a prospect',exact:true }).click()
  await page.getByLabel('Full name').fill('Prospect Example')
  await page.getByLabel('Phone',{ exact:true }).fill('08000000000')
  await page.getByLabel('Email').fill('prospect@example.com')
  const company = page.getByRole('combobox',{ name:'Company',exact:true })
  const project = page.getByRole('combobox',{ name:'Project',exact:true })
  await expect(project).toBeDisabled()
  await company.selectOption({ label:'Step 1 Projects Development Limited' })
  await expect(project.getByRole('option',{ name:'The Cape' })).toHaveCount(0)
  await project.selectOption({ label:'District 57 Estate at Karsana East' })
  await expect(page.getByRole('combobox',{ name:'Property type' }).getByRole('option')).toHaveText([
    'Choose a property type','Shops','Lands','Church',
  ])
  await expect(page.getByRole('button',{ name:'Save prospect' })).toBeDisabled()
  await company.selectOption({ label:'Hall 7 Real Estate Company' })
  await expect(project).toHaveValue('')
  await expect(project.getByRole('option',{ name:'District 57 Estate at Karsana East' })).toHaveCount(0)
  await project.selectOption({ label:'The Cape' })
  await page.getByRole('combobox',{ name:'Property type' }).selectOption({ label:'Land' })
  await expect(page.getByLabel('Quantity')).toHaveCount(0)
  await expect(page.getByLabel('Alternative phone')).toHaveCount(0)
  await expect(page.getByText('Company price · ₦80,000.00')).toBeVisible()
  await page.getByLabel("Client's proposed price (₦)").fill('70,000.00')
  await page.getByRole('combobox',{ name:'Lead source' }).selectOption('WhatsApp')
  const submitted = page.waitForRequest(request => request.method() === 'POST'
    && new URL(request.url()).pathname === '/api/prospects')
  await page.getByRole('button',{ name:'Save prospect' }).click()
  const lead = (await submitted).postDataJSON()
  expect(lead).toMatchObject({
    propertyType:'Land',proposedAmount:'70000.00',leadSource:'WhatsApp',email:'prospect@example.com',
  })
  expect(lead).not.toHaveProperty('quantity')
  expect(lead).not.toHaveProperty('altPhone')
  await expect(page.getByText('A portal setup link was sent to prospect@example.com.')).toBeVisible()
})

test('Administration sees unread prospects and older memos at the top of its workspace', async ({ page,baseURL }) => {
  await signInFixture(page,baseURL!,'admin')
  await page.setViewportSize({ width:1440, height:900 })
  await page.goto('/dashboard/administration')
  const registrations = page.getByRole('region',{ name:'Unread notifications' })
  await expect(registrations.getByText('TRX-2026-01')).toBeVisible()
  await expect(registrations.getByRole('link',{ name:'Open prospect' })).toHaveAttribute('href',/\/transactions\//)
  await expect(registrations.getByRole('link',{ name:'Open memo' })).toHaveAttribute('href',/\/dashboard\/memos\?thread=/)
  const actions = page.getByRole('region',{ name:'Quick actions' })
  const summary = page.getByRole('region',{ name:'Workspace summary' })
  const transactions = page.getByRole('region',{ name:'Transactions',exact:true })
  await expect(summary).toBeVisible()
  const desktopActions = (await actions.boundingBox())!
  const desktopSummary = (await summary.boundingBox())!
  expect(desktopSummary.x).toBeGreaterThan(desktopActions.x)
  expect(desktopSummary.y).toBeCloseTo(desktopActions.y,0)
  expect((await registrations.boundingBox())!.y).toBeLessThan(desktopActions.y)

  await page.setViewportSize({ width:390, height:844 })
  const mobileActions = (await actions.boundingBox())!
  const mobileSummary = (await summary.boundingBox())!
  expect(mobileSummary.x).toBeCloseTo(mobileActions.x,0)
  expect(mobileSummary.y).toBeGreaterThan(mobileActions.y)
  expect((await transactions.boundingBox())!.y).toBeGreaterThan(mobileSummary.y)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('Administration can find cross-company transactions by Client ID', async ({ page,baseURL,request }) => {
  await signInFixture(page,baseURL!,'admin')
  await page.goto('/dashboard/administration')
  await page.getByRole('link',{ name:/Find client by ID/ }).click()
  await page.getByLabel('Client ID').fill('h7-00000000001')
  await page.getByRole('button',{ name:'Find client' }).click()
  await expect(page.getByRole('heading',{ name:'Tobi Lawal · H7-00000000001' })).toBeVisible()
  await expect(page.getByRole('row',{ name:/TRX-2026-01 Hall7/ })).toBeVisible()
  await expect(page.getByRole('row',{ name:/TRX-2026-02 StepOne/ })).toBeVisible()
  const token = await signInFixture(page,baseURL!,'finance')
  const forbidden = await request.get('/api/client-folder?clientId=H7-00000000001',{
    headers:{ Authorization:'Bearer '+token },
  })
  expect(forbidden.status()).toBe(403)
})

test('stage history explains a return for corrections and identifies the department', async ({ page,baseURL }) => {
  await signInFixture(page,baseURL!,'admin')
  const id = '00000000-0000-4000-8000-000000000111'
  const timestamp = '2026-12-06T12:00:00Z'
  await page.route('**/api/transactions/' + id, route => route.fulfill({ json:{
    sale:{ id, reference_number:'TRX-2026-01', stage:'application', standard_price:100000, final_price:100000 },
    history:[{ id:'return-1', from_stage:'offer_letter', to_stage:'application', performed_by_role:'admin_officer', created_at:timestamp }],
    activity:[{ action:'application_return', user_role:'admin_officer', created_at:timestamp }],
    payments:[], documents:[], verified:0, balance:100000,
  } }))
  await page.goto('/transactions/' + id)
  const history = page.getByRole('region',{ name:'Stage history' })
  await expect(history.getByText('Application returned for corrections')).toBeVisible()
  await expect(history.getByText('Offer letter → Application')).toBeVisible()
  await expect(history.getByText('Administrative Officer')).toBeVisible()
  await expect(history.locator('time')).toHaveAttribute('datetime',timestamp)
})

test('only the client can fill and submit the application', async ({ page,baseURL }) => {
  const id = '00000000-0000-4000-8000-000000000111'
  await page.route('**/api/transactions/' + id,route => route.fulfill({ json:{
    sale:{ id,reference_number:'TRX-2026-01',stage:'application',standard_price:100000,final_price:85000,application_status:'draft',
      advisor_id:'00000000-0000-4000-8000-000000000101',property_projects:{ name:'Oak Court',location:'Abuja' } },
    application:{ id,status:'draft',full_name:'Tobi Lawal',email:'tobi@example.test',address:'' },
    payments:[],documents:[],history:[],activity:[],verified:0,balance:null,
  } }))
  await signInFixture(page,baseURL!,'ia')
  await page.goto('/transactions/' + id)
  await expect(page.getByRole('button',{ name:'Fill application for client' })).toHaveCount(0)
  await expect(page.getByRole('button',{ name:/Submit application and KYC/ })).toHaveCount(0)
  await expect(page.getByLabel('Residential address')).toHaveCount(0)

  await signInFixture(page,baseURL!,'customer')
  await page.goto('/transactions/' + id)
  await page.getByRole('button',{ name:/Submit application and KYC/ }).click()
  await expect(page.getByLabel('Residential address')).toBeEditable()
  await expect(page.getByLabel('Signature (full name)')).toBeEmpty()
  await page.getByRole('radio',{ name:'Download, sign and upload a copy' }).check()
  await expect(page.getByRole('button',{ name:'Save details and download application form' })).toBeVisible()
  await expect(page.getByLabel(/Signed application copy/)).toBeVisible()
  await page.getByRole('radio',{ name:'Type your full name' }).check()
  await expect(page.getByLabel('Signature (full name)')).toBeVisible()
})

test('a client can choose typed-name or signed-copy offer acceptance', async ({ page,baseURL }) => {
  const id = '00000000-0000-4000-8000-000000000111'
  const offerId = '00000000-0000-4000-8000-000000000181'
  await page.route('**/api/transactions/' + id,route => route.fulfill({ json:{
    sale:{ id,reference_number:'TRX-2026-01',stage:'offer_letter',standard_price:100000,final_price:85000,
      application_status:'reviewed',offer_status:'issued',agreement_status:null,
      property_projects:{ name:'Oak Court',location:'Abuja' } },
    identity:{ full_name:'Tobi Lawal',email:'tobi@example.test' },
    offer:{ id:offerId,status:'issued',issued_at:'2026-12-10T12:00:00Z',offer_reference:'H7-OFFER-1',version:1,
      customer_name:'Tobi Lawal',customer_address:'14 Cedar Avenue',project_name:'Oak Court',interested_unit:'Plot 20',
      agreed_price:85000,payment_arrangement:'Outright payment',terms:'',hasSignedCopy:false,acceptance_method:null,
      area_sqm:500,property_type:'Land',property_location:'Abuja',unit_count:null,payment_account:null },
    payments:[],documents:[],history:[],activity:[],verified:0,balance:85000,
  } }))
  await signInFixture(page,baseURL!,'customer')
  await page.goto('/transactions/' + id)
  await page.getByRole('button',{ name:/Sign and accept offer letter/ }).first().click()
  await expect(page.getByLabel('Full name to sign the offer')).toBeVisible()
  await page.getByRole('radio',{ name:'Download, sign and upload a copy' }).check()
  await expect(page.getByRole('button',{ name:'Download offer letter to sign' })).toBeVisible()
  await expect(page.getByLabel(/Signed offer copy/)).toBeVisible()
  await expect(page.getByRole('button',{ name:'Preview signed offer copy' })).toHaveCount(0)
})

test('the Director can counter, approve the agreed price, and hand off the application to the IA', async ({ page,baseURL }) => {
  const id = '00000000-0000-4000-8000-000000000111'
  let status = 'pending_director_approval'
  let message = ''
  let amount = 0
  let stage = 'concession'
  await page.route(url => url.pathname === '/api/concessions/' + id + '/action',async route => {
    const body = route.request().postDataJSON()
    if (body.action === 'director_counteroffer') {
      status = 'counteroffer_proposed'
      message = body.comment
      amount = Number(body.amount)
    } else {
      status = 'customer_accepted'
      stage = 'application'
    }
    await route.fulfill({ json:{ ok:true } })
  })
  await page.route(url => url.pathname === '/api/transactions/' + id,route => route.fulfill({ json:{
    sale:{ id,reference_number:'TRX-2026-01',stage,standard_price:100000,
      final_price:stage === 'application' ? amount : null,application_status:stage === 'application' ? 'draft' : null,
      property_projects:{ name:'Oak Court',location:'Abuja' } },
    identity:{ full_name:'Tobi Lawal',email:'tobi@example.test' },
    concession:{ status,approved_amount:null,proposed_amount:70000,
      ...(status === 'counteroffer_proposed' ? { counteroffer_amount:amount,counteroffer_message:message,
        counteroffer_token:'00000000-0000-4000-8000-000000000112' } : {}) },
    clientFile:null,payments:[],documents:[],history:[],activity:[],verified:0,balance:null,
  } }))
  await signInFixture(page,baseURL!,'director')
  status = 'submitted_to_hod'
  await page.goto('/transactions/' + id)
  await expect(page.getByText(/The HOD must forward this concession before you can send a counteroffer/)).toBeVisible()
  const approval = page.getByRole('button',{ name:'Approve price and move to application' })
  await expect(approval).toBeVisible()
  await expect(page.getByRole('button',{ name:'Counter concession',exact:true })).toHaveCount(0)
  status = 'pending_director_approval'
  await page.route(url => url.pathname === '/api/workspace',route => {
    const filtered = new URL(route.request().url()).searchParams.get('counteroffers') === 'true'
    return route.fulfill({ json:{
      transactions:filtered ? [{ id,reference_number:'TRX-2026-01',stage:'concession',
        standard_price:100000,created_at:'2026-12-06',concession_status:status,
        property_projects:{ name:'Oak Court' } }] : [],
      total:filtered ? 1 : 0, counts:{}, notifications:[],
    } })
  })
  await page.goto('/dashboard/management')
  await page.getByRole('button',{ name:'Find concessions to counter' }).click()
  await expect(page.getByRole('link',{ name:'Approve price',exact:true })).toBeVisible()
  await page.getByRole('link',{ name:'Counter concession',exact:true }).click()
  const counter = page.getByRole('button',{ name:'Counter concession',exact:true })
  const form = page.getByRole('form',{ name:'Counter concession' })
  await expect(form.getByLabel('Counteroffer amount (₦)')).toBeFocused()
  await form.getByRole('button',{ name:'Cancel' }).click()
  await expect(counter).toBeFocused()
  await counter.click()
  await form.getByLabel('Counteroffer amount (₦)').fill('85,000.00')
  await form.getByLabel('Message to the client').fill('Hall 7 can offer ₦85,000.')
  const sent = page.waitForRequest(request => request.method() === 'POST'
    && new URL(request.url()).pathname === '/api/concessions/' + id + '/action')
  page.once('dialog',dialog => dialog.accept())
  await form.getByRole('button',{ name:'Send counteroffer to client' }).click()
  expect((await sent).postDataJSON()).toMatchObject({ action:'director_counteroffer',amount:'85000.00' })
  await expect(page.getByText('Hall 7 can offer ₦85,000.')).toBeVisible()
  await expect(approval).toBeVisible()
  await expect(page.getByText('Price for approval')).toContainText('₦85,000.00')

  for (const role of ['hod','ia'] as const) {
    await signInFixture(page,baseURL!,role)
    await page.goto('/transactions/' + id)
    await expect(page.getByText('Hall 7 can offer ₦85,000.')).toBeVisible()
    await expect(counter).toHaveCount(0)
    await expect(approval).toHaveCount(0)
  }
  await signInFixture(page,baseURL!,'customer')
  await page.goto('/transactions/' + id)
  await expect(page.getByText('Hall 7 can offer ₦85,000.')).toBeVisible()
  const nextSteps = page.getByRole('group',{ name:'Choose your next step' })
  await nextSteps.getByRole('button',{ name:/Accept counteroffer/ }).click()
  await page.getByRole('button',{ name:'Choose a different action' }).click()
  await nextSteps.getByRole('button',{ name:/Decline counteroffer/ }).click()
  await signInFixture(page,baseURL!,'director')
  await page.goto('/transactions/' + id + '?action=approve')
  await expect(approval).toBeFocused()
  const approved = page.waitForRequest(request => request.method() === 'POST'
    && new URL(request.url()).pathname === '/api/concessions/' + id + '/action')
  page.once('dialog',dialog => dialog.accept())
  await approval.click()
  expect((await approved).postDataJSON()).toMatchObject({ action:'director_approve',amount:'85000',clientAgreed:true })
  await expect(page.getByText('Current stage')).toContainText('Application')
  await signInFixture(page,baseURL!,'ia')
  await page.goto('/transactions/' + id)
  await expect(page.getByRole('button',{ name:'Send application form',exact:true })).toBeVisible()
})

test('Finance sees only finance details until Administration approves full client access', async ({ page,baseURL,request }) => {
  const id = '00000000-0000-4000-8000-000000000111'
  const financeToken = await signInFixture(page,baseURL!,'finance')
  await page.route(url => url.pathname === '/api/transactions/' + id + '/pdf',route => route.fulfill({
    contentType:'application/pdf',body:Buffer.from('%PDF-1.4 test agreement preview'),
  }))
  await page.goto('/transactions/' + id)

  // Restricted view: financial details visible, non-financial client/investment details hidden
  await expect(page.getByRole('heading',{ name:'Client',exact:true })).toBeVisible()
  await expect(page.getByText('Tobi Lawal').first()).toBeVisible()
  await expect(page.getByText('Approved discount · ₦15,000,000.00')).toBeVisible()
  await expect(page.getByText('Verified payments · ₦45,000,000.00')).toBeVisible()
  await expect(page.getByText('Outstanding · ₦40,000,000.00')).toBeVisible()
  await expect(page.getByRole('heading',{ name:'Payment history' })).toBeVisible()
  await expect(page.getByRole('heading',{ name:'Sales agreement' })).toBeVisible()
  await expect(page.getByRole('button',{ name:'Preview sales agreement' })).toBeVisible()
  await expect(page.getByRole('button',{ name:'Download agreement PDF' })).toHaveCount(0)
  await expect(page.getByText('08011112222')).toHaveCount(0)
  await expect(page.getByText('tobi@example.test')).toHaveCount(0)
  await expect(page.getByText('Ada Adesina')).toHaveCount(0)
  await expect(page.getByText('Plot 20')).toHaveCount(0)
  await expect(page.getByText('Deed of Assignment')).toHaveCount(0)
  await expect(page.getByRole('button',{ name:'Preview offer letter' })).toHaveCount(0)
  await expect(page.getByText('14 Cedar Avenue')).toHaveCount(0)
  const agreementPdf = page.waitForRequest(request => new URL(request.url()).pathname === '/api/transactions/' + id + '/pdf')
  await page.getByRole('button',{ name:'Preview sales agreement' }).click()
  expect(new URL((await agreementPdf).url()).searchParams.get('kind')).toBe('agreement')
  const agreementPreview = page.getByRole('dialog',{ name:'Sales agreement preview' })
  await expect(agreementPreview).toBeVisible()
  await expect(agreementPreview.locator('iframe')).toHaveAttribute('src',/^blob:/)
  await agreementPreview.getByRole('button',{ name:'Close preview' }).click()

  // Restricted Finance is also blocked from non-finance document & PDF endpoints
  const blockedDoc = await request.get('/api/transactions/' + id + '/document?kind=investment&recordId=00000000-0000-4000-8000-000000000183',{
    headers:{ Authorization:'Bearer ' + financeToken },
  })
  expect(blockedDoc.status()).toBe(403)
  const blockedOffer = await request.get('/api/transactions/' + id + '/pdf?kind=offer&recordId=00000000-0000-4000-8000-000000000181',{
    headers:{ Authorization:'Bearer ' + financeToken },
  })
  expect(blockedOffer.status()).toBe(403)

  // Finance requests full client access
  await page.getByRole('button',{ name:'Request full client access' }).click()
  const requestForm = page.getByRole('form',{ name:'Request full client access' })
  await requestForm.getByLabel('Reason for requesting full client details').fill('Reconciling transfer against client unit and offer letter')
  await requestForm.getByRole('button',{ name:'Submit access request' }).click()
  await expect(page.getByText('Access request pending Administration approval')).toBeVisible()

  // Administration reviews and approves the request on the Administration dashboard
  await signInFixture(page,baseURL!,'admin')
  await page.goto('/dashboard/administration')
  const requestsPanel = page.getByRole('region',{ name:'Finance access requests' })
  await expect(requestsPanel.getByText('Sade Finance')).toBeVisible()
  await expect(requestsPanel.getByText('Reconciling transfer against client unit and offer letter')).toBeVisible()
  page.once('dialog',dialog => dialog.accept())
  await requestsPanel.getByRole('button',{ name:'Approve (24 hours)' }).click()
  await expect(requestsPanel.getByText('Full client access approved for 24 hours.')).toBeVisible()

  // Finance now sees full client and investment details
  await signInFixture(page,baseURL!,'finance')
  await page.goto('/transactions/' + id)
  await expect(page.getByText(/Full client access is active until/)).toBeVisible()
  await expect(page.getByRole('heading',{ name:'Client and advisor' })).toBeVisible()
  await expect(page.getByText('08011112222')).toBeVisible()
  await expect(page.getByText('Advisor · Ada Adesina')).toBeVisible()
  await expect(page.getByText('14 Cedar Avenue')).toBeVisible()
  await expect(page.getByRole('button',{ name:'Preview offer letter' })).toBeVisible()
  await expect(page.getByText('Deed of Assignment')).toBeVisible()
  await expect(page.getByText('Plot 20 · Cedar Avenue')).toBeVisible()
})

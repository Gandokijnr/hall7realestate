import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, test } from 'vitest'

const db = new PGlite()
const ids = Object.fromEntries(['customer','other','ia','another','hod','director','super_admin','finance_officer','admin_officer','legal_officer','coo','project_officer']
  .map((name, index) => [name, '00000000-abcd-4000-8000-' + String(index + 1).padStart(12, '0')]))
let sale: string
let project: string
let offer: string
let payment: string
const execute = async (role: string, sql: string, params: unknown[] = []) => {
  await db.exec('SET ROLE authenticated')
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [ids[role]])
    return await db.query(sql, params)
  } finally {
    await db.exec('RESET ROLE')
  }
}
const concession = (role: string, action: string, payload = {}) =>
  execute(role,'SELECT erp_concession($1,$2,$3)',[sale,action,payload])
const action = (role: string, command: string, payload = {}) =>
  execute(role,'SELECT erp_sales_action($1,$2,$3)',[sale,command,payload])

beforeAll(async () => {
  await db.exec(await readFile(new URL('./platform-fixture.sql',import.meta.url),'utf8'))
  const base = new URL('../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(base)).sort()) {
    if (file.endsWith('.sql')) {
      try {
        const sql = await readFile(new URL(file, base), 'utf8')
        if (file === '20261206001700_remove_prospect_quantity_and_alternative_phone.sql') {
          const truncated = sql.slice(0,sql.indexOf('  bucket :='))
          await expect(db.exec(truncated)).rejects.toThrow(/unterminated dollar-quoted string/i)
          const { rows } = await db.query(`
            SELECT column_name FROM information_schema.columns WHERE table_schema='public'
              AND ((table_name='prospects' AND column_name='quantity')
                OR (table_name='customers' AND column_name='alt_phone'))
          `)
          expect(rows).toHaveLength(2)
        }
        await db.exec(sql)
        if (['20261206001300_client_onboarding.sql','20261206001700_remove_prospect_quantity_and_alternative_phone.sql'].includes(file)) {
          await db.exec(sql)
        }
      } catch (error) {
        throw new Error('Migration ' + file + ': ' + (error instanceof Error ? error.message : error), { cause: error })
      }
    }
  }
  for (const [name,id] of Object.entries(ids)) {
    await db.query('INSERT INTO auth.users VALUES($1,$2,$3,now())',[id,name+'@test.invalid',{ first_name: name, system_role: 'director' }])
    const role = name === 'another' ? 'ia' : name === 'other' ? 'customer' : name
    if (role === 'customer') continue
    await db.query('UPDATE profiles SET system_role=$2 WHERE id=$1',[id,role])
    await db.query('DELETE FROM user_roles WHERE user_id=$1',[id])
    await db.query('INSERT INTO user_roles(user_id,role_id) SELECT $1,id FROM roles WHERE key=$2',[id,role])
  }
  await execute('super_admin','SELECT erp_set_supervisor($1,$2)',[ids.ia,ids.hod])
  const inserted = await db.query<{ id: string }>("INSERT INTO property_projects(name,location,category,standard_price) VALUES('Test development','Ibadan','Land',100) RETURNING id")
  project = inserted.rows[0]!.id
  const registered = await execute('ia','SELECT erp_register_prospect($1) AS result',[{
    projectId: project, fullName:'Customer Example', email:'customer@test.invalid', phone:'08011112222', interestedUnit:'Plot 20',areaSqm:500,
    propertyType:'Land',leadSource:'Referral',proposedAmount:'80.00',
  }])
  sale = (registered.rows[0] as { result: { transaction: { id: string } } }).result.transaction.id
}, 35000)

afterAll(async () => { await db.close() })

test('memo messages can attach only media uploaded by their sender', async () => {
  const path = ids.ia + '/00000000-0000-4000-8000-000000000001.webp'
  await db.query('INSERT INTO storage.objects(bucket_id,name) VALUES($1,$2)',['internal-memo-media',path])
  const sent = await execute('ia','SELECT erp_send_memo($1,$2,$3,$4,$5) AS id',[
    [ids.another,ids.finance_officer],null,'Shared picture','',[path],
  ])
  expect((sent.rows[0] as { id:string[] }).id).toHaveLength(2)
  const threads = (await db.query<{ id:string }>('SELECT id FROM memo_threads WHERE subject=$1 ORDER BY recipient_id',['Shared picture']))
    .rows.map(row => row.id)
  expect(threads).toHaveLength(2)
  expect((await db.query(`
    SELECT a.media_type,a.storage_path,m.body FROM memo_message_attachments a
    JOIN memo_messages m ON m.id=a.message_id JOIN memo_threads t ON t.id=m.thread_id
    WHERE t.id=ANY($1::uuid[])
  `,[threads])).rows).toHaveLength(2)
  expect((await execute('another','SELECT storage_path FROM memo_message_attachments')).rows)
    .toEqual([{ storage_path:path }])
  expect((await execute('finance_officer','SELECT storage_path FROM memo_message_attachments')).rows)
    .toEqual([{ storage_path:path }])
  expect((await execute('hod','SELECT storage_path FROM memo_message_attachments')).rows).toHaveLength(0)
  await expect(execute('hod','SELECT erp_send_memo($1,$2,$3,$4,$5)',[
    [ids.another],null,'Forged upload','',[path],
  ])).rejects.toThrow('Invalid memo attachment')
  await expect(execute('ia','SELECT erp_send_memo($1,$2,$3,$4,$5)',[
    [ids.another],null,'Empty message','',[],
  ])).rejects.toThrow('Invalid memo content')
  await db.query('DELETE FROM memo_message_attachments WHERE storage_path=$1',[path])
  for (const thread of threads) {
    await db.query('DELETE FROM memo_messages WHERE thread_id=$1',[thread])
    await db.query("DELETE FROM notifications WHERE entity='internal_memo' AND entity_id=$1",[thread])
    await db.query('DELETE FROM memo_threads WHERE id=$1',[thread])
  }
  await db.query('DELETE FROM storage.objects WHERE name=$1',[path])
})

test('client portal registration links a verified signup to the same prospect transaction', async () => {
  const payload = {
    projectId:project, fullName:'Portal Prospect', phone:'08057770999',
    email:'portal-prospect@test.invalid', propertyType:'Land', leadSource:'Call',
  }
  const registered = await execute('ia','SELECT erp_register_portal_prospect($1) AS result',[payload])
  const { result } = registered.rows[0] as { result: { prospect:{ id:string }; transaction:{ id:string }; portal:{ status:string; email:string } } }
  expect(result.portal).toMatchObject({ status:'invite',email:payload.email })
  expect((await execute('another','SELECT erp_prospect_portal_contact($1) AS result',[result.transaction.id])).rows)
    .toEqual([{ result:null }])
  ids.portalProspect = '00000000-abcd-4000-8000-000000000121'
  await db.query('INSERT INTO auth.users VALUES($1,$2,$3,now())',[ids.portalProspect,payload.email,{}])
  await execute('portalProspect','SELECT erp_link_customer()')
  expect((await execute('portalProspect','SELECT id FROM property_transactions WHERE id=$1',[result.transaction.id])).rows)
    .toEqual([{ id:result.transaction.id }])
  expect((await db.query('SELECT id FROM customers WHERE email=$1',[payload.email])).rows).toHaveLength(1)
  expect((await execute('ia','SELECT erp_prospect_portal_contact($1)->>\'status\' AS status',[result.transaction.id])).rows)
    .toEqual([{ status:'existing' }])
  await db.query('DELETE FROM property_transactions WHERE id=$1',[result.transaction.id])
  await db.query('DELETE FROM prospects WHERE id=$1',[result.prospect.id])
})

test('enforces ownership and rejects direct stage writes', async () => {
  expect((await execute('other','SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(0)
  expect((await execute('another','SELECT id FROM prospects')).rows).toHaveLength(0)
  expect((await execute('customer','SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(1)
  await expect(execute('customer',"UPDATE profiles SET system_role='director' WHERE id=auth.uid()")).rejects.toThrow()
  await expect(execute('super_admin','SELECT erp_assign_role($1,$2)',[ids.super_admin,'director'])).rejects.toThrow()
  await expect(execute('ia',"UPDATE property_transactions SET stage='completed' WHERE id=$1",[sale])).rejects.toThrow()
  await expect(execute('customer','SELECT proposed_amount FROM property_transactions WHERE id=$1',[sale])).rejects.toThrow()
  await expect(action('legal_officer','investment_issue')).rejects.toThrow()
})

test('only the IA registers a lead; Finance cannot see transaction details before payment', async () => {
  await expect(execute('admin_officer','SELECT erp_register_prospect($1)',[{}])).rejects.toThrow()
  for (const viewer of ['ia','hod','admin_officer','director']) {
    expect((await execute(viewer,'SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(1)
  }
  expect((await execute('finance_officer','SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(0)
  await expect(execute('finance_officer','SELECT erp_request_finance_client_access($1,$2)',[
    sale,'Requesting details before payment',
  ])).rejects.toThrow('Payment evidence is required')
  const { rows } = await db.query('SELECT user_id FROM notifications WHERE entity_id=$1 AND title=$2',[sale,'New prospect registered'])
  expect(rows).toEqual(expect.arrayContaining(['hod','admin_officer','director'].map(role => ({ user_id:ids[role] }))))
  expect(rows).not.toContainEqual({ user_id:ids.another })
})

test('keeps a prospect and sale with the registering IA', async () => {
  const result = await db.query<{ prospect_id:string; advisor_id:string }>(
    'SELECT prospect_id,advisor_id FROM property_transactions WHERE id=$1',[sale],
  )
  const saved = result.rows[0]!
  expect(saved.advisor_id).toBe(ids.ia)
  await expect(db.query('UPDATE prospects SET advisor_id=$2 WHERE id=$1',[saved.prospect_id,ids.another]))
    .rejects.toThrow('The registering advisor cannot be changed')
  await expect(db.query('UPDATE property_transactions SET advisor_id=$2 WHERE id=$1',[sale,ids.another]))
    .rejects.toThrow('The registering advisor cannot be changed')
  await expect(execute('another','SELECT erp_concession($1,$2,$3)',[sale,'submit',{ amount:80,reason:'Customer request' }]))
    .rejects.toThrow('Concession access denied')
  const registered = await execute('another','SELECT erp_register_prospect($1) AS result',[{
    projectId:project,fullName:'Independent Example',email:'independent@test.invalid',phone:'08011112345',
    interestedUnit:'Plot 57',advisorId:ids.ia,propertyType:'Land',leadSource:'Call',
    quantity:12,altPhone:'08011119999',
  }])
  const otherSale = (registered.rows[0] as { result:{ transaction:{ id:string }; prospect:{ id:string } } }).result
  expect((await execute('another','SELECT advisor_id,standard_price FROM property_transactions WHERE id=$1',[otherSale.transaction.id])).rows)
    .toEqual([{ advisor_id:ids.another,standard_price:'100.00' }])
  expect((await execute('ia','SELECT id FROM property_transactions WHERE id=$1',[otherSale.transaction.id])).rows).toHaveLength(0)
  await expect(db.query('UPDATE property_transactions SET prospect_id=$2 WHERE id=$1',[sale,otherSale.prospect.id]))
    .rejects.toThrow()
})

test('quantity and alternative phone columns are no longer in the lead registry', async () => {
  const { rows } = await db.query(`
    SELECT column_name FROM information_schema.columns WHERE table_schema='public'
      AND ((table_name='prospects' AND column_name='quantity')
        OR (table_name='customers' AND column_name='alt_phone'))
  `)
  expect(rows).toHaveLength(0)
})

test('Director can approve and publish an upcoming project', async () => {
  const result = await db.query<{ id:string }>(`
    INSERT INTO property_projects(name,location,category,standard_price,status)
    VALUES ('Upcoming development','Ibadan','Land',100,'upcoming') RETURNING id
  `)
  const id = result.rows[0]!.id
  await expect(execute('ia','SELECT erp_approve_project($1)',[id])).rejects.toThrow()
  await execute('director','SELECT erp_approve_project($1)',[id])
  expect((await db.query('SELECT status FROM property_projects WHERE id=$1',[id])).rows).toEqual([{ status:'active' }])
})

test('restricts profile roles to seeded choices and synchronizes role changes', async () => {
  await db.query("SELECT set_config('request.jwt.claim.sub','',false)")
  await expect(db.query('UPDATE profiles SET system_role=$2 WHERE id=$1',[ids.other,'unknown_role'])).rejects.toThrow()
  await db.query('UPDATE profiles SET system_role=$2 WHERE id=$1',[ids.other,'coo'])
  const membership = () => db.query('SELECT r.key FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1',[ids.other])
  expect((await membership()).rows).toEqual([{ key:'coo' }])
  await execute('super_admin','SELECT erp_assign_role($1,$2)',[ids.other,'customer'])
  expect((await membership()).rows).toEqual([{ key:'customer' }])
  const { rows } = await db.query("SELECT user_role FROM audit_logs WHERE entity_id=$1 AND action='assign_role'",[ids.other])
  expect(rows).toEqual(expect.arrayContaining([{ user_role:'database_operator' },{ user_role:'super_admin' }]))
})

test('assigned inspections are independent of sale stage and customer-visible', async () => {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0,10)
  const result = await db.query<{ id:string }>(
    'SELECT erp_public_interest($1,$2,$3,$4,$5,$6,$7,$8) AS id',
    ['inspection',project,'Customer Example','08011112222','Inspection request',tomorrow,'13:30',ids.customer],
  )
  const id = result.rows[0]!.id
  for (const role of ['ia','hod','director'] as const) {
    expect((await execute(role,'SELECT status FROM inspection_bookings WHERE id=$1',[id])).rows).toEqual([{ status:'requested' }])
    expect((await execute(role,"SELECT entity_id FROM notifications WHERE title='Inspection requested' AND entity_id=$1",[id])).rows)
      .toEqual([{ entity_id:id }])
  }
  await execute('ia','SELECT erp_manage_intake($1,$2,$3,$4)',[id,'inspection','confirmed',null])
  expect((await execute('coo','SELECT status FROM inspection_bookings WHERE id=$1',[id])).rows).toEqual([{ status:'confirmed' }])
  expect((await execute('admin_officer',"SELECT entity_id FROM notifications WHERE title='Inspection updated' AND entity_id=$1",[id])).rows)
    .toEqual([{ entity_id:id }])
  expect((await execute('customer','SELECT status FROM inspection_bookings WHERE id=$1',[id])).rows).toEqual([{ status:'confirmed' }])
  expect((await execute('other','SELECT status FROM inspection_bookings WHERE id=$1',[id])).rows).toHaveLength(0)
})

test('only the Director approves or sends counteroffers and the client replies to the current version', async () => {
  await concession('ia','submit',{ amount:'80.00',reason:'Customer proposal' })
  expect((await db.query("SELECT user_id FROM notifications WHERE entity='concession' AND body LIKE '%submitted to hod'")).rows)
    .toContainEqual({ user_id:ids.admin_officer })
  await concession('hod','hod_forward')
  expect((await db.query("SELECT user_id FROM notifications WHERE entity='concession' AND body LIKE '%pending director approval'")).rows)
    .toEqual(expect.arrayContaining([{ user_id:ids.coo },{ user_id:ids.admin_officer }]))
  for (const role of ['hod','coo','admin_officer','ia','super_admin']) {
    await expect(concession(role,'director_approve')).rejects.toThrow()
    await expect(concession(role,'director_counteroffer',{ amount:88 })).rejects.toThrow()
  }
  await concession('director','director_counteroffer',{ amount:88 })
  const oldToken = (await db.query<{ counteroffer_token:string }>(
    'SELECT counteroffer_token FROM concession_requests WHERE transaction_id=$1',[sale],
  )).rows[0]!.counteroffer_token
  await concession('customer','customer_counteroffer_decline',{ recordId:oldToken })
  expect((await db.query('SELECT concession_status,final_price FROM property_transactions WHERE id=$1',[sale])).rows)
    .toEqual([{ concession_status:'returned_for_clarification',final_price:null }])
  await concession('ia','resubmit',{ amount:80,reason:'Client requested a revised counteroffer' })
  await concession('hod','hod_forward')
  await concession('director','director_counteroffer',{ amount:90,comment:'Hall 7 can offer the property at this price.' })
  const current = (await db.query<{ counteroffer_token:string }>(
    'SELECT counteroffer_token FROM concession_requests WHERE transaction_id=$1',[sale],
  )).rows[0]!.counteroffer_token
  expect((await db.query("SELECT user_id FROM notifications WHERE entity='concession' AND body LIKE '%counteroffer proposed'")).rows)
    .toEqual(expect.arrayContaining([{ user_id:ids.ia },{ user_id:ids.hod },{ user_id:ids.customer }]))
  await expect(concession('director','director_approve',{ amount:88 })).rejects.toThrow('The price has changed')
  await expect(concession('customer','customer_counteroffer_accept',{ recordId:oldToken })).rejects.toThrow('has changed')
  await expect(concession('other','customer_counteroffer_accept',{ recordId:current })).rejects.toThrow()
  await concession('customer','customer_counteroffer_accept',{ recordId:current })
  expect((await db.query('SELECT stage,final_price FROM property_transactions WHERE id=$1',[sale])).rows)
    .toEqual([{ stage:'concession',final_price:null }])
  await concession('director','director_approve')
  await concession('director','director_approve')
  const approvals = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM concession_approvals WHERE decision='approved'")
  expect(approvals.rows[0]?.count).toBe(1)
  const result = await db.query<{ stage:string; final_price:string }>('SELECT stage,final_price FROM property_transactions WHERE id=$1',[sale])
  expect(result.rows[0]).toEqual({ stage:'application', final_price:'90.00' })
})

test('the same concession stays open through revised offers and approval only advances an accepted price', async () => {
  const registered = await execute('ia','SELECT erp_register_portal_prospect($1) AS result',[{
    projectId:project, fullName:'Customer Example', email:'customer@test.invalid', phone:'08011112222',
    propertyType:'Land', leadSource:'Call',
  }])
  const target = (registered.rows[0] as { result:{ transaction:{ id:string } } }).result.transaction.id
  const change = (role:string, command:string, payload = {}) =>
    execute(role,'SELECT erp_concession($1,$2,$3) AS id',[target,command,payload])
  const state = async () => (await db.query('SELECT stage,concession_status,final_price FROM property_transactions WHERE id=$1',[target])).rows[0]
  const initial = await change('ia','submit',{ amount:80,reason:'First proposal from the client' })
  await change('director','director_approve',{ amount:80 })
  expect(await state()).toMatchObject({ stage:'concession',concession_status:'awaiting_customer_acceptance',final_price:null })
  await change('customer','customer_decline')
  expect(await state()).toMatchObject({ stage:'concession',concession_status:'returned_for_clarification',final_price:null })
  await expect(execute('customer','SELECT erp_sales_action($1,$2,$3)',[target,'accept_standard',{}])).rejects.toThrow()
  expect((await change('ia','resubmit',{ amount:81,reason:'Revised after the client declined' })).rows).toEqual(initial.rows)
  await change('hod','hod_forward')
  await change('director','director_counteroffer',{ amount:90 })
  const old = await db.query<{ counteroffer_token:string }>(
    'SELECT counteroffer_token FROM concession_requests WHERE transaction_id=$1',[target],
  )
  expect((await change('ia','resubmit',{ amount:82,reason:'New proposal received by the advisor' })).rows).toEqual(initial.rows)
  await expect(change('customer','customer_counteroffer_accept',{ recordId:old.rows[0]!.counteroffer_token })).rejects.toThrow()
  await change('hod','hod_forward')
  await change('director','director_reject')
  expect(await state()).toMatchObject({ stage:'concession',concession_status:'returned_for_clarification',final_price:null })
  await change('ia','resubmit',{ amount:83,reason:'Client can increase their offer again' })
  await change('hod','hod_forward')
  await change('director','director_counteroffer',{ amount:85 })
  await change('director','director_approve',{ amount:85 })
  expect(await state()).toMatchObject({ stage:'concession',concession_status:'awaiting_customer_acceptance',final_price:null })
  await expect(change('customer','customer_accept',{ amount:80 })).rejects.toThrow('The approved price has changed')
  await expect(change('ia','director_approve',{ amount:85,clientAgreed:true })).rejects.toThrow()
  await expect(change('director','director_approve',{ amount:83,clientAgreed:true })).rejects.toThrow('The price has changed')
  await change('director','director_approve',{ amount:85,clientAgreed:true })
  await change('director','director_approve',{ amount:85,clientAgreed:true })
  expect(await state()).toMatchObject({ stage:'application',concession_status:'customer_accepted',final_price:'85.00' })
  await execute('ia','SELECT erp_sales_action($1,$2,$3)',[target,'application_open',{}])
  expect((await db.query('SELECT email,agreed_price FROM application_forms WHERE transaction_id=$1',[target])).rows)
    .toEqual([{ email:'customer@test.invalid',agreed_price:'85.00' }])
  expect((await execute('customer','SELECT id FROM property_transactions WHERE id=$1',[target])).rows)
    .toEqual([{ id:target }])
})

test('only the customer can complete and submit the application after the Director opens the stage', async () => {
  const { rows } = await execute('ia','SELECT erp_register_portal_prospect($1) AS result',[{
    projectId:project, fullName:'Customer Example', email:'customer@test.invalid', phone:'08011112222',
    propertyType:'Land', leadSource:'Call',
  }])
  const target = (rows[0] as { result:{ transaction:{ id:string } } }).result.transaction.id
  await execute('ia','SELECT erp_concession($1,$2,$3)',[target,'submit',{ amount:82,reason:'Client agreed on the phone' }])
  await execute('director','SELECT erp_concession($1,$2,$3)',[target,'director_approve',{ amount:82,clientAgreed:true }])
  expect((await execute('customer','SELECT stage,final_price FROM property_transactions WHERE id=$1',[target])).rows)
    .toEqual([{ stage:'application',final_price:'82.00' }])
  await execute('ia','SELECT erp_sales_action($1,$2,$3)',[target,'application_open',{}])
  const details = { address:'Abuja',idType:'National ID card',idNumber:'TEST',kinName:'Example Contact',
    kinPhone:'08011112222',kinRelationship:'Sibling',arrangement:'6 months' }
  const passportPath = target+'/'+ids.customer+'/photo.jpg'
  await db.query("INSERT INTO storage.objects VALUES('application-documents',$1)",[passportPath])
  await expect(execute('ia','SELECT erp_save_application_draft($1,$2)',[target,details])).rejects.toThrow(/permission denied/)
  await expect(execute('ia','UPDATE application_forms SET address=$1 WHERE transaction_id=$2',['Advisor-entered address',target]))
    .rejects.toThrow(/permission denied/)
  await expect(execute('ia','SELECT erp_save_application_kyc($1,$2,$3)',[
    target,'application_save_draft',{ applicationDraft:details,kyc:{ nationality:'Nigerian' } },
  ])).rejects.toThrow('Only the client can complete and submit the application')
  expect((await db.query('SELECT address,status,signature_name FROM application_forms WHERE transaction_id=$1',[target])).rows)
    .toEqual([{ address:null,status:'draft',signature_name:null }])
  await expect(execute('ia','SELECT erp_save_client_application_draft($1,$2)',[target,{ application:details }]))
    .rejects.toThrow('Only the client can complete the application')
  await execute('customer','SELECT erp_save_client_application_draft($1,$2)',[target,{ application:details }])
  expect((await db.query('SELECT address,id_type,status FROM application_forms WHERE transaction_id=$1',[target])).rows)
    .toEqual([{ address:'Abuja',id_type:'National ID card',status:'draft' }])
  await execute('customer','SELECT erp_save_application_kyc($1,$2,$3)',[target,'application_submit',{
    application:{ ...details,declaration:true,signature:'Customer Example',signatureMethod:'typed_name' },passportPath,kyc:{ nationality:'Nigerian' },
  }])
  expect((await db.query('SELECT status,submitted_by FROM application_forms WHERE transaction_id=$1',[target])).rows)
    .toEqual([{ status:'submitted',submitted_by:ids.customer }])
})

test('an IA cannot submit application details, while the customer can submit and the IA can issue an approved offer', async () => {
  const registered = await execute('ia','SELECT erp_register_portal_prospect($1) AS result',[{
    projectId:project, fullName:'Customer Example', email:'customer@test.invalid', phone:'08011112222',
    propertyType:'Land', leadSource:'Call',
  }])
  const target = (registered.rows[0] as { result:{ transaction:{ id:string } } }).result.transaction.id
  const salesAction = (role:string,command:string,payload = {}) =>
    execute(role,'SELECT erp_sales_action($1,$2,$3)',[target,command,payload])
  await salesAction('ia','record_standard_acceptance',{ comment:'Accepted the company price in person.' })
  await salesAction('ia','application_open')
  const passportPath = target+'/'+ids.customer+'/photo.jpg'
  await db.query("INSERT INTO storage.objects VALUES('application-documents',$1)",[passportPath])
  const application = { address:'Abuja',idType:'National ID card',idNumber:'SAMPLE',kinName:'Example Contact',
    kinPhone:'08011112222',kinRelationship:'Sibling',arrangement:'Outright payment',signature:'Customer Example',
    signatureMethod:'typed_name',declaration:true }
  await expect(salesAction('ia','kyc_record',{ application,passportPath }))
    .rejects.toThrow('Only the client can complete and submit the application')
  await expect(salesAction('ia','application_submit',{ application,passportPath }))
    .rejects.toThrow('Only the customer can perform this action')
  await execute('customer','SELECT erp_save_application_kyc($1,$2,$3)',[target,'application_submit',{
    application,passportPath,kyc:{},
  }])
  await salesAction('admin_officer','application_review')
  expect((await execute('ia','SELECT stage,application_status FROM property_transactions WHERE id=$1',[target])).rows)
    .toEqual([{ stage:'offer_letter',application_status:'reviewed' }])
  expect((await db.query('SELECT advisor_signed_copy FROM application_forms WHERE transaction_id=$1',[target])).rows)
    .toEqual([{ advisor_signed_copy:false }])
  await expect(salesAction('ia','offer_issue',{ terms:'Sample offer terms' })).rejects.toThrow('Set the company payment account')
  await execute('super_admin','SELECT erp_set_offer_bank($1,$2,$3)',['Example Bank','Hall 7','0012345678'])
  try {
    await salesAction('ia','offer_issue')
    const issued = await db.query<{ id:string; status:string; offer_reference:string }>(
      'SELECT id,status,offer_reference FROM offer_letters WHERE transaction_id=$1',[target])
    const letter = issued.rows[0]!
    expect(letter.status).toBe('issued')
    expect(letter.offer_reference).toMatch(/^H7\/ADMS\/ADM\/OFFER\/\d{2}\/\d{4}\/\d+$/)
    await salesAction('customer','offer_decline',{ recordId:letter.id })
    await salesAction('ia','offer_reissue',{ terms:'Revised terms' })
    const versions = (await db.query<{ id:string; version:number; status:string }>(
      'SELECT id,version,status FROM offer_letters WHERE transaction_id=$1 ORDER BY version',[target])).rows
    expect(versions).toMatchObject([{ id:letter.id,version:1,status:'customer_declined' },{ version:2,status:'issued' }])
    const revised = versions[1]!
    await expect(salesAction('customer','offer_accept',{ recordId:letter.id,signerName:'Customer Example' })).rejects.toThrow('No matching issued offer')
    await expect(salesAction('customer','offer_accept',{ recordId:revised.id })).rejects.toThrow('Enter your full name')
    await salesAction('customer','offer_accept',{ recordId:revised.id,signerName:'Customer Example' })
    expect((await db.query('SELECT signer_name,status FROM offer_letters WHERE id=$1',[revised.id])).rows)
      .toEqual([{ signer_name:'Customer Example',status:'customer_accepted' }])
    expect((await execute('customer','SELECT stage FROM property_transactions WHERE id=$1',[target])).rows)
      .toEqual([{ stage:'payment' }])
  } finally {
    await db.query("DELETE FROM system_settings WHERE key='offer_bank_account'")
  }
})

test('an application submitted by the customer enables offer issuance and verified payment activates the client account', async () => {
  await concession('ia','submit',{ amount:85,reason:'Revised proposal before issue' })
  await concession('hod','hod_forward')
  await expect(concession('coo','coo_approve')).rejects.toThrow()
  await concession('director','director_approve')
  await action('ia','record_approved_price_acceptance',{ comment:'Accepted in person at the office.' })
  await expect(action('admin_officer','client_file_open')).rejects.toThrow('A verified payment receipt is required')
  await expect(action('ia','offer_issue',{ terms:'Test terms' })).rejects.toThrow()
  await expect(action('ia','application_open',{ clientEmail:'someone-else@example.test' })).rejects.toThrow()
  await action('ia','application_open')
  expect((await db.query('SELECT agreed_price,status FROM application_forms WHERE transaction_id=$1',[sale])).rows)
    .toEqual([{ agreed_price:'85.00',status:'draft' }])
  const draft = { address:'Ibadan', idType:'Passport', idNumber:'TEST', kinName:'Test Person',
    kinPhone:'08033334444', kinRelationship:'Sibling', arrangement:'' }
  for (const role of ['another','customer','admin_officer','ia']) {
    await expect(execute(role,'SELECT erp_save_application_draft($1,$2)',[sale,draft])).rejects.toThrow()
  }
  const kyc = { dateOfBirth:'1990-01-01', nationality:'Nigerian', occupation:'Engineer', city:'Ibadan' }
  await expect(execute('ia','SELECT erp_save_application_kyc($1,$2,$3)',
    [sale,'application_save_draft',{ applicationDraft:{ ...draft,idNumber:'' },kyc }]))
    .rejects.toThrow('Only the client can complete and submit the application')
  expect((await db.query(
    'SELECT address,id_number,declaration_accepted,signature_name,status FROM application_forms WHERE transaction_id=$1',[sale])).rows)
    .toEqual([{ address:null,id_number:null,declaration_accepted:false,signature_name:null,status:'draft' }])
  expect((await db.query('SELECT kyc_details FROM application_forms WHERE transaction_id=$1',[sale])).rows)
    .toEqual([{ kyc_details:{} }])
  const application = { address:'Ibadan',idType:'Passport',idNumber:'TEST',kinName:'Test Person',kinPhone:'08033334444',
    kinRelationship:'Sibling',signatureMethod:'signed_copy',declaration:true }
  await expect(action('customer','application_submit',{ application })).rejects.toThrow('Attach a passport photograph')
  const kycPath = sale+'/'+ids.customer+'/kyc.pdf'
  const passportPath = sale+'/'+ids.customer+'/passport.webp'
  await db.query("INSERT INTO storage.objects VALUES('application-documents',$1),('application-documents',$2)",[kycPath,passportPath])
  await expect(execute('customer','SELECT erp_save_application_kyc($1,$2,$3)',[sale,'application_submit',{
    application,path:kycPath,passportPath:kycPath,kyc,
  }])).rejects.toThrow('Choose a JPG, PNG or WebP passport photograph')
  await execute('customer','SELECT erp_save_application_kyc($1,$2,$3)',[sale,'application_submit',{
    application,path:kycPath,passportPath,kyc,
  }])
  expect((await db.query('SELECT signature_name,signature_method,supporting_path FROM application_forms WHERE transaction_id=$1',[sale])).rows)
    .toEqual([{ signature_name:null,signature_method:'signed_copy',supporting_path:kycPath }])
  await expect(action('ia','kyc_record',{ application,passportPath }))
    .rejects.toThrow('Only the client can complete and submit the application')
  expect((await execute('ia','SELECT stage FROM property_transactions WHERE id=$1',[sale])).rows)
    .toEqual([{ stage:'offer_letter' }])
  await expect(action('admin_officer','offer_issue',{ terms:'Test terms' })).rejects.toThrow()
  await expect(action('ia','offer_issue',{ terms:'Test terms' })).rejects.toThrow('Set the company payment account')
  await execute('super_admin','SELECT erp_set_offer_bank($1,$2,$3)',['Example Bank','Hall 7','0012345678'])
  await action('ia','offer_issue',{ terms:'Test terms' })
  const issued = (await db.query<{ id:string; offer_reference:string; area_sqm:string; unit_count:number | null; payment_account:{ account_number:string } }>(
    'SELECT id,offer_reference,area_sqm,unit_count,payment_account FROM offer_letters WHERE transaction_id=$1',[sale],
  )).rows[0]!
  expect(issued.area_sqm).toBe('500.00')
  expect(issued.unit_count).toBeNull()
  expect(issued.payment_account.account_number).toBe('0012345678')
  offer = issued.id
  await expect(action('ia','offer_record_signature',{ recordId:offer })).rejects.toThrow()
  const signedCopy = sale+'/'+ids.customer+'/signed.pdf'
  await db.query("INSERT INTO storage.objects VALUES('signed-offer-letters',$1)",[signedCopy])
  await expect(action('ia','offer_record_signature',{ recordId:offer,path:signedCopy })).rejects.toThrow('Only the customer can perform this action')
  await action('customer','offer_record_signature',{ recordId:offer,path:signedCopy })
  expect((await db.query('SELECT acceptance_method,signed_offer_path,status FROM offer_letters WHERE id=$1',[offer])).rows)
    .toEqual([{ acceptance_method:'signed_copy',signed_offer_path:signedCopy,status:'customer_accepted' }])
  const path = sale+'/'+ids.customer+'/evidence.webp'
  await db.query("INSERT INTO storage.objects VALUES('payment-evidence',$1)",[path])
  await action('customer','payment_submit',{ path, amount:'30.00', paymentType:'installment' })
  expect((await execute('finance_officer','SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(1)
  const rejected = (await db.query<{ id:string }>('SELECT id FROM payments WHERE evidence_path=$1',[path])).rows[0]!.id
  await expect(action('ia','payment_reject',{ recordId:rejected,comment:'Wrong transfer reference' })).rejects.toThrow()
  await expect(action('finance_officer','payment_reject',{ recordId:rejected })).rejects.toThrow('Enter a reason')
  await action('finance_officer','payment_reject',{ recordId:rejected,comment:'Wrong transfer reference' })
  await expect(action('finance_officer','payment_verify',{ recordId:rejected })).rejects.toThrow('pending payment')
  expect((await db.query('SELECT status,verification_remarks FROM payments WHERE id=$1',[rejected])).rows)
    .toEqual([{ status:'rejected',verification_remarks:'Wrong transfer reference' }])
  expect((await db.query('SELECT id FROM payment_receipts WHERE payment_id=$1',[rejected])).rows).toHaveLength(0)
  expect((await db.query("SELECT user_id FROM notifications WHERE entity_id=$1 AND title='Payment evidence rejected'",[sale])).rows)
    .toEqual(expect.arrayContaining([{ user_id:ids.customer },{ user_id:ids.ia },{ user_id:ids.admin_officer }]))
  expect((await execute('finance_officer','SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(0)
  await action('customer','payment_submit',{ path, amount:'40.00', paymentType:'installment' })
  payment = (await db.query<{ id:string }>("SELECT id FROM payments WHERE transaction_id=$1 AND status='pending'",[sale])).rows[0]!.id
  expect((await execute('finance_officer','SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(1)
  await expect(action('ia','payment_verify',{ recordId:payment })).rejects.toThrow()
  await action('finance_officer','payment_verify',{ recordId:payment })
  await action('finance_officer','payment_verify',{ recordId:payment })
  expect((await execute('finance_officer','SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(1)
  expect((await execute('finance_officer','SELECT id FROM customers WHERE id=$1',[ids.customer])).rows).toHaveLength(0)
  expect((await db.query(`SELECT c.status,c.tracking_type,a.account_number
    FROM construction_records c JOIN client_accounts a ON a.id=c.client_account_id
    WHERE c.transaction_id=$1`,[sale])).rows).toEqual([{
    status:'not_applicable',tracking_type:'not_applicable',account_number:'H7-00000000001',
  }])
  expect((await db.query("SELECT user_id FROM notifications WHERE entity='construction_record' AND entity_id=(SELECT id FROM construction_records WHERE transaction_id=$1)",[sale])).rows)
    .toEqual(expect.arrayContaining([{ user_id:ids.project_officer },{ user_id:ids.admin_officer },{ user_id:ids.ia }]))
  await expect(execute('project_officer','SELECT id FROM construction_records WHERE transaction_id=$1',[sale]))
    .rejects.toThrow()
  await expect(execute('customer','SELECT id FROM construction_records WHERE transaction_id=$1',[sale]))
    .rejects.toThrow()
  const clientProgress = await execute('customer','SELECT erp_client_construction_list() AS records')
  expect((clientProgress.rows[0] as { records:{id:string;clientReference:string;milestones:unknown[]}[] }).records)
    .toEqual([expect.objectContaining({ id:expect.any(String),clientReference:'H7-00000000001',milestones:[] })])
  await expect(execute('other','SELECT erp_client_construction_progress($1)',[
    (await db.query<{ id:string }>('SELECT id FROM construction_records WHERE transaction_id=$1',[sale])).rows[0]!.id,
  ])).rejects.toThrow('Construction record not found')
  await expect(execute('project_officer','UPDATE construction_records SET overall_progress=100 WHERE transaction_id=$1',[sale]))
    .rejects.toThrow()
  expect((await db.query('SELECT stage FROM property_transactions WHERE id=$1',[sale])).rows).toEqual([{ stage:'client_account' }])
  await expect(action('ia','agreement_submit')).rejects.toThrow()
  expect((await db.query('SELECT * FROM payment_receipts')).rows).toHaveLength(1)
  await expect(action('ia','client_file_open')).rejects.toThrow()
  await db.query("UPDATE system_settings SET value='\"full\"'::jsonb WHERE key='agreement_payment_policy'")
  await action('admin_officer','client_file_open')
  await action('admin_officer','client_file_open')
  expect((await db.query('SELECT payment_status,stage FROM property_transactions WHERE id=$1',[sale])).rows)
    .toEqual([{ payment_status:'partial',stage:'sales_agreement' }])
  await db.query("UPDATE system_settings SET value='\"initial\"'::jsonb WHERE key='agreement_payment_policy'")
  expect((await execute('customer','SELECT account_number FROM client_accounts')).rows)
    .toEqual([{ account_number:'H7-00000000001' }])
  expect((await execute('other','SELECT account_number FROM client_accounts')).rows).toHaveLength(0)
  expect((await db.query('SELECT stage FROM property_transactions WHERE id=$1',[sale])).rows).toEqual([{ stage:'sales_agreement' }])
  expect((await execute('customer','SELECT id FROM client_files WHERE transaction_id=$1',[sale])).rows).toHaveLength(1)
  expect((await execute('other','SELECT id FROM client_files WHERE transaction_id=$1',[sale])).rows).toHaveLength(0)
  const folder = 'SELECT erp_client_folder($1) AS folder'
  await expect(execute('other',folder,['H7-00000000001'])).rejects.toThrow('Client folder access forbidden')
  await expect(execute('other',folder,[issued.offer_reference])).rejects.toThrow('Client folder access forbidden')
  expect((await execute('admin_officer',folder,[issued.offer_reference])).rows[0]).toMatchObject({
    folder:{ reference:issued.offer_reference, transactions:expect.arrayContaining([
      expect.objectContaining({ id:sale,reference:issued.offer_reference }),
    ]) },
  })

  {
    const template = [{sequence:1,name:'Villa shell',description:'Structural shell',weight:100}]
    await execute('super_admin','SELECT erp_save_construction_milestone_template($1,$2)',['villa',template])
    expect((await db.query("SELECT name,weight FROM construction_milestone_templates WHERE property_type='villa' AND is_active")).rows)
      .toEqual([{ name:'Villa shell',weight:'100.00' }])
    await expect(execute('project_officer','SELECT erp_save_construction_milestone_template($1,$2)',['villa',template]))
      .rejects.toThrow('Super Admin access required')
    await expect(execute('ia','SELECT erp_save_construction_milestone_template($1,$2)',['villa',template]))
      .rejects.toThrow('Super Admin access required')
    await expect(execute('project_officer','SELECT erp_save_construction_milestone_template($1,$2)',[
      'invalid',[{sequence:1,name:'Only stage',description:'',weight:75}],
    ])).rejects.toThrow('Super Admin access required')
    await expect(execute('super_admin','SELECT erp_save_construction_milestone_template($1,$2)',[
      'invalid',[{sequence:1,name:'Only stage',description:'',weight:75}],
    ])).rejects.toThrow('weights totalling 100')

    const registered = await execute('ia','SELECT erp_register_prospect($1) AS result',[{
      projectId:project,fullName:'Construction Client',email:'construction-client@test.invalid',
      phone:'08012349999',interestedUnit:'House 7',propertyType:'House',leadSource:'Referral',
    }])
    const { transaction,prospect } = (registered.rows[0] as {
      result:{ transaction:{ id:string };prospect:{ id:string } }
    }).result
    const tx = transaction.id
    await db.query("UPDATE system_settings SET value='\"full\"'::jsonb WHERE key='agreement_payment_policy'")
    await db.query("UPDATE property_transactions SET final_price=100,stage='payment' WHERE id=$1",[tx])
    const pending = await db.query<{ id:string }>(`
      INSERT INTO payments(transaction_id,submitted_by,payment_type,amount,status)
      VALUES ($1,$2,'installment',20,'pending') RETURNING id`,[tx,ids.customer])
    const firstPaymentId = pending.rows[0]!.id
    expect((await db.query('SELECT id FROM construction_records WHERE transaction_id=$1',[tx])).rows).toHaveLength(0)
    await db.query("UPDATE payments SET status='verified',verified_by=$2,verified_at=now() WHERE id=$1",[firstPaymentId,ids.finance_officer])
    const firstActivation = await db.query<{ id:string; current_milestone_id:string | null; client_account_id:string | null }>(
      'SELECT id,current_milestone_id,client_account_id FROM construction_records WHERE transaction_id=$1',[tx])
    expect(firstActivation.rows).toHaveLength(1)
    expect(firstActivation.rows[0]!.current_milestone_id).not.toBeNull()
    expect(firstActivation.rows[0]!.client_account_id).toBeNull()
    const remainder = await db.query<{ id:string }>(`
      INSERT INTO payments(transaction_id,submitted_by,payment_type,amount,status)
      VALUES ($1,$2,'installment',80,'pending') RETURNING id`,[tx,ids.customer])
    const paymentId = remainder.rows[0]!.id
    await db.query("UPDATE payments SET status='verified',verified_by=$2,verified_at=now() WHERE id=$1",[paymentId,ids.finance_officer])
    const constructed = await db.query<{ id:string; overall_progress:string; status:string; current_milestone_id:string | null }>(
      'SELECT id,overall_progress,status,current_milestone_id FROM construction_records WHERE transaction_id=$1',[tx])
    expect(constructed.rows).toHaveLength(1)
    expect(constructed.rows[0]).toMatchObject({ overall_progress:'0.00',status:'awaiting_commencement' })
    expect((await db.query('SELECT count(*)::integer AS count FROM construction_milestones WHERE construction_id=$1',[constructed.rows[0]!.id])).rows)
      .toEqual([{ count:9 }])
    await db.query("UPDATE payments SET verification_remarks='Retry must not duplicate activation' WHERE id=$1",[paymentId])
    expect((await db.query('SELECT count(*)::integer AS count FROM construction_records WHERE transaction_id=$1',[tx])).rows)
      .toEqual([{ count:1 }])

    const milestones = (await db.query<{ id:string; sequence:number }>(
      'SELECT id,sequence FROM construction_milestones WHERE construction_id=$1 ORDER BY sequence',[constructed.rows[0]!.id])).rows
    expect(constructed.rows[0]!.current_milestone_id).toBe(milestones[0]!.id)
    expect((await db.query('SELECT client_account_id FROM construction_records WHERE id=$1',[constructed.rows[0]!.id])).rows[0]!.client_account_id)
      .not.toBeNull()
    const update = (role:string,milestone:string,progress:number,status:string,reason:string | null = null) =>
      execute(role,'SELECT erp_update_construction_milestone($1,$2,$3,NULL,NULL,NULL,NULL,NULL,$4,$5,$6)',[
        milestone,progress,status,'Work update',reason,false,
      ])
    await expect(update('project_officer',milestones[0]!.id,100,'completed'))
      .rejects.toThrow('Project Department access required')
    await update('super_admin',milestones[0]!.id,100,'completed')
    await update('super_admin',milestones[1]!.id,50,'in_progress')
    expect((await db.query('SELECT overall_progress FROM construction_records WHERE id=$1',[constructed.rows[0]!.id])).rows)
      .toEqual([{ overall_progress:'12.50' }])
    await expect(update('ia',milestones[1]!.id,60,'in_progress')).rejects.toThrow('Project Department access required')
    await expect(update('super_admin',milestones[0]!.id,90,'in_progress')).rejects.toThrow('A reason is required')
    await update('super_admin',milestones[0]!.id,90,'in_progress','Correction after review')
    expect((await db.query('SELECT count(*)::integer AS count FROM construction_progress_updates WHERE construction_id=$1',[constructed.rows[0]!.id])).rows)
      .toEqual([{ count:3 }])

    const { customer_id:customerId } = (await db.query<{ customer_id:string }>(
      'SELECT customer_id FROM property_transactions WHERE id=$1',[tx])).rows[0]!
    await db.query("DELETE FROM notifications WHERE entity='construction_record' AND entity_id=$1",[constructed.rows[0]!.id])
    await db.query("DELETE FROM audit_logs WHERE entity_id=$1",[constructed.rows[0]!.id])
    await db.query('DELETE FROM construction_records WHERE id=$1',[constructed.rows[0]!.id])
    await db.query('DELETE FROM client_accounts WHERE customer_id=$1',[customerId])
    await db.query('DELETE FROM payments WHERE id IN ($1,$2)',[firstPaymentId,paymentId])
    await db.query('DELETE FROM property_transactions WHERE id=$1',[tx])
    await db.query('DELETE FROM prospects WHERE id=$1',[prospect.id])
    await db.query('DELETE FROM customers WHERE id=$1',[customerId])
    await db.query("UPDATE system_settings SET value='\"initial\"'::jsonb WHERE key='agreement_payment_policy'")
  }
  await expect(execute('finance_officer','SELECT erp_private.erp_sales_action($1,$2,$3)',
    [sale,'agreement_finance_sign',{ version:1 }])).rejects.toThrow(/permission denied/)
  const stepOne = (await db.query<{ id:string }>(`INSERT INTO property_projects
    (name,location,category,standard_price,company_code) VALUES ('StepOne test project','Abuja','Land',100,'step_1') RETURNING id`)).rows[0]!
  const repeatPurchase = {
    projectId:stepOne.id, fullName:'Customer Example', email:'customer@test.invalid', phone:'08011112222',
    interestedUnit:'Plot 8', propertyType:'Land', leadSource:'Existing client', existingTransactionId:sale,
  }
  await expect(execute('ia','SELECT erp_register_portal_prospect($1)',[{ ...repeatPurchase,email:'different@test.invalid' }]))
    .rejects.toThrow('Existing client is outside the advisor portfolio')
  const registration = await execute('ia','SELECT erp_register_portal_prospect($1) AS result',[repeatPurchase])
  expect(registration.rows[0]).toMatchObject({ result:{ portal:{ status:'existing' } } })
  const secondSale = (registration.rows[0] as { result:{ transaction:{ id:string } } }).result.transaction.id
  const stepAction = (role:string,command:string,payload = {}) =>
    execute(role,'SELECT erp_sales_action($1,$2,$3)',[secondSale,command,payload])
  await expect(execute('admin_officer', 'SELECT erp_record_allocation_map($1,$2,$3,$4)',
    [secondSale,'Plot 8','Cedar Street','unused.pdf'])).rejects.toThrow('Open the client file')
  await stepAction('ia','record_standard_acceptance',{ comment:'Customer accepted the listed price.' })
  await stepAction('ia','application_open')
  expect((await db.query('SELECT address,id_number,kyc_details,status,signature_name,passport_path FROM application_forms WHERE transaction_id=$1',[secondSale])).rows)
    .toEqual([{ address:'Ibadan', id_number:'TEST', kyc_details:kyc, status:'draft', signature_name:null, passport_path:null }])
  const stepPassport = secondSale+'/'+ids.customer+'/passport.jpg'
  const stepApplicationCopy = secondSale+'/'+ids.customer+'/signed-application.pdf'
  const stepEvidence = secondSale+'/'+ids.customer+'/payment.webp'
  await db.query("INSERT INTO storage.objects VALUES('application-documents',$1),('application-documents',$2),('payment-evidence',$3)",
    [stepPassport,stepApplicationCopy,stepEvidence])
  await stepAction('customer','application_submit',{ application,path:stepApplicationCopy,passportPath:stepPassport })
  await stepAction('ia','offer_issue')
  const stepOffer = (await db.query<{ id:string; issuer_name:string }>(
    'SELECT id,issuer_name FROM offer_letters WHERE transaction_id=$1',[secondSale])).rows[0]!
  expect(stepOffer.issuer_name).toBe('Step 1 Projects Development Limited')
  await stepAction('customer','offer_accept',{ recordId:stepOffer.id, signerName:'Customer Example' })
  await stepAction('customer','payment_submit',{ path:stepEvidence, amount:'100.00', paymentType:'full' })
  const stepPayment = (await db.query<{ id:string }>('SELECT id FROM payments WHERE transaction_id=$1',[secondSale])).rows[0]!
  await stepAction('finance_officer','payment_verify',{ recordId:stepPayment.id })
  await stepAction('admin_officer','client_file_open')
  expect((await db.query('SELECT DISTINCT account_id FROM client_files WHERE transaction_id IN ($1,$2)',[sale,secondSale])).rows)
    .toHaveLength(1)
  expect((await db.query('SELECT id FROM client_files WHERE transaction_id IN ($1,$2)',[sale,secondSale])).rows).toHaveLength(2)
  expect((await execute('admin_officer',folder,['H7-00000000001'])).rows[0]).toMatchObject({
    folder:{ clientId:'H7-00000000001',transactions:expect.arrayContaining([
      expect.objectContaining({ id:sale, company:'hall_7' }),
      expect.objectContaining({ id:secondSale, company:'step_1' }),
    ]) },
  })
  const installmentPath = sale+'/'+ids.customer+'/second-installment.webp'
  await db.query("INSERT INTO storage.objects VALUES('payment-evidence',$1)",[installmentPath])
  await action('customer','payment_submit',{ path:installmentPath,amount:'5.00',paymentType:'installment' })
  const secondPayment = (await db.query<{ id:string }>('SELECT id FROM payments WHERE evidence_path=$1',[installmentPath])).rows[0]!
  await action('finance_officer','payment_verify',{ recordId:secondPayment.id })
  expect((await db.query('SELECT r.amount FROM payment_receipts r JOIN payments p ON p.id=r.payment_id WHERE p.transaction_id=$1 ORDER BY r.amount',[sale])).rows)
    .toEqual([{ amount:'5.00' },{ amount:'40.00' }])
  const mapPath = sale+'/'+ids.admin_officer+'/allocation.pdf'
  await db.query("INSERT INTO storage.objects VALUES('allocation-maps',$1)",[mapPath])
  const recordMap = 'SELECT erp_record_allocation_map($1,$2,$3,$4)'
  await expect(execute('customer',recordMap,[sale,'Plot 20','Cedar Street',mapPath])).rejects.toThrow('forbidden')
  await expect(execute('admin_officer',recordMap,[secondSale,'Plot 8','Cedar Street',mapPath])).rejects.toThrow('attach the allocation map')
  await expect(execute('admin_officer',recordMap,[sale,'Plot 20','Cedar Street','wrong/path.pdf'])).rejects.toThrow('attach the allocation map')
  await execute('admin_officer',recordMap,[sale,'Plot 20','Cedar Street',mapPath])
  await execute('admin_officer',recordMap,[sale,'Plot 20','Cedar Avenue',mapPath])
  expect((await db.query('SELECT version,plot,street FROM property_allocation_maps WHERE transaction_id=$1 ORDER BY version',[sale])).rows)
    .toEqual([{ version:1,plot:'Plot 20',street:'Cedar Street' },{ version:2,plot:'Plot 20',street:'Cedar Avenue' }])
  await expect(execute('other','SELECT file_path FROM property_allocation_maps')).rejects.toThrow()
  const visibleMaps = 'SELECT transaction_id FROM erp_client_allocation_map_transactions($1::uuid[])'
  expect((await execute('customer',visibleMaps,[[sale,secondSale]])).rows).toEqual([{ transaction_id:sale }])
  expect((await execute('other',visibleMaps,[[sale,secondSale]])).rows).toHaveLength(0)
  expect((await execute('ia',visibleMaps,[[sale]])).rows).toHaveLength(0)
  expect((await execute('customer',"SELECT title,link FROM notifications WHERE entity_id=$1 AND title LIKE 'Your allocation map%' ORDER BY title",[sale])).rows)
    .toEqual([
      { title:'Your allocation map is ready',link:'/transactions/'+sale+'#client-project-map' },
      { title:'Your allocation map was updated',link:'/transactions/'+sale+'#client-project-map' },
    ])
})

test('both departmental signatures are required and Management can track handover and ownership transfer', async () => {
  await action('ia','agreement_submit')
  const { rows:snapshots } = await db.query<{ snapshot:Record<string,unknown> }>(
    "SELECT snapshot FROM document_versions WHERE entity='sales_agreement' AND version=1",
  )
  expect(snapshots[0]?.snapshot).toMatchObject({ property_type:'Land',initial_deposit:40,paid:45,outstanding_balance:40 })
  await expect(action('legal_officer','investment_issue')).rejects.toThrow()
  await expect(action('finance_officer','agreement_finance_return',{ version:1 })).rejects.toThrow('Administration must approve')
  await action('admin_officer','agreement_admin_sign',{ version:1 })
  await action('finance_officer','agreement_finance_return',{ version:1 })
  await action('ia','agreement_submit')
  await expect(action('finance_officer','agreement_finance_sign',{ version:1 })).rejects.toThrow()
  await expect(action('ia','agreement_finance_sign',{ version:2 })).rejects.toThrow()
  await expect(action('finance_officer','agreement_finance_sign',{ version:2 })).rejects.toThrow('Administration must approve')
  await action('admin_officer','agreement_admin_sign',{ version:2 })
  expect((await db.query("SELECT user_id FROM notifications WHERE entity_id=$1 AND title='Agreement ready for Finance review'",[sale])).rows)
    .toContainEqual({ user_id:ids.finance_officer })
  expect((await db.query('SELECT stage FROM property_transactions WHERE id=$1',[sale])).rows[0]).toEqual({ stage:'sales_agreement' })
  await expect(action('legal_officer','investment_prepare')).rejects.toThrow()
  await action('finance_officer','agreement_finance_sign',{ version:2 })
  expect((await db.query('SELECT stage FROM property_transactions WHERE id=$1',[sale])).rows[0]).toEqual({ stage:'documentation' })
  const path = sale+'/'+ids.legal_officer+'/investment.pdf'
  await db.query("INSERT INTO storage.objects VALUES('investment-documents',$1)",[path])
  const prepared = await action('legal_officer','investment_prepare',{ title:'Investment record',path })
  const document = (prepared.rows[0] as { erp_sales_action: { recordId: string } }).erp_sales_action.recordId
  await expect(action('legal_officer','investment_issue',{ recordId:document })).rejects.toThrow()
  await action('legal_officer','investment_ready',{ recordId:document })
  await action('legal_officer','investment_issue',{ recordId:document })
  expect((await execute('coo','SELECT stage FROM property_transactions WHERE id=$1',[sale])).rows)
    .toEqual([{ stage:'handover' }])
  await expect(action('admin_officer','transfer_record',{ comment:'Transfer recorded' })).rejects.toThrow()
  await action('admin_officer','handover_record',{ comment:'Client signed collection record.' })
  expect((await execute('director','SELECT stage FROM property_transactions WHERE id=$1',[sale])).rows)
    .toEqual([{ stage:'ownership_transfer' }])
  await action('admin_officer','transfer_record',{ comment:'Transfer verified by Administration.' })
  expect((await db.query('SELECT stage FROM property_transactions WHERE id=$1',[sale])).rows[0]).toEqual({ stage:'completed' })
  expect((await execute('other','SELECT id FROM property_transactions WHERE id=$1',[sale])).rows).toHaveLength(0)
  await expect(execute('customer','SELECT file_path FROM investment_documents')).rejects.toThrow()
})

test('a client who accepts the company price goes straight to application without a concession', async () => {
  const registration = await execute('ia','SELECT erp_register_prospect($1) AS result',[{
    projectId:project,fullName:'Customer Example',email:'customer@test.invalid',phone:'08011112222',
    interestedUnit:'Plot 21',propertyType:'Land',leadSource:'Walk-in',
  }])
  const id = (registration.rows[0] as { result:{ transaction:{ id:string } } }).result.transaction.id
  await execute('customer','SELECT erp_sales_action($1,$2,$3)',[id,'accept_standard',{}])
  expect((await db.query('SELECT stage,concession_status FROM property_transactions WHERE id=$1',[id])).rows)
    .toEqual([{ stage:'application',concession_status:null }])
  await expect(execute('ia','SELECT erp_sales_action($1,$2,$3)',[id,'offer_issue',{ terms:'Company price in full' }])).rejects.toThrow()
  // Check reuse when this second purchase reaches the first receipt.
  await db.query("UPDATE property_transactions SET stage='client_account',payment_status='partial' WHERE id=$1",[id])
  const deposit = await db.query<{ id:string }>(`
    INSERT INTO payments(transaction_id,amount,payment_type,status) VALUES($1,10,'installment','verified') RETURNING id
  `,[id])
  await db.query("INSERT INTO payment_receipts(payment_id,receipt_number,amount) VALUES($1,'REPEAT-RECEIPT',10)",[deposit.rows[0]!.id])
  await execute('admin_officer','SELECT erp_sales_action($1,$2,$3)',[id,'client_file_open',{}])
  const accounts = await db.query<{ account_id:string }>('SELECT account_id FROM client_files WHERE transaction_id IN ($1,$2)',[sale,id])
  expect(accounts.rows).toHaveLength(2)
  expect(accounts.rows[0]?.account_id).toBe(accounts.rows[1]?.account_id)
})

test('staff can send and reply to private memos across departments', async () => {
  const directory = await execute('admin_officer','SELECT * FROM erp_memo_directory()')
  expect(directory.rows).toEqual(expect.arrayContaining([
    { id:ids.finance_officer,name:'finance_officer',role:'finance_officer' },
  ]))
  expect(directory.rows.some(row => (row as { id:string }).id === ids.customer)).toBe(false)
  const send = (role:string,recipients:string[],thread:string|null,subject:string|null,message:string) =>
    execute(role,'SELECT erp_send_memo($1,$2,$3,$4,$5) AS id',[recipients,thread,subject,message,[]])
  await expect(send('customer',[ids.finance_officer],null,'Test','Hello')).rejects.toThrow('Staff access required')
  await expect(send('admin_officer',[ids.customer],null,'Test','Hello')).rejects.toThrow('Recipient is unavailable')
  await expect(send('admin_officer',[ids.finance_officer],null,'Test',' \n\t ')).rejects.toThrow('Invalid memo content')
  const result = await send('admin_officer',[ids.finance_officer],null,'Review receipt','Please check the receipt.')
  const id = (result.rows[0] as { id:string[] }).id[0]!
  const memoMigration = new URL('../supabase/migrations/20261206001400_internal_memos.sql',import.meta.url)
  await db.exec(await readFile(memoMigration,'utf8'))
  const financeInbox = await execute('finance_officer','SELECT id,subject,unread FROM erp_memo_inbox(1)')
  expect(financeInbox.rows).toEqual([{ id,subject:'Review receipt',unread:1 }])
  await expect(send('super_admin',[],id,null,'Read it')).rejects.toThrow('Conversation not available')
  expect((await execute('super_admin','SELECT id FROM erp_memo_thread($1)',[id])).rows).toHaveLength(0)
  expect((await execute('customer','SELECT * FROM erp_memo_directory()')).rows).toHaveLength(0)
  expect((await execute('director','SELECT body FROM memo_messages WHERE thread_id=$1',[id])).rows).toHaveLength(0)
  expect((await execute('director','SELECT id FROM memo_threads WHERE id=$1',[id])).rows).toHaveLength(0)
  await expect(execute('finance_officer','UPDATE memo_messages SET body=$2 WHERE thread_id=$1',[id,'Changed'])).rejects.toThrow()
  await execute('finance_officer',"UPDATE notifications SET is_read=true WHERE entity='internal_memo' AND entity_id=$1",[id])
  expect((await execute('finance_officer','SELECT unread FROM erp_memo_inbox(1)')).rows).toEqual([{ unread:0 }])
  await send('finance_officer',[],id,null,'Receipt verified.')
  expect((await execute('admin_officer','SELECT sender_id,body FROM memo_messages WHERE thread_id=$1 ORDER BY created_at',[id])).rows)
    .toEqual([
      { sender_id:ids.admin_officer,body:'Please check the receipt.' },
      { sender_id:ids.finance_officer,body:'Receipt verified.' },
    ])
  expect((await execute('ia','SELECT id FROM erp_memo_inbox(1)')).rows).toHaveLength(0)
  await execute('super_admin','SELECT erp_assign_role($1,$2)',[ids.finance_officer,'customer'])
  try {
    expect((await execute('finance_officer','SELECT body FROM memo_messages WHERE thread_id=$1',[id])).rows).toHaveLength(0)
    expect((await execute('finance_officer',"SELECT id FROM notifications WHERE entity='internal_memo' AND entity_id=$1",[id])).rows).toHaveLength(0)
    await expect(send('admin_officer',[],id,null,'Follow up')).rejects.toThrow('Recipient is unavailable')
  } finally {
    await execute('super_admin','SELECT erp_assign_role($1,$2)',[ids.finance_officer,'finance_officer'])
  }
})

test('each staff role can choose a colleague and start a memo', async () => {
  for (const sender of ['ia','hod','admin_officer','finance_officer','legal_officer','director','coo','super_admin']) {
    const recipient = sender === 'finance_officer' ? 'admin_officer' : 'finance_officer'
    const directory = await execute(sender,'SELECT id FROM erp_memo_directory()')
    expect(directory.rows).toContainEqual({ id:ids[recipient] })
    const created = await execute(sender,'SELECT erp_send_memo($1,NULL,$2,$3,$4) AS id',
      [[ids[recipient]],'Cross-department note','Message for the selected colleague.',[]])
    const thread = (created.rows[0] as { id:string[] }).id[0]!
    const result = await execute(recipient,'SELECT created_by,recipient_id FROM memo_threads WHERE id=$1',[thread])
    expect(result.rows).toEqual([{ created_by:ids[sender],recipient_id:ids[recipient] }])
  }
})

test('the Hall 7 catalogue import keeps parent links, prices and inactive status on retry', async () => {
  const migration = new URL('../supabase/migrations/20261206001500_import_hall_7_projects.sql',import.meta.url)
  const originals = await db.query(
    "SELECT name,status FROM property_projects WHERE company_code='hall_7' AND name NOT IN ('Test development','Upcoming development') ORDER BY name",
  )
  expect(originals.rows).toHaveLength(12)
  expect(originals.rows.filter(row => (row as { status:string }).status === 'closed')).toEqual([
    { name:'Vostra Park',status:'closed' },
  ])
  expect((await db.query(`
    SELECT child.name, child.property_types, parent.name AS parent
    FROM property_projects child JOIN property_projects parent ON parent.id=child.parent_project_id
    ORDER BY child.name
  `)).rows).toEqual([
    { name:'Bridge Garnet',property_types:['House','Land'],parent:'Bridge Apartment and Town houses' },
    { name:'Bridge Peridot',property_types:['House'],parent:'Bridge Apartment and Town houses' },
  ])
  await db.query("UPDATE property_projects SET name='The Cape at Apo Saraji',standard_price=100000000 WHERE name='The Cape'")
  await db.exec(await readFile(migration,'utf8'))
  expect((await db.query("SELECT count(*)::int AS count FROM property_projects WHERE company_code='hall_7' AND name NOT IN ('Test development','Upcoming development')")).rows)
    .toEqual([{ count:12 }])
  expect((await db.query("SELECT standard_price FROM property_projects WHERE name='The Cape at Apo Saraji'")).rows)
    .toEqual([{ standard_price:'100000000.00' }])
  expect((await db.query("SELECT name,location,property_types,status FROM property_projects WHERE company_code='step_1' AND location='Karsana East'")).rows)
    .toEqual([{ name:'District 57 Estate',location:'Karsana East',property_types:['Shops','Lands','Church'],status:'upcoming' }])
})

test('the sole HOD regains visibility, metrics and missed alerts for an unassigned advisor', async () => {
  await db.query('DELETE FROM department_members WHERE profile_id=$1',[ids.another])
  const latest = await execute('another','SELECT erp_register_prospect($1) AS result',[{
    projectId:project,fullName:'Prospect awaiting delivery',phone:'08051110000',propertyType:'Land',leadSource:'Call',
  }])
  const transaction = (latest.rows[0] as { result:{ transaction:{ id:string;reference_number:string } } }).result.transaction
  const prospectAccess = () => execute('hod','SELECT id FROM property_transactions WHERE id=$1',[transaction.id])
  const metrics = async () => (await execute('hod','SELECT erp_operational_metrics() AS metrics')).rows[0] as {
    metrics: { advisors: number; new_prospects: number; pending_concessions: number }
  }
  const before = (await metrics()).metrics
  const advisorProspects = await execute('another',"SELECT id FROM property_transactions WHERE stage='prospect'")
  expect((await prospectAccess()).rows).toHaveLength(0)
  await db.exec(await readFile(new URL('../supabase/migrations/20261206002000_assign_unassigned_marketing_advisors.sql',import.meta.url),'utf8'))
  expect((await prospectAccess()).rows).toEqual([{ id:transaction.id }])
  const recovered = (await metrics()).metrics
  expect(recovered).toMatchObject({ advisors:before.advisors + 1,new_prospects:before.new_prospects + advisorProspects.rows.length })
  await execute('another','SELECT erp_concession($1,$2,$3)',[transaction.id,'submit',{ amount:80,reason:'Client proposal' }])
  expect((await metrics()).metrics.pending_concessions).toBe(recovered.pending_concessions + 1)
  const link = '/transactions/' + transaction.id
  const alerts = (role:string) => execute(role,'SELECT title,link,is_read FROM erp_workspace_notifications() WHERE link=$1',[link])
  await db.query("DELETE FROM notifications WHERE entity_id=$1 AND title='New prospect registered'",[transaction.id])
  for (const role of ['hod','director','admin_officer']) {
    const expected = { title:'New prospect registered',link,is_read:false }
    expect((await alerts(role)).rows).toContainEqual(expected)
    const again = await alerts(role)
    expect(again.rows.filter(entry => (entry as { title:string }).title === expected.title)).toEqual([expected])
  }
  await execute('hod',"UPDATE notifications SET is_read=true WHERE entity_id=$1 AND title='New prospect registered'",[transaction.id])
  expect((await alerts('hod')).rows).toContainEqual({ title:'New prospect registered',link,is_read:true })
  expect((await alerts('other')).rows).toHaveLength(0)
  await execute('hod','SELECT erp_concession($1,$2,$3)',[transaction.id,'hod_forward',{}])

  await db.query("UPDATE profiles SET system_role='hod' WHERE id=$1",[ids.director])
  await execute('super_admin','SELECT erp_set_supervisor($1,$2)',[ids.another,ids.director])
  await db.query('DELETE FROM department_members WHERE profile_id=$1',[ids.ia])
  await db.query("UPDATE profiles SET system_role='customer' WHERE id=$1",[ids.ia])
  await db.query("UPDATE profiles SET system_role='ia' WHERE id=$1",[ids.ia])
  expect((await prospectAccess()).rows).toHaveLength(0)
  expect((await db.query('SELECT supervisor_id FROM department_members WHERE profile_id=$1',[ids.ia])).rows).toHaveLength(0)

  await db.query("UPDATE profiles SET system_role='director' WHERE id=$1",[ids.director])
  expect((await db.query('SELECT supervisor_id FROM department_members WHERE profile_id=$1',[ids.ia])).rows)
    .toEqual([{ supervisor_id:ids.hod }])
  expect((await db.query('SELECT supervisor_id FROM department_members WHERE profile_id=$1',[ids.another])).rows)
    .toEqual([{ supervisor_id:ids.director }])
})

test('Finance is restricted to finance records by default and unlocks client details upon Administration approval', async () => {
  const saleInfo = (await db.query<{ customer_id:string; prospect_id:string }>(
    'SELECT customer_id, prospect_id FROM property_transactions WHERE id=$1', [sale],
  )).rows[0]!

  // By default, Finance cannot read prospects, stage history, or client_files directly via RLS
  expect((await execute('finance_officer', 'SELECT public.erp_finance_has_client_access($1) AS allowed', [saleInfo.customer_id])).rows)
    .toEqual([{ allowed: false }])
  expect((await execute('finance_officer', 'SELECT id FROM prospects WHERE customer_id=$1', [saleInfo.customer_id])).rows)
    .toHaveLength(0)
  expect((await execute('finance_officer', 'SELECT id FROM transaction_stage_history WHERE transaction_id=$1', [sale])).rows)
    .toHaveLength(0)
  expect((await execute('finance_officer', 'SELECT id FROM client_files WHERE transaction_id=$1', [sale])).rows)
    .toHaveLength(0)

  // Non-finance roles cannot request Finance access, and short reasons are rejected
  await expect(execute('ia', 'SELECT erp_request_finance_client_access($1,$2)', [sale, 'Need client details']))
    .rejects.toThrow('Only Finance')
  await expect(execute('finance_officer', 'SELECT erp_request_finance_client_access($1,$2)', [sale, 'abc']))
    .rejects.toThrow('5-1000')

  // Finance requests access -> creates pending request + notifies admin_officer
  const requested = (await execute('finance_officer', 'SELECT erp_request_finance_client_access($1,$2) AS result', [
    sale, 'Need to verify client unit allocation against bank transfer reference',
  ])).rows[0] as { result: { id: string; status: string } }
  expect(requested.result.status).toBe('pending')

  // Duplicate pending request returns the existing pending request cleanly
  const duplicate = (await execute('finance_officer', 'SELECT erp_request_finance_client_access($1,$2) AS result', [
    sale, 'Requesting again while pending',
  ])).rows[0] as { result: { id: string; status: string; alreadyPending: boolean } }
  expect(duplicate.result).toMatchObject({ id: requested.result.id, status: 'pending', alreadyPending: true })

  expect((await db.query("SELECT user_id FROM notifications WHERE entity_id=$1 AND title='Finance access request'", [requested.result.id])).rows)
    .toEqual([{ user_id: ids.admin_officer }])

  // Only admin_officer (not super_admin, not finance_officer) can review
  await expect(execute('super_admin', 'SELECT erp_review_finance_client_access($1,$2)', [requested.result.id, 'approve']))
    .rejects.toThrow('Only Administration')
  await expect(execute('finance_officer', 'SELECT erp_review_finance_client_access($1,$2)', [requested.result.id, 'approve']))
    .rejects.toThrow('Only Administration')

  // Admin approves for 24h -> unlocks client across all of that client's transactions, notifies Finance
  const approved = (await execute('admin_officer', 'SELECT erp_review_finance_client_access($1,$2,$3,$4) AS result', [
    requested.result.id, 'approve', 'Verified need for reconciliation', 24,
  ])).rows[0] as { result: { id: string; status: string; expiresAt: string } }
  expect(approved.result.status).toBe('approved')
  expect(Date.parse(approved.result.expiresAt)).toBeGreaterThan(Date.now())

  expect((await execute('finance_officer', 'SELECT public.erp_finance_has_client_access($1) AS allowed', [saleInfo.customer_id])).rows)
    .toEqual([{ allowed: true }])
  expect((await execute('finance_officer', 'SELECT id FROM prospects WHERE customer_id=$1', [saleInfo.customer_id])).rows.length)
    .toBeGreaterThanOrEqual(2)
  expect((await execute('finance_officer', 'SELECT id FROM transaction_stage_history WHERE transaction_id=$1', [sale])).rows.length)
    .toBeGreaterThan(0)
  expect((await execute('finance_officer', 'SELECT id FROM client_files WHERE transaction_id=$1', [sale])).rows)
    .toHaveLength(1)
  expect((await db.query("SELECT user_id, title FROM notifications WHERE entity_id=$1 AND title='Full client access approved'", [requested.result.id])).rows)
    .toEqual([{ user_id: ids.finance_officer, title: 'Full client access approved' }])

  // Unrelated client remains restricted
  const otherReg = await execute('another', 'SELECT erp_register_prospect($1) AS result', [{
    projectId: project, fullName: 'Unrelated Client', phone: '08059998888', propertyType: 'Land', leadSource: 'Call',
  }])
  const otherTxId = (otherReg.rows[0] as { result: { transaction: { id: string } } }).result.transaction.id
  const otherCustomerId = (await db.query<{ customer_id: string }>('SELECT customer_id FROM property_transactions WHERE id=$1', [otherTxId])).rows[0]!.customer_id
  expect((await execute('finance_officer', 'SELECT id FROM prospects WHERE customer_id=$1', [otherCustomerId])).rows)
    .toHaveLength(0)

  // Admin can revoke active access immediately
  const revoked = (await execute('admin_officer', 'SELECT erp_review_finance_client_access($1,$2,$3) AS result', [
    requested.result.id, 'revoke', 'Reconciliation complete',
  ])).rows[0] as { result: { status: string } }
  expect(revoked.result.status).toBe('revoked')
  expect((await execute('finance_officer', 'SELECT public.erp_finance_has_client_access($1) AS allowed', [saleInfo.customer_id])).rows)
    .toEqual([{ allowed: false }])
  expect((await execute('finance_officer', 'SELECT id FROM prospects WHERE customer_id=$1', [saleInfo.customer_id])).rows)
    .toHaveLength(0)

  // Expired grants do not grant access
  await db.query("UPDATE finance_client_access_requests SET status='approved', expires_at=now() - interval '1 minute' WHERE id=$1", [requested.result.id])
  expect((await execute('finance_officer', 'SELECT public.erp_finance_has_client_access($1) AS allowed', [saleInfo.customer_id])).rows)
    .toEqual([{ allowed: false }])

  // Finance can submit a new request and Admin can decline with remarks
  const secondReq = (await execute('finance_officer', 'SELECT erp_request_finance_client_access($1,$2) AS result', [
    sale, 'Need KYC address check',
  ])).rows[0] as { result: { id: string; status: string } }
  await expect(execute('admin_officer', 'SELECT erp_review_finance_client_access($1,$2)', [secondReq.result.id, 'reject']))
    .rejects.toThrow('Enter a reason')
  const rejected = (await execute('admin_officer', 'SELECT erp_review_finance_client_access($1,$2,$3) AS result', [
    secondReq.result.id, 'reject', 'Not required for payment verification',
  ])).rows[0] as { result: { status: string } }
  expect(rejected.result.status).toBe('rejected')
  expect((await execute('finance_officer', 'SELECT public.erp_finance_has_client_access($1) AS allowed', [saleInfo.customer_id])).rows)
    .toEqual([{ allowed: false }])
})

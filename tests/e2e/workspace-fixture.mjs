import { createServer } from 'node:http'
import { PDFDocument } from 'pdf-lib'

const users = {
  '00000000-0000-4000-8000-000000000101': {
    first_name:'Ada',last_name:'Adesina',system_role:'ia',
  },
  '00000000-0000-4000-8000-000000000102': {
    first_name:'Tobi',last_name:'Lawal',system_role:'customer',
  },
  '00000000-0000-4000-8000-000000000103': {
    first_name:'Bola',last_name:'Adeyemi',system_role:'admin_officer',
  },
  '00000000-0000-4000-8000-000000000104': {
    first_name:'Sam',last_name:'Director',system_role:'director',
  },
  '00000000-0000-4000-8000-000000000105': {
    first_name:'Tola',last_name:'Supervisor',system_role:'hod',
  },
  '00000000-0000-4000-8000-000000000106': {
    first_name:'Sade',last_name:'Finance',system_role:'finance_officer',
  },
  '00000000-0000-4000-8000-000000000107': {
    first_name:'Jide',last_name:'Legal',system_role:'legal_officer',
  },
  '00000000-0000-4000-8000-000000000108': {
    first_name:'Dayo',last_name:'Operations',system_role:'coo',
  },
  '00000000-0000-4000-8000-000000000109': {
    first_name:'Funmi',last_name:'Administrator',system_role:'super_admin',
  },
  '00000000-0000-4000-8000-000000000100': {
    first_name:'Kemi',last_name:'Projects',system_role:'project_officer',
  },
}
const timestamp = '2026-12-06T12:00:00Z'
const customerId = '00000000-0000-4000-8000-000000000151'
const sales = [
  { id:'00000000-0000-4000-8000-000000000111',reference_number:'TRX-2026-01',stage:'offer_letter',final_price:85000000,
    standard_price:100000000,approved_amount:85000000,payment_status:'pending',concession_status:'customer_accepted',
    application_status:'reviewed',offer_status:'customer_accepted',agreement_status:'submitted',documentation_status:null,
    customer_id:customerId,prospect_id:'00000000-0000-4000-8000-000000000161',advisor_id:'00000000-0000-4000-8000-000000000101',
    project_id:'00000000-0000-4000-8000-000000000171',created_at:timestamp,property_projects:{ name:'Oak Court',location:'Ibadan' } },
  { id:'00000000-0000-4000-8000-000000000112',reference_number:'TRX-2026-02',stage:'concession',final_price:null,
    standard_price:120000000,payment_status:'pending',customer_id:'00000000-0000-4000-8000-000000000152',
    created_at:timestamp,property_projects:{ name:'Step 1',location:'Ibadan' } },
]
const mapId = '00000000-0000-4000-8000-000000000180'
const mapPath = sales[0].id + '/allocation.pdf'
const offerId = '00000000-0000-4000-8000-000000000181'
const paymentId = '00000000-0000-4000-8000-000000000182'
const investmentId = '00000000-0000-4000-8000-000000000183'
const agreementId = '00000000-0000-4000-8000-000000000184'
const financeAccessRequests = []
const mapPdf = await PDFDocument.create()
mapPdf.addPage().drawText('Allocation map - Plot 20, Cedar Avenue')
const mapBytes = Buffer.from(await mapPdf.save())

createServer(async (request,response) => {
  const url = new URL(request.url,'http://127.0.0.1')
  response.setHeader('access-control-allow-origin','*')
  response.setHeader('access-control-allow-headers',request.headers['access-control-request-headers'] ?? 'authorization,apikey,content-type')
  response.setHeader('access-control-allow-methods','GET,POST,OPTIONS')
  response.setHeader('access-control-expose-headers','content-range')
  response.setHeader('content-type','application/json')
  if (request.method === 'OPTIONS') return response.writeHead(204).end()
  if (url.pathname === '/health') return response.end('{}')
  if (url.pathname === '/auth/v1/otp') {
    const body = JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString())
    const redirect = new URL(url.searchParams.get('redirect_to') ?? 'http://127.0.0.1')
    const valid = body.email === 'prospect@example.com'
      && redirect.pathname === '/auth/confirm' && redirect.searchParams.get('portal') === 'setup'
    return response.writeHead(valid ? 200 : 400).end('{}')
  }
  if (url.pathname === '/rest/v1/property_projects' && request.method === 'GET') return response.end('[]')
  if (url.pathname === '/rest/v1/audit_logs' && request.headers.apikey === 'local-testing-service-key') {
    return response.writeHead(201).end()
  }
  if (request.headers.apikey === 'local-testing-service-key') {
    if (url.pathname === '/rest/v1/property_allocation_maps') {
      return response.end(JSON.stringify(url.searchParams.get('transaction_id') === 'eq.' + sales[0].id
        ? [{ id:mapId,plot:'Plot 20',street:'Cedar Avenue',version:2,file_path:mapPath }] : []))
    }
    if (url.pathname === '/storage/v1/object/allocation-maps/' + mapPath) {
      return response.writeHead(200,{ 'content-type':'application/pdf' }).end(mapBytes)
    }
    if (url.pathname === '/rest/v1/customers') {
      return response.end(JSON.stringify([{ id:customerId,full_name:'Tobi Lawal',email:'tobi@example.test',phone:'08011112222' }]))
    }
    if (url.pathname === '/rest/v1/prospects') {
      return response.end(JSON.stringify([{
        interested_unit:'Plot 20',area_sqm:500,property_type:'Land',payment_arrangement:'3 months',
        lead_source:'Referral',proposed_amount:85000000,
      }]))
    }
    if (url.pathname === '/rest/v1/profiles') {
      return response.end(JSON.stringify([{ first_name:'Ada',last_name:'Adesina',email:'ada@example.test',phone:'08022223333' }]))
    }
    if (url.pathname === '/rest/v1/concession_requests') {
      return response.end(JSON.stringify([{
        id:'00000000-0000-4000-8000-000000000185',status:'customer_accepted',approved_amount:85000000,
        proposed_amount:85000000,reason:'Early full commitment',hod_remarks:'Forwarded by HOD',
        discount_amount:15000000,discount_percent:15,
      }]))
    }
    if (url.pathname === '/rest/v1/application_forms') {
      return response.end(JSON.stringify([]))
    }
    if (url.pathname === '/rest/v1/offer_letters') {
      return response.end(JSON.stringify([{
        id:offerId,offer_reference:'H7/ADMS/ADM/OFFER/12/2026/0001',version:1,customer_name:'Tobi Lawal',
        customer_address:'14 Cedar Avenue',project_name:'Oak Court',interested_unit:'Plot 20',area_sqm:500,
        agreed_price:85000000,payment_arrangement:'3 months',terms:'Standard terms',status:'customer_accepted',
        issued_at:timestamp,acceptance_method:'customer_portal',signed_offer_path:null,property_type:'Land',
        property_location:'Ibadan',unit_count:1,payment_account:null,signer_name:'Tobi Lawal',
      }]))
    }
    if (url.pathname === '/rest/v1/payments') {
      return response.end(JSON.stringify([{
        id:paymentId,amount:45000000,payment_type:'installment',status:'verified',created_at:timestamp,
        verified_at:timestamp,verification_remarks:null,evidence_path:null,
        payment_receipts:[{ id:'00000000-0000-4000-8000-000000000186',receipt_number:'RCT-2026-0001' }],
      }]))
    }
    if (url.pathname === '/rest/v1/sales_agreements') {
      return response.end(JSON.stringify([{
        id:agreementId,status:'admin_signed',version:1,admin_signed_at:timestamp,finance_signed_at:null,
        admin_comments:'Admin verified',finance_comments:null,
      }]))
    }
    if (url.pathname === '/rest/v1/document_versions') {
      return response.end(JSON.stringify([{
        snapshot:{
          transaction:'TRX-2026-01',customer:'Tobi Lawal',address:'14 Cedar Avenue',project:'Oak Court',
          unit:'Plot 20',property_type:'Land',price:85000000,initial_deposit:45000000,paid:45000000,
          outstanding_balance:40000000,arrangement:'3 months',advisor:'Ada Adesina',
        },
      }]))
    }
    if (url.pathname === '/rest/v1/investment_documents') {
      return response.end(JSON.stringify([{
        id:investmentId,title:'Deed of Assignment',issued_at:timestamp,status:'issued',file_path:sales[0].id + '/deed.pdf',
      }]))
    }
    if (url.pathname === '/rest/v1/finance_client_access_requests') {
      let rows = [...financeAccessRequests]
      if (url.searchParams.get('customer_id')) {
        rows = rows.filter(row => url.searchParams.get('customer_id') === 'eq.' + row.customer_id)
      }
      if (url.searchParams.get('requested_by')) {
        rows = rows.filter(row => url.searchParams.get('requested_by') === 'eq.' + row.requested_by)
      }
      if (url.searchParams.get('status')) {
        rows = rows.filter(row => url.searchParams.get('status') === 'eq.' + row.status)
      }
      return response.end(JSON.stringify(rows))
    }
    if (url.pathname === '/rest/v1/audit_logs' || url.pathname === '/rest/v1/concession_negotiations') {
      return response.end('[]')
    }
  }
  let id
  try {
    id = JSON.parse(Buffer.from(request.headers.authorization.split('.')[1],'base64url').toString()).sub
  } catch {}
  const profile = users[id]
  if (!profile) return response.writeHead(401).end('{}')
  const email = profile.first_name.toLowerCase() + '@example.test'
  if (url.pathname === '/rest/v1/rpc/erp_register_portal_prospect' && profile.system_role === 'ia') {
    const { payload } = JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString())
    return response.end(JSON.stringify({
      transaction:{ id:sales[0].id },
      portal:{ email:payload.email, fullName:payload.fullName, phone:payload.phone, status:'invite' },
    }))
  }
  if (url.pathname === '/rest/v1/rpc/erp_request_finance_client_access' && profile.system_role === 'finance_officer') {
    const { target_transaction, request_reason } = JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString())
    const reqItem = {
      id:'00000000-0000-4000-8000-000000000191',
      customer_id:customerId,
      transaction_id:target_transaction,
      requested_by:id,
      reason:request_reason,
      status:'pending',
      review_remarks:null,
      reviewed_at:null,
      expires_at:null,
      created_at:timestamp,
      customers:{ id:customerId,full_name:'Tobi Lawal' },
      property_transactions:{ id:sales[0].id,reference_number:sales[0].reference_number,stage:sales[0].stage,property_projects:sales[0].property_projects },
      requester:{ id,first_name:profile.first_name,last_name:profile.last_name,email },
      reviewer:null,
    }
    financeAccessRequests.splice(0, financeAccessRequests.length, reqItem)
    return response.end(JSON.stringify({ id:reqItem.id, status:'pending' }))
  }
  if (url.pathname === '/rest/v1/rpc/erp_review_finance_client_access' && profile.system_role === 'admin_officer') {
    const { request_id, decision, remarks, duration_hours } = JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString())
    const reqItem = financeAccessRequests.find(item => item.id === request_id)
    if (!reqItem) return response.writeHead(404).end('{}')
    const expiresAt = decision === 'approve'
      ? new Date(Date.now() + (duration_hours ?? 24) * 3600_000).toISOString()
      : decision === 'revoke' ? new Date().toISOString() : null
    reqItem.status = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'revoked'
    reqItem.review_remarks = remarks ?? null
    reqItem.reviewed_at = new Date().toISOString()
    reqItem.expires_at = expiresAt
    reqItem.reviewer = { id,first_name:profile.first_name,last_name:profile.last_name }
    return response.end(JSON.stringify({ id:reqItem.id, status:reqItem.status, expiresAt }))
  }
  if (url.pathname === '/rest/v1/rpc/erp_has_permission') return response.end(JSON.stringify(profile.system_role === 'admin_officer'))
  if (url.pathname === '/rest/v1/property_projects' && request.method === 'PATCH' && profile.system_role === 'admin_officer') {
    return response.end(JSON.stringify({ id:url.searchParams.get('id')?.replace(/^eq\./,'') }))
  }
  if (url.pathname === '/auth/v1/user') {
    return response.end(JSON.stringify({ id,email,aud:'authenticated',role:'authenticated',email_confirmed_at:timestamp }))
  }
  if (url.pathname === '/rest/v1/profiles') {
    return response.end(JSON.stringify([{ id,email,status:'active',phone:null,...profile }]))
  }
  if (url.pathname === '/rest/v1/property_transactions') {
    const record = url.searchParams.get('id')
    if (record) {
      const selected = sales.filter(sale => record === 'eq.' + sale.id)
      return response.end(JSON.stringify(profile.system_role === 'finance_officer'
        ? selected.filter(sale => sale.id === sales[0].id) : selected))
    }
    if (profile.system_role === 'finance_officer' && url.searchParams.get('select')?.includes('customer_id')) {
      const financeSales = [
        { ...sales[0], approved_amount:85000000 },
      ].filter(sale => !url.searchParams.has('stage') || url.searchParams.get('stage') === 'eq.' + sale.stage)
      response.setHeader('content-range',financeSales.length ? '0-' + (financeSales.length - 1) + '/' + financeSales.length : '*/0')
      return response.end(JSON.stringify(financeSales))
    }
    response.setHeader('content-range','0-1/2')
    return response.end(JSON.stringify(sales))
  }
  if (url.pathname === '/rest/v1/rpc/erp_operational_metrics') {
    return response.end(JSON.stringify({ new_prospects:2,active_sales:4,pending_concessions:1,issued_offers:1 }))
  }
  if (url.pathname === '/rest/v1/rpc/erp_workspace_counts') return response.end('{"offer_letter":1,"concession":1}')
  if (url.pathname === '/rest/v1/rpc/erp_workspace_notifications' && profile.system_role === 'admin_officer') {
    return response.end(JSON.stringify([{ id:'fixture-prospect-alert',title:'New prospect registered',
      body:sales[0].reference_number,link:'/transactions/' + sales[0].id,is_read:false,created_at:timestamp }]))
  }
  if (url.pathname === '/rest/v1/notifications' && profile.system_role === 'admin_officer' && url.searchParams.get('is_read') === 'eq.false') {
    return response.end(JSON.stringify([{ id:'fixture-unread-memo',title:'New internal memo',
      body:'A colleague sent you a memo.',link:'/dashboard/memos?thread=00000000-0000-4000-8000-000000000118',
      is_read:false,created_at:'2026-12-05T12:00:00Z' }]))
  }
  if (url.pathname === '/rest/v1/rpc/erp_link_customer') return response.end('null')
  if (url.pathname === '/rest/v1/rpc/erp_client_allocation_map_transactions' && profile.system_role === 'customer') {
    const { transaction_ids } = JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString())
    return response.end(JSON.stringify(transaction_ids.includes(sales[0].id) ? [{ transaction_id:sales[0].id }] : []))
  }
  if (url.pathname === '/rest/v1/rpc/erp_client_folder' && profile.system_role === 'admin_officer') {
    const { client_number } = JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString())
    return response.end(JSON.stringify(client_number === 'H7-00000000001' ? {
      clientId:client_number, clientName:'Tobi Lawal',
      transactions:sales.map((sale,index) => ({
        id:sale.id, reference:sale.reference_number, stage:sale.stage,
        project:sale.property_projects.name, company:index ? 'step_1' : 'hall_7',
      })),
    } : null))
  }
  return response.end('[]')
}).listen(Number(process.env.ERP_E2E_FIXTURE_PORT ?? '43138'),'127.0.0.1')

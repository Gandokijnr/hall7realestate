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
}
const timestamp = '2026-12-06T12:00:00Z'
const sales = [
  { id:'00000000-0000-4000-8000-000000000111',reference_number:'TRX-2026-01',stage:'offer_letter',final_price:85000000,
    standard_price:100000000,payment_status:'pending',created_at:timestamp,property_projects:{ name:'Oak Court',location:'Ibadan' } },
  { id:'00000000-0000-4000-8000-000000000112',reference_number:'TRX-2026-02',stage:'concession',final_price:null,
    standard_price:120000000,payment_status:'pending',created_at:timestamp,property_projects:{ name:'Step 1',location:'Ibadan' } },
]
const mapId = '00000000-0000-4000-8000-000000000180'
const mapPath = sales[0].id + '/allocation.pdf'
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
        ? [{ id:mapId,file_path:mapPath }] : []))
    }
    if (url.pathname === '/storage/v1/object/allocation-maps/' + mapPath) {
      return response.writeHead(200,{ 'content-type':'application/pdf' }).end(mapBytes)
    }
  }
  let id
  try {
    id = JSON.parse(Buffer.from(request.headers.authorization.split('.')[1],'base64url').toString()).sub
  } catch {}
  const profile = users[id]
  if (!profile) return response.writeHead(401).end('{}')
  if (url.pathname === '/rest/v1/rpc/erp_register_portal_prospect' && profile.system_role === 'ia') {
    const { payload } = JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString())
    return response.end(JSON.stringify({
      transaction:{ id:sales[0].id },
      portal:{ email:payload.email, fullName:payload.fullName, phone:payload.phone, status:'invite' },
    }))
  }
  if (url.pathname === '/rest/v1/rpc/erp_has_permission') return response.end(JSON.stringify(profile.system_role === 'admin_officer'))
  if (url.pathname === '/rest/v1/property_projects' && request.method === 'PATCH' && profile.system_role === 'admin_officer') {
    return response.end(JSON.stringify({ id:url.searchParams.get('id')?.replace(/^eq\./,'') }))
  }
  const email = profile.first_name.toLowerCase() + '@example.test'
  if (url.pathname === '/auth/v1/user') {
    return response.end(JSON.stringify({ id,email,aud:'authenticated',role:'authenticated',email_confirmed_at:timestamp }))
  }
  if (url.pathname === '/rest/v1/profiles') {
    return response.end(JSON.stringify([{ id,email,status:'active',phone:null,...profile }]))
  }
  if (url.pathname === '/rest/v1/property_transactions') {
    const record = url.searchParams.get('id')
    if (record) return response.end(JSON.stringify(sales.filter(sale => record === 'eq.' + sale.id)))
    if (profile.system_role === 'finance_officer' && url.searchParams.get('select')?.includes('customers(full_name)')) {
      const financeSales = [
        { ...sales[0], customers:{ full_name:'Tobi Lawal' }, approved_amount:85000000 },
        { ...sales[1], stage:'prospect', customers:{ full_name:'Amaka Obi' }, approved_amount:null },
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

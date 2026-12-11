import { z } from 'zod'
import { hasFinanceClientAccess, paymentEvidenceRoles } from '../../../utils/sales-access'

export default defineEventHandler(async (event) => {
  const { sale, ctx } = await requireSale(event)
  const input = z.object({
    kind: z.enum(['investment','payment','application','passport','signed_application','signed_offer','allocation_map']),
    recordId: z.uuid(),
  }).safeParse(getQuery(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid document request' })
  const { kind, recordId } = input.data
  const financeFullAccess = await hasFinanceClientAccess(event, ctx, sale.customer_id)
  if (kind !== 'payment' && ctx.role === 'finance_officer' && !financeFullAccess) {
    throw createError({ statusCode: 403, statusMessage: 'Request full client access from Administration to view this document' })
  }
  const admin = adminClient(event)
  let path: string | null | undefined
  let bucket: string
  if (kind === 'allocation_map') {
    const map = await requireCurrentAllocationMap(event,sale.id,recordId)
    path = map.file_path
    bucket = 'allocation-maps'
  } else if (kind === 'investment') {
    let files = admin.from('investment_documents').select('file_path').eq('id', recordId).eq('transaction_id', sale.id)
    if (ctx.role !== 'legal_officer') files = files.eq('status','issued')
    const { data } = await files.maybeSingle()
    path = data?.file_path
    bucket = 'investment-documents'
  } else if (kind === 'signed_offer') {
    if (!['customer','ia','admin_officer','finance_officer','legal_officer'].includes(ctx.role)) {
      throw createError({ statusCode:403,statusMessage:'Document access denied' })
    }
    const { data } = await admin.from('offer_letters').select('signed_offer_path').eq('id',recordId)
      .eq('transaction_id',sale.id).eq('status','customer_accepted').maybeSingle()
    path = data?.signed_offer_path
    bucket = 'signed-offer-letters'
  } else if (kind === 'payment') {
    if (!paymentEvidenceRoles.includes(ctx.role)) {
      throw createError({ statusCode: 403, statusMessage: 'Document access denied' })
    }
    const { data } = await admin.from('payments').select('evidence_path').eq('id', recordId)
      .eq('transaction_id', sale.id).maybeSingle()
    path = data?.evidence_path
    bucket = 'payment-evidence'
  } else {
    if (!['customer','ia','admin_officer','legal_officer'].includes(ctx.role) && !(ctx.role === 'finance_officer' && financeFullAccess)) {
      throw createError({ statusCode: 403, statusMessage: 'Document access denied' })
    }
    const { data } = await admin.from('application_forms').select('supporting_path,passport_path').eq('id', recordId)
      .eq('transaction_id', sale.id).maybeSingle()
    path = kind === 'passport' ? data?.passport_path : data?.supporting_path
    bucket = 'application-documents'
  }
  if (!path) throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  if (kind === 'signed_offer' || kind === 'signed_application') {
    const { data, error } = await admin.storage.from(bucket).download(path)
    if (error || !data) throw createError({ statusCode: 502, statusMessage: 'Document storage is unavailable' })
    await audit(event,'document_previewed','transaction_document',recordId,ctx,null,{ transactionId:sale.id,kind })
    const extension = path.split('.').pop()?.toLowerCase()
    const contentType = extension === 'pdf' ? 'application/pdf'
      : extension === 'png' ? 'image/png'
        : extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
          : extension === 'webp' ? 'image/webp' : 'application/octet-stream'
    setHeader(event,'Content-Type',contentType)
    setHeader(event,'Content-Disposition','inline')
    setHeader(event,'Cache-Control','private, no-store')
    return Buffer.from(await data.arrayBuffer())
  }
  const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, 60, { download: kind !== 'payment' })
  if (error) throw createError({ statusCode: 502, statusMessage: 'Document storage is unavailable' })
  await audit(event,'document_link_issued','transaction_document',recordId,ctx,null,{ transactionId:sale.id,kind })
  if (kind === 'payment') setHeader(event,'Cache-Control','private, no-store')
  return { url: data.signedUrl }
})

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { companyName } from '~~/shared/branding'
import { z } from 'zod'

const inputSchema = z.object({ kind: z.enum(['application','offer','agreement','receipt']), recordId: z.uuid() })

export default defineEventHandler(async (event) => {
  const { sale, ctx } = await requireSale(event)
  const input = inputSchema.safeParse(getQuery(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid document request' })
  const { kind, recordId } = input.data
  const admin = adminClient(event)
  let lines: [string, unknown][] = []
  if (kind === 'offer') {
    const { data } = await admin.from('offer_letters')
      .select('offer_reference,version,customer_name,customer_address,project_name,interested_unit,area_sqm,agreed_price,payment_arrangement,terms,issued_at,property_location,property_type,unit_count,payment_account')
      .eq('id',recordId).eq('transaction_id',sale.id).not('issued_at','is',null).maybeSingle()
    if (data) lines = [
      ['Offer reference',data.offer_reference], ['Version',data.version], ['Issued',data.issued_at],
      ['Customer',data.customer_name], ['Address',data.customer_address], ['Project',data.project_name],
      ['Unit',data.interested_unit], ['Property size (sqm)',data.area_sqm], ['Agreed price (NGN)',data.agreed_price], ['Payment arrangement',data.payment_arrangement],
      ['Property location',data.property_location],['Property type',data.property_type],['Number of units',data.unit_count],
      ['Terms and conditions',data.terms],['Bank',data.payment_account?.bank_name],
      ['Account name',data.payment_account?.account_name],['Account number',data.payment_account?.account_number],
    ]
  } else if (kind === 'application') {
    if (!['customer','ia','admin_officer','legal_officer'].includes(ctx.role)) throw createError({ statusCode: 403 })
    const { data } = await admin.from('application_forms')
      .select('full_name,email,phone,address,id_type,id_number,next_of_kin_name,next_of_kin_phone,next_of_kin_relationship,agreed_price,payment_arrangement,signature_name,status')
      .eq('id',recordId).eq('transaction_id',sale.id).neq('status','draft').maybeSingle()
    if (data) lines = [
      ['Customer',data.full_name],['Email',data.email],['Phone',data.phone],['Address',data.address],
      ['Identification type',data.id_type],['Identification number',data.id_number],['Next of kin',data.next_of_kin_name],
      ['Next of kin phone',data.next_of_kin_phone],['Relationship',data.next_of_kin_relationship],
      ['Agreed price (NGN)',data.agreed_price],['Payment arrangement',data.payment_arrangement],['Acknowledged by',data.signature_name],
      ['Status',data.status],
    ]
  } else if (kind === 'agreement') {
    const { data } = await admin.from('sales_agreements').select('id,status,version').eq('id',recordId).eq('transaction_id',sale.id).maybeSingle()
    if (data && (ctx.role !== 'customer' || data.status === 'internally_complete')) {
      const [document, signatures] = await Promise.all([
        admin.from('document_versions').select('snapshot').eq('entity','sales_agreement')
          .eq('entity_id',recordId).eq('version',data.version).maybeSingle(),
        admin.from('document_signatures').select('department,signed_by,created_at,integrity_hash')
          .eq('agreement_id',recordId).eq('agreement_version',data.version),
      ])
      if (document.data?.snapshot) {
        lines = [['Version',data.version],['Status',data.status],...Object.entries(document.data.snapshot)]
        for (const signature of signatures.data ?? []) {
          lines.push([signature.department, [signature.signed_by,signature.created_at,signature.integrity_hash].join(' / ')])
        }
      }
    }
  } else {
    const [{ data },{ data:customer }] = await Promise.all([
      admin.from('payments').select('amount,bank_transfer_reference,verified_at,payment_receipts(receipt_number)')
        .eq('id',recordId).eq('transaction_id',sale.id).eq('status','verified').maybeSingle(),
      admin.from('customers').select('full_name').eq('id',sale.customer_id).maybeSingle(),
    ])
    if (data?.payment_receipts) {
      const receipt = Array.isArray(data.payment_receipts) ? data.payment_receipts[0] : data.payment_receipts
      if (receipt) lines = [['Receipt number',receipt.receipt_number],['Client',customer?.full_name],['Verified amount (NGN)',data.amount],
        ['Transfer reference',data.bank_transfer_reference],['Verified at',data.verified_at]]
    }
  }
  if (!lines.length) throw createError({ statusCode: 404, statusMessage: 'Document not found' })

  const title = { application:'Property application',offer:'Offer letter',agreement:'Sales agreement',receipt:'Payment receipt' }[kind]
  const pdf = await PDFDocument.create()
  pdf.setAuthor(companyName)
  pdf.setTitle(companyName + ' · ' + title + ' · ' + sale.reference_number)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const margin = 48
  const width = 595
  const height = 842
  let page = pdf.addPage([width,height])
  let y = height - margin
  const write = (text: string, size: number, emphasis = false) => {
    if (y < margin) {
      page = pdf.addPage([width,height])
      y = height - margin
    }
    page.drawText(text, { x:margin,y,size,font:emphasis ? bold : font,color:rgb(.12,.18,.15) })
    y -= size + 5
  }
  write(companyName,20,true)
  write(title,15,true)
  write(sale.reference_number,11)
  y -= 14
  for (const [label, value] of lines) {
    if (value == null || value === '') continue
    write(label.replaceAll('_',' '),11,true)
    const text = String(value).normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\x20-\x7e\n]/g,'?')
    for (const paragraph of text.split('\n')) {
      let row = ''
      for (const character of paragraph) {
        if (font.widthOfTextAtSize(row + character, 11) > width - margin * 2) {
          write(row,11)
          row = ''
        }
        row += character
      }
      write(row,11)
    }
    y -= 6
  }
  setHeader(event,'Content-Type','application/pdf')
  setHeader(event,'Content-Disposition','attachment; filename="' + kind + '-' + recordId + '.pdf"')
  return Buffer.from(await pdf.save())
})

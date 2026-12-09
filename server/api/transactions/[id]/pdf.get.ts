import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { companyName } from '~~/shared/branding'
import type { ApplicationKyc } from '~~/shared/application-kyc'
import { renderApplicationLetter } from '../../../utils/application-letter'
import { renderPaymentReceipt } from '../../../utils/payment-receipt'
import { readWithOptionalColumns } from '../../../utils/read-with-optional-columns'
import { filterAgreementSnapshotForFinance, hasFinanceClientAccess } from '../../../utils/sales-access'
import type { Database } from '~/types/database.generated'
import { z } from 'zod'

type OfferRow = Database['public']['Tables']['offer_letters']['Row']
type OfferPreview = Omit<OfferRow, 'issuer_name' | 'signer_name' | 'payment_account'>
  & Partial<Pick<OfferRow, 'issuer_name' | 'signer_name'>>
  & { payment_account: { bank_name?: string; account_name?: string; account_number?: string } | null }

const inputSchema = z.object({ kind: z.enum(['application','offer','agreement','receipt','allocation_map']), recordId: z.uuid() })

export default defineEventHandler(async (event) => {
  const { sale, ctx } = await requireSale(event)
  const input = inputSchema.safeParse(getQuery(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Invalid document request' })
  const { kind, recordId } = input.data
  const financeFullAccess = await hasFinanceClientAccess(event, ctx, sale.customer_id)
  const financeRestricted = ctx.role === 'finance_officer' && !financeFullAccess
  if (financeRestricted && !['receipt', 'agreement'].includes(kind)) {
    throw createError({ statusCode: 403, statusMessage: 'Request full client access from Administration to view this document' })
  }
  const admin = adminClient(event)
  if (kind === 'allocation_map') {
    const map = await requireCurrentAllocationMap(event,sale.id,recordId)
    const { data, error } = await admin.storage.from('allocation-maps').download(map.file_path)
    if (error || !data) throw createError({ statusCode:502,statusMessage:'Allocation map storage is unavailable' })
    await audit(event,'allocation_map_previewed','transaction_document',recordId,ctx,null,{ transactionId:sale.id })
    setHeader(event,'Content-Type','application/pdf')
    setHeader(event,'Content-Disposition','inline; filename="allocation-map.pdf"')
    return Buffer.from(await data.arrayBuffer())
  }
  let lines: [string, unknown][] = []
  if (kind === 'offer') {
    const { data, error } = await readWithOptionalColumns('offer_letters',
      'offer_reference,version,customer_name,customer_address,project_name,interested_unit,area_sqm,agreed_price,payment_arrangement,terms,issued_at,property_location,property_type,unit_count,payment_account,status,customer_acknowledged_at,acceptance_method',
      ['issuer_name','signer_name'],
      columns => admin.from('offer_letters').select(columns)
        .eq('id',recordId).eq('transaction_id',sale.id).not('issued_at','is',null).maybeSingle()
        .overrideTypes<OfferPreview, { merge:false }>())
    if (error) {
      console.error('[offer preview] query failed', { code:error.code })
      throw createError({ statusCode:500,statusMessage:'Offer letter could not be loaded' })
    }
    if (!data) throw createError({ statusCode:404,statusMessage:'Offer letter not found' })
    const { data: newerOffer, error: versionError } = await admin.from('offer_letters').select('id')
      .eq('transaction_id',sale.id).gt('version',data.version).not('issued_at','is',null).limit(1).maybeSingle()
    if (versionError) throw createError({ statusCode:500,statusMessage:'Offer version could not be verified' })
    const valid = !newerOffer && data.status !== 'customer_declined'
    const date = (value: string | null) => value
      ? new Date(value).toLocaleDateString('en-NG',{year:'numeric',month:'short',day:'numeric',timeZone:'Africa/Lagos'}) : null
    const company = data.issuer_name || 'Hall 7 Real Estate Company'
    const logo = await useStorage('assets:branding').getItemRaw<Uint8Array>('hall-7-logo.png')
    const pdf = await renderApplicationLetter({
      documentTitle:'OFFER LETTER', company, logo, project:data.project_name, reference:data.offer_reference,
      showWatermark:true, showHeaderLogo:company === 'Hall 7 Real Estate Company',
      status:valid ? 'CURRENT' : 'INVALID',
      opening:[
        'Dear ' + data.customer_name + ',',
        company + ' is pleased to offer you the property described below at the agreed price and on the payment plan shown in this letter.',
      ],
      columns:[
        [
          { title:'Purchaser and offer details',fields:[
            ['Purchaser',data.customer_name],['Address',data.customer_address],['Date of issue',date(data.issued_at)],
            ['Transaction reference',sale.reference_number],['Offer version',data.version],
          ] },
          { title:'Property details',fields:[
            ['Development',data.project_name],['Location',data.property_location],['Property type',data.property_type],
            ['Selected unit',data.interested_unit],['Property size (sqm)',data.area_sqm],['Number of units',data.unit_count],
          ] },
        ],[
          { title:'Price and payment instructions',fields:[
            ['Agreed price (NGN)',Number(data.agreed_price).toLocaleString('en-NG',{ minimumFractionDigits:2,maximumFractionDigits:2 })],
            ['Payment plan',data.payment_arrangement],['Bank',data.payment_account?.bank_name],
            ['Account name',data.payment_account?.account_name],['Account number',data.payment_account?.account_number],
          ] },
          { title:'Purchaser acceptance',fields:[
            ['Signature / name',data.signer_name],['Date signed',data.status === 'customer_accepted' ? date(data.customer_acknowledged_at) : null],
            ['Acceptance method',data.acceptance_method === 'customer_portal' ? 'Signed in client portal'
              : data.acceptance_method === 'signed_copy' ? 'Signed paper copy' : null],
          ] },
        ],
      ],
      closing:[
        data.terms ?? '',
        valid ? 'To accept, sign this offer in your Hall 7 client portal. Then follow the payment instructions for the accepted offer and upload your payment evidence in the portal.'
          : 'This offer is retained for your records.',
      ],
      footer:'Please quote the offer reference when contacting Hall 7 about this transaction.',
    })
    setHeader(event,'Content-Type','application/pdf')
    setHeader(event,'Content-Disposition','inline; filename="offer-' + recordId + '.pdf"')
    setHeader(event,'Cache-Control','private, no-store')
    return Buffer.from(pdf)
  } else if (kind === 'application') {
    if (!['customer','ia','admin_officer','legal_officer'].includes(ctx.role) && !(ctx.role === 'finance_officer' && financeFullAccess)) {
      throw createError({ statusCode: 403 })
    }
    const [application, prospect, project, advisor, payment] = await Promise.all([
      admin.from('application_forms')
        .select('full_name,email,phone,address,id_type,id_number,next_of_kin_name,next_of_kin_phone,next_of_kin_relationship,agreed_price,payment_arrangement,signature_name,status,kyc_details,passport_path')
        .eq('id',recordId).eq('transaction_id',sale.id).maybeSingle(),
      admin.from('prospects').select('property_type,interested_unit,area_sqm,lead_source').eq('id',sale.prospect_id).maybeSingle(),
      admin.from('property_projects').select('name,location,company_code').eq('id',sale.project_id).maybeSingle(),
      admin.from('profiles').select('first_name,last_name').eq('id',sale.advisor_id).maybeSingle(),
      admin.from('payments').select('payment_receipts(receipt_number)').eq('transaction_id',sale.id).eq('status','verified')
        .order('verified_at',{ ascending:false }).limit(1).maybeSingle(),
    ])
    if ([application,prospect,project,advisor,payment].some(result => result.error)) {
      throw createError({ statusCode:500,statusMessage:'Application preview could not be prepared' })
    }
    const data = application.data
    if (!data || !project.data) throw createError({ statusCode:404,statusMessage:'Application or project not found' })
    const kyc = (data.kyc_details ?? {}) as ApplicationKyc
    const photoFormat = /\.(jpg|png|webp)$/i.exec(data.passport_path ?? '')?.[1]?.toLowerCase()
    const photoFile = data.passport_path && photoFormat
      ? await admin.storage.from('application-documents').download(data.passport_path) : undefined
    const photoBytes = photoFile?.data ? Buffer.from(await photoFile.data.arrayBuffer()) : undefined
    const photo = photoBytes && (photoFormat === 'jpg' || photoFormat === 'png' || photoFormat === 'webp')
      ? { bytes:photoBytes,format:photoFormat } as const : undefined
    const receipts = payment.data?.payment_receipts
    const receiptNumber = (Array.isArray(receipts) ? receipts[0] : receipts)?.receipt_number
    const subsidiary = project.data?.company_code === 'step_1'
    const company = subsidiary ? 'Step 1 Projects Development Limited' : 'Hall 7 Real Estate Company'
    const logo = await useStorage('assets:branding').getItemRaw<Uint8Array>('hall-7-logo.png')
    const pdf = await renderApplicationLetter({
      company, project:project.data.name, reference:sale.reference_number,
      status:data.status, photo, logo, showHeaderLogo:!subsidiary,
      columns:[
        [
          { title:'Client details',fields:[
            ['Full name',data.full_name],['Name for legal documents',null],['Date of birth',kyc.dateOfBirth],
            ['Gender',null],['Nationality',kyc.nationality],['Residential address',data.address],
            ['City, state and LGA',[kyc.city,kyc.state,kyc.lga].filter(Boolean).join(', ')],
            ['Telephone and email',[data.phone,data.email].filter(Boolean).join(' / ')],
            ['Identification',[data.id_type,data.id_number].filter(Boolean).join(' / ')],
          ] },
          { title:'Next of kin',fields:[
            ['Full name',data.next_of_kin_name],['Relationship',data.next_of_kin_relationship],
            ['Residential address',null],['Telephone',data.next_of_kin_phone],
          ] },
          { title:'Employment details',fields:[
            ['Occupation and employer',[kyc.occupation,kyc.employer].filter(Boolean).join(' / ')],
            ['Employer address',null],['Employer telephone',null],
          ] },
        ],[
          { title:'Property details',fields:[
            ['Development',project.data.name],
            ['Location',project.data.location],
            ['Selected property type',prospect.data?.property_type],
            ['Interested unit',prospect.data?.interested_unit],
            ['Number of units',null],
            ['Property size (sqm)',prospect.data?.area_sqm],
          ] },
          { title:'Payment details',fields:[
            ['Agreed price (NGN)',Number(data.agreed_price).toLocaleString('en-NG',{ minimumFractionDigits:2,maximumFractionDigits:2 })],
            ['Payment plan',data.payment_arrangement],['Payment method',null],
            ['How the client heard about the project',ctx.role === 'customer' ? null : prospect.data?.lead_source],
          ] },
          { title:'Acknowledgements',fields:[
            ['Purchaser acknowledgement',data.signature_name],['Purchaser date',null],
            ['Investment Advisor',[advisor.data?.first_name,advisor.data?.last_name].filter(Boolean).join(' ')],
            ['Advisor signature and date',null],
          ] },
          { title:'Office use only',fields:[
            ['Transaction reference',sale.reference_number],['Agent number',null],['Receipt number',receiptNumber],
          ] },
        ],
      ],
    })
    await audit(event,'application_pdf_accessed','transaction_document',recordId,ctx,null,{ transactionId:sale.id })
    setHeader(event,'Content-Type','application/pdf')
    setHeader(event,'Content-Disposition','attachment; filename="application-' + recordId + '.pdf"')
    return Buffer.from(pdf)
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
        const snapshot = financeRestricted
          ? filterAgreementSnapshotForFinance(document.data.snapshot as Record<string, unknown>) ?? {}
          : document.data.snapshot
        lines = [['Version',data.version],['Status',data.status],...Object.entries(snapshot)]
        for (const signature of signatures.data ?? []) {
          lines.push([signature.department, [signature.signed_by,signature.created_at,signature.integrity_hash].join(' / ')])
        }
      }
    }
  } else {
    const [payment, offer] = await Promise.all([
      admin.from('payments').select('verified_at,payment_receipts(receipt_number,amount,issued_by)')
        .eq('id',recordId).eq('transaction_id',sale.id).eq('status','verified').maybeSingle(),
      readWithOptionalColumns('offer_letters',
        'offer_reference,customer_name,customer_address,project_name,property_type,property_location,interested_unit,area_sqm,agreed_price,payment_account',
        ['issuer_name'], columns => admin.from('offer_letters').select(columns)
          .eq('transaction_id',sale.id).eq('status','customer_accepted').order('version',{ ascending:false }).limit(1).maybeSingle()
          .overrideTypes<OfferPreview, { merge:false }>()),
    ])
    if (payment.error || offer.error) {
      throw createError({ statusCode:500,statusMessage:'Payment receipt could not be loaded' })
    }
    const verifiedAt = payment.data?.verified_at
    const entries = payment.data?.payment_receipts
    const receipt = Array.isArray(entries) ? entries[0] : entries
    const letter = offer.data
    if (!receipt || !verifiedAt || !letter) throw createError({ statusCode:404,statusMessage:'Verified receipt and accepted offer required' })
    const [verified, issuer] = await Promise.all([
      admin.from('payments').select('amount').eq('transaction_id',sale.id).eq('status','verified').lte('verified_at',verifiedAt),
      admin.from('profiles').select('first_name,last_name').eq('id',receipt.issued_by).maybeSingle(),
    ])
    if (verified.error || issuer.error) throw createError({ statusCode:500,statusMessage:'Payment receipt details could not be loaded' })
    const paidKobo = verified.data.reduce((total, item) => total + Math.round(Number(item.amount) * 100),0)
    const company = letter.issuer_name || companyName
    const logo = await useStorage('assets:branding').getItemRaw<Uint8Array>('hall-7-logo.png')
    const pdf = await renderPaymentReceipt({
      reference:letter.offer_reference, number:receipt.receipt_number, company, logo,
      date:new Date(verifiedAt).toLocaleDateString('en-NG',{ day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Lagos' }),
      customer:letter.customer_name, address:letter.customer_address,
      amount:Number(receipt.amount), outstanding:Math.max(0,Math.round(Number(letter.agreed_price) * 100) - paidKobo) / 100,
      property:[letter.interested_unit,letter.property_type,letter.area_sqm ? `${letter.area_sqm} sqm` : null,letter.project_name,letter.property_location].filter(Boolean).join(', '),
      bank:letter.payment_account?.bank_name,
      officer:issuer.data ? [issuer.data.first_name,issuer.data.last_name].filter(Boolean).join(' ') : undefined,
    })
    setHeader(event,'Content-Type','application/pdf')
    setHeader(event,'Content-Disposition','inline; filename="payment-receipt-' + recordId + '.pdf"')
    setHeader(event,'Cache-Control','private, no-store')
    return Buffer.from(pdf)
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

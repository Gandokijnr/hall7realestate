import type { Database } from '~/types/database.generated'

type ApplicationRow = Database['public']['Tables']['application_forms']['Row']
type OfferRow = Database['public']['Tables']['offer_letters']['Row']

async function readWithOptionalColumns<T extends { error: { code:string; message:string } | null }>(
  table: string, fields: string, optional: string[], read: (columns: string) => PromiseLike<T>,
) {
  let remaining = optional
  while (true) {
    const result = await read([fields, ...remaining].join(','))
    const error = result.error
    if (!error || !['42703','PGRST204'].includes(error.code)) return result
    const missing = remaining.find(column => error.message.includes(column))
    if (!missing) return result
    console.warn('[transaction details] optional column unavailable', { table,column:missing,code:error.code })
    remaining = remaining.filter(column => column !== missing)
  }
}

export default defineEventHandler(async (event) => {
  const { ctx, sale, client } = await requireSale(event)
  const customer = ctx.role === 'customer'
  const applicationAccess = ['customer','ia','admin_officer','legal_officer'].includes(ctx.role)
  const admin = adminClient(event)
  const agreementVisible = !customer || sale.agreement_status === 'internally_complete'
  let investments = admin.from('investment_documents').select('id,title,issued_at,status').eq('transaction_id', sale.id)
  if (customer) investments = investments.eq('status','issued')
  const results = await Promise.all([
    admin.from('prospects').select('interested_unit,area_sqm,property_type,payment_arrangement,lead_source,proposed_amount')
      .eq('id', sale.prospect_id).maybeSingle(),
    admin.from('customers').select('full_name,email,phone').eq('id', sale.customer_id).maybeSingle(),
    admin.from('profiles').select('first_name,last_name,email,phone').eq('id', sale.advisor_id).maybeSingle(),
    admin.from('concession_requests').select(customer ? 'id,status,approved_amount,counteroffer_amount,counteroffer_token,counteroffer_reply,counteroffer_message' :
      'id,status,approved_amount,proposed_amount,counteroffer_amount,counteroffer_token,counteroffer_reply,counteroffer_message,reason,hod_remarks,discount_amount,discount_percent')
      .eq('transaction_id', sale.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle(),
    readWithOptionalColumns('application_forms',
      'id,status,full_name,email,phone,address,id_type,id_number,next_of_kin_name,next_of_kin_phone,next_of_kin_relationship,payment_arrangement,signature_name,declaration_accepted,supporting_path,passport_path,customer_correction',
      ['kyc_details','advisor_signed_copy'],
      columns => admin.from('application_forms').select(columns).eq('transaction_id', sale.id).maybeSingle()
        .overrideTypes<Partial<ApplicationRow>, { merge:false }>()),
    readWithOptionalColumns('offer_letters',
      'id,offer_reference,version,customer_name,customer_address,project_name,interested_unit,area_sqm,agreed_price,payment_arrangement,terms,status,issued_at,acceptance_method,signed_offer_path,property_type,property_location,unit_count,payment_account',
      ['signer_name'],
      columns => admin.from('offer_letters').select(columns)
        .eq('transaction_id', sale.id).order('version',{ ascending:false })
        .overrideTypes<Partial<OfferRow>[], { merge:false }>()),
    admin.from('payments').select('id,amount,payment_type,status,bank_transfer_reference,created_at,verified_at,verification_remarks,evidence_path,payment_receipts(id,receipt_number)')
      .eq('transaction_id', sale.id).order('created_at', { ascending: false }),
    agreementVisible ? admin.from('sales_agreements').select('id,status,version,admin_signed_at,finance_signed_at,admin_comments,finance_comments')
      .eq('transaction_id', sale.id).maybeSingle() : null,
    investments,
    customer ? null : client.from('transaction_stage_history').select('id,from_stage,to_stage,performed_by_role,created_at')
      .eq('transaction_id', sale.id).order('created_at', { ascending: false }),
    client.from('client_files').select('id,opened_at,client_accounts(account_number)').eq('transaction_id',sale.id).maybeSingle(),
    admin.from('property_allocation_maps').select('id,plot,street,version').eq('transaction_id',sale.id)
      .order('version',{ ascending:false }).limit(1).maybeSingle(),
  ])
  if (results.some(result => result?.error)) {
    const queries = ['prospect','customer','advisor','concession','application','offer','payments','agreement','investments','stage history','client file','allocation map']
    const failures = results.flatMap((result,index) => result?.error ? [{ query:queries[index],code:result.error.code }] : [])
    console.error('[transaction details] query failed',failures)
    throw createError({ statusCode: 500, statusMessage: 'Transaction details could not be loaded' })
  }
  const [prospect, identity, advisor, concession, application, offer, payments, agreement, documents, history, clientFile, allocationMap] = results
  const applicationData = application.data
  const concessionData = concession.data as Record<string,unknown> | null
  const offerData = offer.data?.[0]
  const agreementData = agreement?.data
  const concessionId = typeof concessionData?.id === 'string' ? concessionData.id : undefined
  const [snapshot, activity, negotiations] = await Promise.all([
    agreementData ? admin.from('document_versions').select('snapshot').eq('entity', 'sales_agreement')
      .eq('entity_id', agreementData.id).eq('version', agreementData.version).maybeSingle() : null,
    customer ? null : admin.from('audit_logs').select('action,user_role,created_at')
      .eq('entity', 'property_transaction').eq('entity_id', sale.id).order('created_at', { ascending: false }).limit(50),
    !customer && concessionId ? admin.from('concession_negotiations').select('event_type,actor_role,amount,comment,created_ts')
      .eq('concession_id', concessionId).order('created_ts', { ascending: false }).limit(50) : null,
  ])
  if (snapshot?.error || activity?.error || negotiations?.error) {
    throw createError({ statusCode: 500, statusMessage: 'Transaction history could not be loaded' })
  }
  const paymentData = payments.data ?? []
  const verifiedKobo = paymentData.reduce((total, payment) => payment.status === 'verified' ? total + Math.round(Number(payment.amount) * 100) : total, 0)

  return {
    sale, prospect: prospect.data ? { ...prospect.data,
      lead_source:customer ? undefined : prospect.data.lead_source,proposed_amount:customer ? undefined : prospect.data.proposed_amount,
    } : null, identity: identity.data, advisor: advisor.data,
    concession:customer && concessionData && !concessionData.counteroffer_token
      ? { ...concessionData,counteroffer_amount:undefined,counteroffer_message:undefined }
      : concessionData,
    offer: offerData ? {
      ...offerData,signed_offer_path:undefined,hasSignedCopy:!!offerData.signed_offer_path,
    } : null,
    offerHistory: (offer.data ?? []).filter(letter => letter.issued_at).map(letter => ({
      id:letter.id, reference:letter.offer_reference, version:letter.version,
      validity:letter.id === offerData?.id && letter.status !== 'customer_declined' ? 'CURRENT' : 'INVALID',
    })),
    application: applicationData ? {
      id: applicationData.id, status: applicationData.status, full_name: applicationData.full_name,
      advisor_signed_copy: applicationData.advisor_signed_copy,
      customer_correction: applicationData.customer_correction,
      ...(applicationAccess ? {
        email: applicationData.email, phone: applicationData.phone, address: applicationData.address,
        id_type: applicationData.id_type, id_number: applicationData.id_number,
        next_of_kin_name: applicationData.next_of_kin_name, next_of_kin_phone: applicationData.next_of_kin_phone,
        next_of_kin_relationship: applicationData.next_of_kin_relationship, payment_arrangement: applicationData.payment_arrangement,
        kyc_details: applicationData.kyc_details,
        signature_name: applicationData.signature_name, hasFile: !!applicationData.supporting_path, hasPassport: !!applicationData.passport_path,
      } : {}),
    } : null,
    payments: paymentData.map(({ evidence_path, payment_receipts, verification_remarks, ...payment }) => ({
      ...payment, hasFile: !!evidence_path,
      rejectionReason: payment.status === 'rejected' ? verification_remarks : undefined,
      receipt: (Array.isArray(payment_receipts) ? payment_receipts[0] : payment_receipts)?.receipt_number ?? null,
    })),
    agreement: agreementData ? { ...agreementData, snapshot: snapshot?.data?.snapshot,
      admin_comments: customer ? undefined : agreementData.admin_comments,
      finance_comments: customer ? undefined : agreementData.finance_comments,
    } : null,
    documents: documents.data, history: history?.data ?? [],clientFile:clientFile.data,allocationMap:allocationMap.data,
    activity: [
      ...(activity?.data ?? []),
      ...(negotiations?.data ?? []).map(entry => ({
        action: entry.event_type, user_role: entry.actor_role, created_at: entry.created_ts,
        comment: entry.comment, amount: entry.amount,
      })),
    ].sort((first, second) => second.created_at.localeCompare(first.created_at)).slice(0, 50),
    verified: verifiedKobo / 100,
    balance: sale.final_price === null ? null : Math.max(0, Math.round(Number(sale.final_price) * 100) - verifiedKobo) / 100,
  }
})


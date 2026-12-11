import type { Database } from '~/types/database.generated'
import { readWithOptionalColumns } from '../../../utils/read-with-optional-columns'
import {
  filterAgreementSnapshotForFinance,
  financeActivityActions,
  getFinanceClientAccess,
  paymentEvidenceRoles,
} from '../../../utils/sales-access'

type ApplicationRow = Database['public']['Tables']['application_forms']['Row']
type OfferRow = Database['public']['Tables']['offer_letters']['Row']

export default defineEventHandler(async (event) => {
  const { ctx, sale, client } = await requireSale(event)
  const customer = ctx.role === 'customer'
  const admin = adminClient(event)
  const financeAccess = ctx.role === 'finance_officer'
    ? await getFinanceClientAccess(event, sale.customer_id, ctx.userId)
    : undefined
  const financeRestricted = ctx.role === 'finance_officer' && !financeAccess?.hasFullAccess
  const applicationAccess = ['customer','ia','admin_officer','legal_officer'].includes(ctx.role)
    || (ctx.role === 'finance_officer' && !!financeAccess?.hasFullAccess)
  const agreementVisible = !customer || sale.agreement_status === 'internally_complete'
  let investments = admin.from('investment_documents').select('id,title,issued_at,status').eq('transaction_id', sale.id)
  if (customer) investments = investments.eq('status','issued')
  const empty = Promise.resolve({ data: null, error: null })
  const results = await Promise.all([
    financeRestricted
      ? empty
      : admin.from('prospects').select('interested_unit,area_sqm,property_type,payment_arrangement,lead_source,proposed_amount')
          .eq('id', sale.prospect_id).maybeSingle(),
    admin.from('customers').select(financeRestricted ? 'full_name' : 'full_name,email,phone')
      .eq('id', sale.customer_id).maybeSingle(),
    financeRestricted
      ? empty
      : admin.from('profiles').select('first_name,last_name,email,phone').eq('id', sale.advisor_id).maybeSingle(),
    admin.from('concession_requests').select(
      financeRestricted
        ? 'id,status,approved_amount'
        : customer
          ? 'id,status,approved_amount,counteroffer_amount,counteroffer_token,counteroffer_reply,counteroffer_message'
          : 'id,status,approved_amount,proposed_amount,counteroffer_amount,counteroffer_token,counteroffer_reply,counteroffer_message,reason,hod_remarks,discount_amount,discount_percent',
    )
      .eq('transaction_id', sale.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle(),
    financeRestricted
      ? empty
      : readWithOptionalColumns('application_forms',
          'id,status,full_name,email,phone,address,id_type,id_number,next_of_kin_name,next_of_kin_phone,next_of_kin_relationship,payment_arrangement,signature_name,signature_method,declaration_accepted,supporting_path,passport_path,customer_correction',
          ['kyc_details','advisor_signed_copy','signature_method'],
          columns => admin.from('application_forms').select(columns).eq('transaction_id', sale.id).maybeSingle()
            .overrideTypes<Partial<ApplicationRow>, { merge:false }>()),
    financeRestricted
      ? empty
      : readWithOptionalColumns('offer_letters',
          'id,offer_reference,version,customer_name,customer_address,project_name,interested_unit,area_sqm,agreed_price,payment_arrangement,terms,status,issued_at,acceptance_method,signed_offer_path,property_type,property_location,unit_count,payment_account',
          ['signer_name'],
          columns => admin.from('offer_letters').select(columns)
            .eq('transaction_id', sale.id).order('version',{ ascending:false })
            .overrideTypes<Partial<OfferRow>[], { merge:false }>()),
    admin.from('payments').select('id,amount,payment_type,status,created_at,verified_at,verification_remarks,evidence_path,payment_receipts(id,receipt_number)')
      .eq('transaction_id', sale.id).order('created_at', { ascending: false }),
    agreementVisible ? admin.from('sales_agreements').select('id,status,version,admin_signed_at,finance_signed_at,admin_comments,finance_comments')
      .eq('transaction_id', sale.id).maybeSingle() : null,
    financeRestricted ? empty : investments,
    customer || financeRestricted
      ? null
      : client.from('transaction_stage_history').select('id,from_stage,to_stage,performed_by_role,created_at')
          .eq('transaction_id', sale.id).order('created_at', { ascending: false }),
    financeRestricted ? empty : client.from('client_files').select('id,opened_at').eq('transaction_id',sale.id).maybeSingle(),
    financeRestricted
      ? empty
      : admin.from('property_allocation_maps').select('id,plot,street,version').eq('transaction_id',sale.id)
          .order('version',{ ascending:false }).limit(1).maybeSingle(),
    ctx.role === 'admin_officer'
      ? admin.from('finance_client_access_requests')
          .select('id,status,reason,review_remarks,created_at,reviewed_at,expires_at,requester:profiles!finance_client_access_requests_requested_by_fkey(first_name,last_name)')
          .eq('customer_id', sale.customer_id)
          .order('created_at', { ascending: false })
          .limit(10)
      : null,
  ])
  if (results.some(result => result?.error)) {
    const queries = ['prospect','customer','advisor','concession','application','offer','payments','agreement','investments','stage history','client file','allocation map','finance access']
    const failures = results.flatMap((result,index) => result?.error ? [{ query:queries[index],code:result.error.code }] : [])
    console.error('[transaction details] query failed',failures)
    throw createError({ statusCode: 500, statusMessage: 'Transaction details could not be loaded' })
  }
  const [prospect, identity, advisor, concession, application, offer, payments, agreement, documents, history, clientFile, allocationMap, adminFinanceRequests] = results
  const applicationData = application.data as Partial<ApplicationRow> | null
  const concessionData = concession.data as Record<string,unknown> | null
  const offerList = (offer.data as Partial<OfferRow>[] | null) ?? []
  const offerData = offerList[0]
  const agreementData = agreement?.data
  const concessionId = typeof concessionData?.id === 'string' ? concessionData.id : undefined
  const [snapshot, activity, negotiations] = await Promise.all([
    agreementData ? admin.from('document_versions').select('snapshot').eq('entity', 'sales_agreement')
      .eq('entity_id', agreementData.id).eq('version', agreementData.version).maybeSingle() : null,
    customer ? null : admin.from('audit_logs').select('action,user_role,created_at')
      .eq('entity', 'property_transaction').eq('entity_id', sale.id).order('created_at', { ascending: false }).limit(50),
    !customer && !financeRestricted && concessionId
      ? admin.from('concession_negotiations').select('event_type,actor_role,amount,comment,created_ts')
          .eq('concession_id', concessionId).order('created_ts', { ascending: false }).limit(50)
      : null,
  ])
  if (snapshot?.error || activity?.error || negotiations?.error) {
    throw createError({ statusCode: 500, statusMessage: 'Transaction history could not be loaded' })
  }
  const paymentData = payments.data ?? []
  const verifiedKobo = paymentData.reduce((total, payment) => payment.status === 'verified' ? total + Math.round(Number(payment.amount) * 100) : total, 0)
  const rawSnapshot = snapshot?.data?.snapshot as Record<string, unknown> | null | undefined
  const agreementSnapshot = financeRestricted ? filterAgreementSnapshotForFinance(rawSnapshot) : rawSnapshot
  const filteredActivity = (activity?.data ?? []).filter(entry => !financeRestricted || financeActivityActions.has(entry.action))
  const identityData = identity.data as { full_name: string; email?: string | null; phone?: string | null } | null

  return {
    sale,
    prospect: financeRestricted ? null : (prospect.data ? {
      ...prospect.data,
      lead_source: customer ? undefined : prospect.data.lead_source,
      proposed_amount: customer ? undefined : prospect.data.proposed_amount,
    } : null),
    identity: identityData ? (financeRestricted ? { full_name: identityData.full_name } : identityData) : null,
    advisor: financeRestricted ? null : advisor.data,
    concession: financeRestricted
      ? (concessionData?.approved_amount != null ? { status: concessionData.status, approved_amount: concessionData.approved_amount } : null)
      : (customer && concessionData && !concessionData.counteroffer_token
          ? { ...concessionData, counteroffer_amount: undefined, counteroffer_message: undefined }
          : concessionData),
    offer: !financeRestricted && offerData ? {
      ...offerData, signed_offer_path: undefined, hasSignedCopy: !!offerData.signed_offer_path,
    } : null,
    offerHistory: financeRestricted ? [] : offerList.filter(letter => letter.issued_at).map(letter => ({
      id: letter.id, reference: letter.offer_reference, version: letter.version,
      validity: letter.id === offerData?.id && letter.status !== 'customer_declined' ? 'CURRENT' : 'INVALID',
    })),
    application: !financeRestricted && applicationData ? {
      id: applicationData.id, status: applicationData.status, full_name: applicationData.full_name,
      advisor_signed_copy: applicationData.advisor_signed_copy,
      customer_correction: applicationData.customer_correction,
      ...(applicationAccess ? {
        email: applicationData.email, phone: applicationData.phone, address: applicationData.address,
        id_type: applicationData.id_type, id_number: applicationData.id_number,
        next_of_kin_name: applicationData.next_of_kin_name, next_of_kin_phone: applicationData.next_of_kin_phone,
        next_of_kin_relationship: applicationData.next_of_kin_relationship, payment_arrangement: applicationData.payment_arrangement,
        kyc_details: applicationData.kyc_details,
        signature_name: applicationData.signature_name, signatureMethod: applicationData.signature_method,
        hasFile: !!applicationData.supporting_path, hasSignedCopy: applicationData.signature_method === 'signed_copy' && !!applicationData.supporting_path,
        hasPassport: !!applicationData.passport_path,
      } : {}),
    } : null,
    payments: paymentData.map(({ evidence_path, payment_receipts, verification_remarks, ...payment }) => ({
      ...payment, hasFile: !!evidence_path && paymentEvidenceRoles.includes(ctx.role),
      rejectionReason: payment.status === 'rejected' ? verification_remarks : undefined,
      receipt: (Array.isArray(payment_receipts) ? payment_receipts[0] : payment_receipts)?.receipt_number ?? null,
    })),
    agreement: agreementData ? {
      ...agreementData,
      snapshot: agreementSnapshot,
      admin_comments: customer ? undefined : agreementData.admin_comments,
      finance_comments: customer ? undefined : agreementData.finance_comments,
    } : null,
    documents: financeRestricted ? [] : (documents.data ?? []),
    history: financeRestricted ? [] : (history?.data ?? []),
    clientFile: !financeRestricted && clientFile.data ? {
      ...clientFile.data,
      reference: offerList.find(letter => letter.status === 'customer_accepted')?.offer_reference ?? null,
    } : null,
    allocationMap: financeRestricted ? null : allocationMap.data,
    activity: [
      ...filteredActivity,
      ...(negotiations?.data ?? []).map(entry => ({
        action: entry.event_type, user_role: entry.actor_role, created_at: entry.created_ts,
        comment: entry.comment, amount: entry.amount,
      })),
    ].sort((first, second) => second.created_at.localeCompare(first.created_at)).slice(0, 50),
    verified: verifiedKobo / 100,
    balance: sale.final_price === null ? null : Math.max(0, Math.round(Number(sale.final_price) * 100) - verifiedKobo) / 100,
    ...(financeAccess ? { financeAccess } : {}),
    ...(ctx.role === 'admin_officer' ? {
      financeAccessRequests: ((adminFinanceRequests?.data ?? []) as {
        id: string; status: string; reason: string; review_remarks: string | null
        created_at: string; reviewed_at: string | null; expires_at: string | null
        requester: { first_name: string; last_name: string } | { first_name: string; last_name: string }[] | null
      }[]).map(item => {
        const requester = Array.isArray(item.requester) ? item.requester[0] : item.requester
        return {
          id: item.id,
          status: item.status,
          reason: item.reason,
          reviewRemarks: item.review_remarks,
          createdAt: item.created_at,
          reviewedAt: item.reviewed_at,
          expiresAt: item.expires_at,
          requesterName: requester ? `${requester.first_name} ${requester.last_name}`.trim() : 'Finance Officer',
        }
      }),
    } : {}),
  }
})


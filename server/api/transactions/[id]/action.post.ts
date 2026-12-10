import { z } from 'zod'
import { positiveNaira } from '../../../utils/naira-schema'

const text = (limit: number) => z.string().trim().min(1).max(limit)
const action = z.object({
  command: z.enum(['accept_standard','record_standard_acceptance','record_approved_price_acceptance',
    'application_open','application_save_draft','application_submit','kyc_record','application_review','application_return',
    'offer_issue','offer_reissue','offer_accept','offer_decline','payment_submit','payment_verify','payment_reject','client_file_open','agreement_submit',
    'agreement_admin_sign','agreement_admin_return','agreement_finance_sign','agreement_finance_return',
    'investment_prepare','investment_ready','investment_issue','investment_correction','handover_record','transfer_record','allocation_map_record']),
  recordId: z.uuid().optional(), version: z.number().int().positive().optional(), comment: z.string().max(2000).optional(),
  path: z.string().max(220).optional(), passportPath: z.string().max(220).optional(), terms: text(4000).optional(), title: text(150).optional(),
  amount: positiveNaira.optional(),
  clientEmail: z.email().max(254).optional(),
  signerName: text(150).optional(),
  reference: text(120).optional(), paymentType: z.enum(['full','installment']).optional(),
  kyc: z.strictObject({
    dateOfBirth:z.union([z.iso.date(),z.literal('')]).optional(),
    nationality:z.string().trim().max(150).optional(), occupation:z.string().trim().max(150).optional(),
    employer:z.string().trim().max(150).optional(), city:z.string().trim().max(150).optional(),
    state:z.string().trim().max(150).optional(), lga:z.string().trim().max(150).optional(),
  }).optional(),
  applicationDraft: z.object({
    address: z.string().trim().max(300), idType: z.string().trim().max(80), idNumber: z.string().trim().max(100),
    kinName: z.string().trim().max(150), kinPhone: z.string().trim().max(30), kinRelationship: z.string().trim().max(100),
    arrangement: z.string().trim().max(300),
  }).optional(),
  application: z.object({
    address: text(300), idType: text(80), idNumber: text(100), kinName: text(150), kinPhone: text(30),
    kinRelationship: text(100), signature: text(150), arrangement: z.string().trim().max(300),
    declaration: z.literal(true),
  }).optional(),
})

export default defineEventHandler(async (event) => {
  const { ctx, sale, client } = await requireSale(event)
  const input = action.safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Check the action and required fields' })
  const { command, applicationDraft, ...payload } = input.data
  if (command === 'payment_submit' && !payload.path) {
    throw createError({ statusCode: 400, statusMessage: 'Upload the transaction receipt to submit payment' })
  }
  if (command === 'offer_accept' && ctx.role !== 'customer') {
    throw createError({ statusCode: 403, statusMessage: 'Only the client can sign their offer letter' })
  }
  if (command === 'application_save_draft' && !applicationDraft) {
    throw createError({ statusCode: 400, statusMessage: 'Application details are required' })
  }
  const saveKyc = command === 'application_save_draft' || (['application_submit','kyc_record'].includes(command) && payload.kyc)
  if (command === 'allocation_map_record' && (!payload.title || !payload.reference || !payload.path)) {
    throw createError({ statusCode:400, statusMessage:'Enter the assigned plot and street and attach an allocation map' })
  }
  const { data, error } = command === 'allocation_map_record'
    ? await client.rpc('erp_record_allocation_map', {
        target:sale.id, plot_label:payload.title!, street_label:payload.reference!, attachment:payload.path!,
      })
    : saveKyc
    ? await client.rpc('erp_save_application_kyc', { target:sale.id, command, payload:{ ...payload, applicationDraft } })
    : await client.rpc('erp_sales_action', { target: sale.id, command, payload })
  if (error) {
    const authorizationDetails: Record<string, string> = {
      'Transaction access denied': 'This signed-in account does not have access to the transaction.',
      'Only the customer can perform this action': 'Sign in with the customer account linked to this transaction.',
      'Only the client can sign their offer letter': 'Sign in with the client account linked to this offer.',
    }
    if (error.code === '42501') {
      console.warn('[transaction action] authorization rejected', { command, reason:error.message })
    }
    const detail = command === 'record_approved_price_acceptance'
      ? 'Check that the price has final approval and record how the client accepted it.'
      : error.code === '42501' ? authorizationDetails[error.message] : error.message
    throw createError({
      statusCode: error.code === '42501' ? 403 : error.code === '22023' ? 400 : 409,
      statusMessage:'Action rejected for this transaction',
      data:['P0001','22023'].includes(error.code) || detail ? { detail } : undefined,
    })
  }
  return { ok: true, ...data }
})

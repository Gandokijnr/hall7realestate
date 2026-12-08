import { z } from 'zod'
import { projectIdSchema } from './project-schema'
import { positiveNaira } from './naira-schema'

export const prospectSchema = z.object({
  fullName: z.string().min(2).max(150),
  phone: z.string().min(7).max(20),
  email: z.string().trim().toLowerCase().email(),
  address: z.string().max(300).optional().nullable(),
  occupation: z.string().max(120).optional().nullable(),
  projectId: projectIdSchema,
  propertyType: z.string().trim().min(1).max(100),
  interestedUnit: z.string().max(200).optional().nullable(),
  areaSqm: z.number().positive().lt(1_000_000_000).optional(),
  paymentArrangement: z.string().max(300).optional().nullable(),
  proposedAmount: positiveNaira.optional().nullable(),
  leadSource: z.string().trim().min(1).max(120),
  priceAccepted: z.boolean().default(false),
  negotiationRequired: z.boolean().default(false),
  remarks: z.string().max(2000).optional().nullable(),
  enquiryId: z.string().uuid().optional().nullable(),
  existingTransactionId: z.uuid().optional(),
})

export type ProspectInput = z.infer<typeof prospectSchema>

import { z } from 'zod'
import { normalizeNaira } from '../../shared/naira'

export const nairaAmount = z.union([z.string(),z.number()]).transform((value,ctx) => {
  const normalized = normalizeNaira(String(value))
  if (normalized === null) {
    ctx.addIssue({ code:'custom',message:'Enter an amount with up to two decimal places' })
    return z.NEVER
  }
  return normalized
})

export const positiveNaira = nairaAmount.refine(value => value !== '0.00','Enter an amount greater than zero')

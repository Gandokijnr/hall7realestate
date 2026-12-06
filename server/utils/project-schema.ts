import { z } from 'zod'
import { nairaAmount } from './naira-schema'

// The catalogue import casts a stable hash to PostgreSQL UUID. These IDs have
// the standard textual shape without necessarily carrying RFC version bits.
export const projectIdSchema = z.guid('Select a valid project')

export const projectDetailsSchema = z.object({
  id:projectIdSchema.optional(),
  name:z.string().trim().min(2).max(150),
  location:z.string().trim().min(2).max(150),
  category:z.string().trim().min(2).max(100),
  description:z.string().max(2000),
  standard_price:nairaAmount,
  status:z.enum(['active','upcoming','closed']),
  property_types:z.array(z.string().max(100)).max(30),
  image_url:z.url({ protocol:/^https$/ }).optional(),
}).refine(project => project.status !== 'active' || project.standard_price !== '0.00',{
  path:['standard_price'],message:'An active project needs a price greater than zero.',
})

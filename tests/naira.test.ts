import { expect, test } from 'vitest'
import { groupNairaDigits,normalizeNaira } from '../shared/naira'
import { positiveNaira } from '../server/utils/naira-schema'
import { projectDetailsSchema } from '../server/utils/project-schema'
import { prospectSchema } from '../server/utils/schemas'

test('groups Naira amounts and keeps exactly two decimal places for stored values', () => {
  expect(groupNairaDigits('100000')).toBe('100,000')
  expect(groupNairaDigits(normalizeNaira('100000')!)).toBe('100,000.00')
  expect(positiveNaira.parse(' ₦ 1,234,567.5 ')).toBe('1234567.50')
  expect(positiveNaira.parse('.01')).toBe('0.01')
  expect(positiveNaira.parse(100000)).toBe('100000.00')
  expect(positiveNaira.parse('99,999,999,999,998.99')).toBe('99999999999998.99')
})

test('rejects invalid grouping, more than two decimal places and amounts outside the accepted range', () => {
  for (const amount of ['100,00','7.999','0.00','-500','99,999,999,999,999.01','100000000000000','8e6',true]) {
    expect(positiveNaira.safeParse(amount).success, 'Invalid amount: ' + String(amount)).toBe(false)
  }
})

test('imported project IDs can be edited and selected for leads', () => {
  const id = '1c072e99-98c9-d3d9-bb20-0a6d81ddf5d7'
  const project = {
    id,name:'The Cape',location:'Apo Saraji',category:'Unspecified',description:'',
    standard_price:'0.00',status:'upcoming',property_types:[],
  }
  expect(projectDetailsSchema.parse(project).standard_price).toBe('0.00')
  expect(projectDetailsSchema.safeParse({ ...project,id:'not-a-project-id' }).success).toBe(false)
  expect(projectDetailsSchema.safeParse({ ...project,status:'active' }).success).toBe(false)
  expect(projectDetailsSchema.parse({ ...project,status:'active',standard_price:'100,000.00' }).standard_price).toBe('100000.00')
  expect(prospectSchema.parse({ projectId:id,fullName:'Client Example',phone:'08000000000',email:'client@example.com',propertyType:'Land',leadSource:'Call' }).projectId).toBe(id)
})

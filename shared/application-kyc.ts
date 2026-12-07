export const applicationKycFields = [
  { key: 'dateOfBirth', label: 'Date of birth', type: 'date' },
  { key: 'nationality', label: 'Nationality', type: 'text' },
  { key: 'occupation', label: 'Occupation or business', type: 'text' },
  { key: 'employer', label: 'Employer or business name', type: 'text' },
  { key: 'city', label: 'City or town of residence', type: 'text' },
  { key: 'state', label: 'State or province of residence', type: 'text' },
  { key: 'lga', label: 'Local Government Area (Nigeria)', type: 'text' },
] as const

export type ApplicationKyc = Partial<Record<typeof applicationKycFields[number]['key'], string>>

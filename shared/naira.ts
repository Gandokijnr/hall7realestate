const maxWhole = '99999999999999'

export function normalizeNaira(value: string): string | null {
  const plain = value.trim().replace(/^₦\s*/, '')
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$|^\.\d{1,2}$/.test(plain)) return null

  const [whole = '', fraction = ''] = plain.replaceAll(',', '').split('.')
  const digits = whole.replace(/^0+(?=\d)/, '') || '0'
  const kobo = fraction.padEnd(2, '0')
  if (digits.length > maxWhole.length || (digits === maxWhole && kobo !== '00')) return null
  return digits + '.' + kobo
}

export function groupNairaDigits(plain: string): string {
  const [whole = '', fraction] = plain.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction === undefined ? grouped : grouped + '.' + fraction
}

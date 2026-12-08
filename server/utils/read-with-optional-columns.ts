export async function readWithOptionalColumns<T extends { error: { code:string; message:string } | null }>(
  table: string, fields: string, optional: string[], read: (columns: string) => PromiseLike<T>,
) {
  let remaining = optional
  while (true) {
    const result = await read([fields, ...remaining].join(','))
    const error = result.error
    if (!error || !['42703','PGRST204'].includes(error.code)) return result
    const missing = remaining.find(column => error.message.includes(column))
    if (!missing) return result
    console.warn('[database] optional column unavailable', { table,column:missing,code:error.code })
    remaining = remaining.filter(column => column !== missing)
  }
}

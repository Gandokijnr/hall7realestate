export function useErpApi() {
  const client = useSupabase()
  return async function request<T>(path: string, options?: {
    method?: 'POST' | 'PUT' | 'PATCH'
    body?: Record<string, unknown> | FormData
    query?: Record<string, unknown>
  }) {
    const { data } = await client.auth.getSession()
    if (!data.session) throw new Error('Your session has expired. Sign in again.')
    return await $fetch<T>(path, {
      ...options,
      headers: { Authorization: 'Bearer ' + data.session.access_token },
    })
  }
}

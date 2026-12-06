import { createBrowserClient, createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr'

export default defineNuxtPlugin(() => {
  const { public: config } = useRuntimeConfig()
  if (!config.supabaseUrl || !config.supabaseAnonKey) return
  if (import.meta.client) {
    return { provide: { supabase: createBrowserClient(config.supabaseUrl, config.supabaseAnonKey) } }
  }
  const event = useRequestEvent()
  if (!event) return
  return {
    provide: {
      supabase: createServerClient(config.supabaseUrl, config.supabaseAnonKey, {
        cookies: {
          getAll: () => parseCookieHeader(event.node.req.headers.cookie ?? '')
            .flatMap(({ name, value }) => value === undefined ? [] : [{ name, value }]),
          setAll: (cookies) => {
            const previous = event.node.res.getHeader('set-cookie')
            const headers = previous == null ? [] : Array.isArray(previous) ? previous : [String(previous)]
            event.node.res.setHeader('set-cookie', [...headers, ...cookies.map(({ name, value, options }) =>
              serializeCookieHeader(name, value, options),
            )])
          },
        },
      }),
    },
  }
})

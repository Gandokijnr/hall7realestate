import { fileURLToPath } from 'node:url'
import { workspaceTitle } from './shared/branding'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  modules: ['@nuxt/ui', '@pinia/nuxt'],
  css: ['~/assets/css/main.css'],
  nitro: { serverAssets:[{ baseName:'branding',dir:fileURLToPath(new URL('./public/branding',import.meta.url)) }] },
  routeRules: {
    '/sw.js': { headers: { 'Cache-Control': 'no-cache' } },
    '/**': {
      headers: {
        // The in-app application preview opens a generated PDF through a blob URL.
        'Content-Security-Policy': "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; frame-src blob:; object-src blob:",
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      },
    },
  },
  runtimeConfig: {
    supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    public: {
      supabaseUrl: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
    },
  },
  app: {
    head: {
      title: workspaceTitle,
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'apple-touch-icon', href: '/branding/app-icon-180.png' },
      ],
      meta: [{ name:'theme-color', content:'#171717' }],
    },
  },
  typescript: { strict: true },
});

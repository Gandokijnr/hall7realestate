import { defineConfig } from '@playwright/test'

const port = process.env.ERP_E2E_PORT ?? '43137'
const baseURL = 'http://127.0.0.1:' + port
const fixturePort = process.env.ERP_E2E_FIXTURE_PORT ?? '43138'
const fixtureURL = 'http://127.0.0.1:' + fixturePort

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL, channel: process.env.ERP_E2E_CHANNEL || 'msedge' },
  webServer: [
    { command:'node tests/e2e/workspace-fixture.mjs',url:fixtureURL + '/health',
      env:{ ERP_E2E_FIXTURE_PORT:fixturePort },reuseExistingServer:false },
    { command:'node .output/server/index.mjs',url:baseURL,reuseExistingServer:false,timeout:30000,
      env:{ HOST:'127.0.0.1',PORT:port,NUXT_PUBLIC_SUPABASE_URL:fixtureURL,NUXT_PUBLIC_SUPABASE_ANON_KEY:'local-testing-key',
        NUXT_SUPABASE_SERVICE_KEY:'local-testing-service-key' } },
  ],
})

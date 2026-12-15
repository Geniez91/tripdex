import { defineConfig } from '@playwright/test'
import { tmpdir } from 'node:os'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'

export default defineConfig({
  testDir: '.',
  testMatch: 'browser.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: './browser-reporter.mjs',
  outputDir: mkdtempSync(join(tmpdir(), 'td2-auth-browser-')),
  use: {
    browserName: 'chromium', trace:'off', screenshot:'off', video:'off', serviceWorkers:'block',
    launchOptions: {env:{PATH:process.env.PATH ?? '/usr/bin:/bin',HOME:'/home/pwuser'}}
  }
})

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    acceptDownloads: true,
    launchOptions: {
      // CI: `playwright install chromium`. Sandbox sem download de navegador: CHROMIUM_PATH aponta para um Chromium existente.
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: [
    {
      // access token de 3 s para exercitar a renovação automática de sessão
      command: 'npm -w backend exec tsx test/e2eServer.ts',
      url: 'http://localhost:3001/api/health', reuseExistingServer: false,
      env: { ACCESS_TTL_SECONDS: '3', AUTH_RATE_LIMIT: '10000', NODE_ENV: 'development' },
    },
    { command: 'npm -w frontend run dev -- --port 5173 --strictPort', url: 'http://localhost:5173', reuseExistingServer: false },
  ],
});

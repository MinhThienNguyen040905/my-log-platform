/** Invoked by the opt-in Spring integration test with an isolated synthetic account. */
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium, devices, expect } = require('@playwright/test');

async function loopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function main() {
  const { MYLOG_BACKEND_URL: backend, MYLOG_E2E_EMAIL: email, MYLOG_E2E_PASSWORD: password, ...env } = process.env;
  if (!backend || new URL(backend).hostname !== '127.0.0.1' || !email?.endsWith('@example.test') || !password) {
    throw new Error('An isolated loopback backend and synthetic test account are required.');
  }
  const port = await loopbackPort();
  const url = `http://localhost:${port}`;
  const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(port)], {
    env: { ...env, MYLOG_BACKEND_URL: backend, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true,
  });
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 40 && server.exitCode === null; i++) {
      try {
        ready = (await fetch(`${url}/auth/login`, { signal: AbortSignal.timeout(1500) })).ok;
      } catch { /* Next.js is still starting or compiling the route. */ }
      if (ready) break;
      await delay(500);
    }
    if (!ready) throw new Error('Local Next.js server was not ready.');
    browser = await chromium.launch();
    for (const device of ['Desktop Chrome', 'Pixel 7']) {
      const context = await browser.newContext(devices[device]);
      const login = await context.request.post(`${url}/api/auth/login`, {
        headers: { Origin: url }, data: { email, password }, timeout: 20000,
      });
      expect(login.status()).toBe(200);
      const page = await context.newPage();
      await page.goto(`${url}/history-calendar`);
      await page.locator('[data-open-entry]', { hasText: 'Synthetic journal test' }).first().click({ timeout: 30000 });
      const panel = page.getByRole('dialog').getByRole('region', { name: 'Gợi ý nhìn lại' });
      await expect(panel.getByRole('list', { name: 'Cảm xúc' })).toHaveText('Vui', { timeout: 15000 });
      await expect(panel).toContainText('Bạn có thể dành một chút thời gian để suy ngẫm');
      console.log(`Live web analysis rendered on ${device}.`);
      await context.close();
    }
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});

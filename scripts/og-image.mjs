#!/usr/bin/env node
// Regenerates public/og-image.png (1200x630) and the PNG app icons from the
// game's own procedural art. Needs Playwright with Chromium:
//   npx playwright install chromium   (once)
//   npm run og
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// require() so a globally installed Playwright (NODE_PATH) works too.
const { chromium } = createRequire(import.meta.url)('playwright');

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root, server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();

async function shot(query, w, h, out) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`http://localhost:5199/og.html?${query}`);
  await page.waitForSelector('body[data-ready="1"]');
  await page.locator('#c').screenshot({ path: root + out, omitBackground: false });
  await page.close();
  console.log('wrote', out);
}

try {
  await shot('kind=og', 1200, 630, 'public/og-image.png');
  for (const s of [512, 192, 180]) await shot(`kind=icon&size=${s}`, s, s, `public/icon-${s}.png`);
} finally {
  await browser.close();
  await server.close();
}

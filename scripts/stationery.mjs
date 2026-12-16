// Render the original title, sky and camera for link unfurling and app icons.
// This local-only page has no store, no catalogue connection and no photo URLs.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'

const server = await createServer({
  mode: 'test',
  cacheDir: 'node_modules/.vite-stationery',
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
await server.listen()
let browser
try {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  const page = await browser.newPage({ viewport: { width: 1200, height: 810 } })
  const base = server.resolvedUrls.local[0]
  await page.route('**/*', (route) =>
    route.request().url().startsWith(base) ? route.continue() : route.abort(),
  )
  await page.goto(base + 'scripts/stationery.html')
  await page.getByRole('heading').waitFor()
  await page.locator('.fair-clouds.painted').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    type: 'jpeg',
    quality: 89,
    clip: { x: 0, y: 0, width: 1200, height: 630 },
    path: 'public/postcard.jpg',
  })
  await page.screenshot({
    type: 'png',
    clip: { x: 0, y: 630, width: 180, height: 180 },
    path: 'public/apple-touch-icon.png',
  })
} finally {
  await browser?.close()
  await server.close()
}

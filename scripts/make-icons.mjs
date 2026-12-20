// Renders the extension icons: node scripts/make-icons.mjs  ->  public/icon/{16,32,48,128}.png
// Mark: a looping arrow (review comes back around) on a violet tile.
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const VIOLET = '#6d4aff';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <rect x="6" y="6" width="116" height="116" rx="28" fill="${VIOLET}"/>
  <path d="M 94 75 A 32 32 0 1 1 86 41" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/>
  <path d="M 103 40 L 98 62 L 78 50 Z" fill="#fff" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>
  <circle cx="64" cy="64" r="9" fill="#fff"/>
</svg>`;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
  await page.screenshot({ path: resolve(import.meta.dirname, `../public/icon/${size}.png`), omitBackground: true });
}
await browser.close();
console.log('icons written');

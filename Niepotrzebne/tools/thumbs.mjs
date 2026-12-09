// Gzowo Land: renders catalog thumbnails through headless Chrome (real GPU) and writes webp + dims.json
import { createRequire } from 'node:module';
import fs from 'fs';
import sharp from 'sharp';
const require = createRequire('/Users/jurek/openclaw/node_modules/');
const { chromium } = require('playwright-core');
const [root, port] = process.argv.slice(2);
const ids = fs.readdirSync(`${root}/assets/models`).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4));
fs.mkdirSync(`${root}/assets/thumbs`, { recursive: true });
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 340, height: 340 } });
page.on('pageerror', e => console.log('pageerror', e.message));
await page.goto(`http://localhost:${port}/Niepotrzebne/tools/thumbs.html`);
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
const dims = {};
for (const id of ids) {
  try {
    const r = await page.evaluate(f => window.renderThumb(f), `/assets/models/${id}.glb`);
    dims[id] = r.size;
    const buf = Buffer.from(r.png.split(',')[1], 'base64');
    await sharp(buf).trim({ threshold: 1 }).resize(220, 220, { fit: 'inside' }).webp({ quality: 86, alphaQuality: 90 }).toFile(`${root}/assets/thumbs/${id}.webp`);
  } catch (e) { console.log('FAIL', id, e.message); }
}
fs.writeFileSync(`${root}/Niepotrzebne/tools/dims.json`, JSON.stringify(dims, null, 1));
console.log('done', Object.keys(dims).length);
await browser.close();

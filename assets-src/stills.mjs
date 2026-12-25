// Stills for browsers without WebGL. Needs the dev server: npx vite --port 5173, then: node assets-src/stills.mjs
import { chromium } from 'playwright';
import sharp from 'sharp';
const OUT = new URL('../public/stills/', import.meta.url).pathname;
const LIST = { silicon: ['manifesto', 0.2], rules: ['manifesto', 0.862], y1: ['y1', 0.2], open: ['y1', 0.4], mine: ['y1', 0.99], line: ['supply', 0.247], back: ['supply', 0.75], desk: ['desk', 0.75] };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [name, [act, p]] of Object.entries(LIST)) {
  const pg = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await pg.goto(`http://localhost:5173/lab.html?act=${act}&p=${p}&tier=high&msaa=4&bake=2048&noflag`);
  await pg.waitForFunction('window.labReady===true', null, { timeout: 280000 });
  await pg.evaluate((q) => window.shoot(q), p);
  await sharp(await pg.screenshot({ type: 'png' })).webp({ quality: 80 }).toFile(`${OUT}${name}.webp`);
  await pg.close();
  console.log(name);
}
await b.close();

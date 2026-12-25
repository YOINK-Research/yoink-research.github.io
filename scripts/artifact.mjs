// After `vite build --mode artifact`: replaces dist/models/*.glb with .glb.json twins (same bytes, base64).
import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
const dir = new URL('../dist/models/', import.meta.url);
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.glb')) continue;
  writeFileSync(new URL(`${f}.json`, dir), JSON.stringify({ type: 'model/gltf-binary', base64: readFileSync(new URL(f, dir)).toString('base64') }));
  unlinkSync(new URL(f, dir));
  console.log(`${f} -> ${f}.json`);
}

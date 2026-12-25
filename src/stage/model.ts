import type { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** Some hosts refuse binary types they do not know. For them the build ships the same bytes as base64 in a .json twin (npm run build:artifact). */
const SUFFIX: string = import.meta.env.VITE_MODEL_SUFFIX ?? '';

/** Bytes that have actually arrived, for the loading line. */
export const received = { bytes: 0 };

async function read(r: Response): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = [];
  let n = 0;
  const body = r.body?.getReader();
  if (!body) return new Uint8Array(await r.arrayBuffer());
  for (;;) {
    const { done, value } = await body.read();
    if (done) break;
    parts.push(value);
    n += value.length;
    received.bytes += value.length;
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export async function loadModel(loader: GLTFLoader, url: string, signal?: AbortSignal): Promise<GLTF> {
  const r = await fetch(url + SUFFIX, { signal });
  if (!r.ok) throw new Error(`${url}${SUFFIX}: ${r.status}`);
  const raw = await read(r);
  if (!SUFFIX) return loader.parseAsync(raw.buffer, '');
  const s = atob((JSON.parse(new TextDecoder().decode(raw)) as { base64: string }).base64);
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return loader.parseAsync(b.buffer, '');
}

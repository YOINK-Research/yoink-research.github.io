/** Bench: renders one act at one progress. Development only. */
import * as THREE from 'three';
import { Stage, type Frame, type TierName } from './stage/Stage';
import { Manifesto } from './stage/acts/Manifesto';
import { Acquisition } from './stage/acts/Acquisition';
import { CardModel } from './stage/card/Card';
import { Y1 } from './stage/acts/Y1';
import { Numbers } from './stage/acts/Numbers';
import { Ledger } from './stage/acts/Ledger';
import { Supply } from './stage/acts/Supply';
import { Desk } from './stage/acts/Desk';
import 'virtual:design.css';
import './style.css';
import type { Act } from './stage/acts/Act';

const q = new URLSearchParams(location.search);
const cv = document.createElement('canvas');
cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block';
document.body.style.cssText = 'margin:0;background:var(--carbon)';
document.body.append(cv);
const stage = new Stage(cv, (q.get('tier') as TierName) ?? 'mid');
stage.adaptive = false;
if (q.has('bake')) stage.tier.bake = +q.get('bake')!;
if (q.has('msaa')) stage.tier.msaa = +q.get('msaa')!;
const w = innerWidth, h = innerHeight;
stage.resize(w, h);
const tex = (u: string) => new THREE.TextureLoader().loadAsync(u);
const acts: Record<string, () => Promise<Act>> = {
  manifesto: async () => { const t = await tex('/tex/our-rules.webp'); t.generateMipmaps = true; t.anisotropy = 8; return new Manifesto(t); },
  y1: async () => { const t = await tex('/tex/our-rules.webp'); const m = new Manifesto(t); await m.load(stage); return new Y1(CardModel.load('/models/y1.glb'), m, tex('/tex/board.webp')); },
  numbers: async () => new Numbers(),
  ledger: async () => new Ledger(fetch('/data/receipt.json').then((r) => r.json()), tex('/tex/paper.webp')),
  supply: async () => new Supply(),
  desk: async () => { const m = CardModel.load('/models/y1.glb'); const a = new Acquisition(m); await a.load(stage); return new Desk(m, a); },
  acquisition: async () => new Acquisition(CardModel.load('/models/y1.glb')),
};
const act = await acts[q.get('act') ?? 'manifesto']();
await act.load(stage);
const frame = (p: number, mx = 0, my = 0, time = 1): Frame => ({ p, time, dt: 0.016, vel: 0, mx, my, w, h, aspect: w / h, portrait: w / h < 0.8 });
(window as any).shoot = (p: number, mx = 0, my = 0, time = 1) => { stage.resetLook(); act.update(frame(p, mx, my, time), stage); if (q.has('noflag')) stage.look.flag.k = 0; act.render(stage); stage.end(time); stage.renderer.getContext().finish(); return true; };
(window as any).act = act; (window as any).stage = stage;
if (q.get('act') === 'acquisition') { const u = act.update.bind(act); act.update = (f, s) => { const a = act as Acquisition; a.state.h = Math.min(1, f.p); a.state.t = f.p > 1 ? f.p - 1 : -1; u(f, s); }; }
(window as any).shoot(+(q.get('p') ?? 0));
(window as any).labReady = true;

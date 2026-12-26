import * as THREE from 'three';

const DISPLAY = '"YR Display"';
const MONO = '"YR Mono"';

export async function fontsReady() {
  await Promise.all([
    document.fonts.load(`1000 80px ${DISPLAY}`, 'YOINK Y1 MINE.'),
    document.fonts.load(`400 20px ${MONO}`, 'ABC 0123'),
  ]);
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function tex(c: HTMLCanvasElement, srgb = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Display type with an explicit width axis. */
function display(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, stretch: number, track = -0.03) {
  g.font = `1000 ${px}px ${DISPLAY}`;
  (g as unknown as { fontStretch: string }).fontStretch = stretch >= 140 ? 'extra-expanded' : stretch >= 115 ? 'expanded' : stretch <= 80 ? 'condensed' : 'normal';
  (g as unknown as { letterSpacing: string }).letterSpacing = `${track * px}px`;
  g.fillText(s, x, y);
}

/** Wordmark: the I has been taken out of line. What marks its place is the only colour. R mask, G colour mask. */
function wordmark(g: CanvasRenderingContext2D, x: number, y: number, px: number) {
  g.font = `1000 ${px}px ${DISPLAY}`;
  (g as unknown as { letterSpacing: string }).letterSpacing = '0px'; // whatever was set before is tracked for its own size
  let cx = x;
  for (const ch of ['Y', 'O', 'I', 'N', 'K']) {
    const w = g.measureText(ch).width;
    if (ch === 'I') {
      g.fillText(ch, cx, y - px * 0.17);
      g.fillStyle = '#ff0';
      g.fillRect(cx + w * 0.12, y - px * 0.085, w * 0.76, px * 0.085);
      g.fillStyle = '#f00';
    } else g.fillText(ch, cx, y);
    cx += w - px * 0.028;
  }
  return cx - x;
}

/** Laser marking on the heatsink plateau. */
export function engravingPlateau() {
  const W = 1480;
  const H = 1048;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#f00';
  g.textBaseline = 'alphabetic';
  display(g, 'Y1', 132, 770, 520, 125, -0.05);
  wordmark(g, 142, 262, 92);
  g.font = `400 30px ${MONO}`;
  (g as unknown as { letterSpacing: string }).letterSpacing = '1px';
  const rows = ['RESEARCH PLATFORM', 'FIRST GENERATION', 'SEOUL'];
  rows.forEach((s, i) => g.fillText(s, 259, 866 + i * 42)); // under the stem of the Y: at the left edge the screw head covers it
  g.fillText('UNIT 01 / 04', 1080, 950);
  g.fillRect(1080, 880, 262, 3);
  return tex(c);
}

/** What the asset sticker was covering. R mask, G colour mask, B adhesive residue. */
export function engravingBack(w: number, h: number) {
  const W = 1240;
  const H = Math.round((W * h) / w);
  const [c, g] = canvas(W, H);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  // residue: a slightly larger, dirtier rectangle with the middle worn off
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 260; i++) {
    const a = Math.sin(i * 12.9898) * 43758.5453;
    const b = Math.sin(i * 78.233) * 12543.123;
    const u = a - Math.floor(a);
    const v = b - Math.floor(b);
    const side = i % 4;
    const x = side < 2 ? 40 + u * (W - 80) : side === 2 ? 30 + v * 60 : W - 90 + v * 60;
    const y = side === 0 ? 24 + v * 50 : side === 1 ? H - 74 + v * 50 : 30 + u * (H - 60);
    g.fillStyle = `rgba(0,0,${60 + (i % 7) * 20},0.35)`;
    g.beginPath();
    g.ellipse(x, y, 10 + u * 46, 5 + v * 14, (u - 0.5) * 0.8, 0, 7);
    g.fill();
  }
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = '#f00';
  g.textBaseline = 'alphabetic';
  const px = 118;
  g.font = `1000 ${px}px ${DISPLAY}`;
  (g as unknown as { letterSpacing: string }).letterSpacing = `${-0.02 * px}px`;
  const tw = g.measureText('MINE').width;
  const sq = px * 0.17;
  const x0 = (W - tw - sq - 4) / 2;
  const base = H * 0.5 + px * 0.36;
  g.fillText('MINE', x0, base);
  g.fillStyle = '#ff0';
  g.fillRect(x0 + tw + 4, base - sq, sq, sq);
  return tex(c);
}

/** The previous owner's asset tag. Their name is blacked out here, not in a file somewhere. */
export function stickerFace(w: number, h: number) {
  const W = 1240;
  const H = Math.round((W * h) / w);
  const [c, g] = canvas(W, H);
  const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  g.fillStyle = '#d8d6d0';
  g.fillRect(0, 0, W, H);
  // paper: fibre, handling, a ring that is probably coffee
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${rnd(i) > 0.5 ? '255,255,250' : '90,88,84'},${0.03 + rnd(i + 0.5) * 0.05})`;
    g.fillRect(rnd(i * 1.7) * W, rnd(i * 2.3) * H, 1 + rnd(i * 3.1) * 7, 1);
  }
  g.strokeStyle = 'rgba(96,92,84,.16)';
  for (let i = 0; i < 5; i++) { g.lineWidth = 2 + i * 1.6; g.beginPath(); g.arc(1010, H + 10, 170 + i * 2, Math.PI * 1.05, Math.PI * 1.9); g.stroke(); }
  g.fillStyle = '#141414';
  g.textBaseline = 'alphabetic';
  g.font = `400 30px ${MONO}`;
  g.fillText('PROPERTY OF', 58, 84);
  g.font = `400 84px ${MONO}`;
  g.fillText('0001', 58, H - 188);
  g.font = `400 30px ${MONO}`;
  g.fillText('ASSET NO.', 58, H - 288);
  g.font = `400 26px ${MONO}`;
  g.fillText('DO NOT REMOVE', 58, H - 58);
  g.strokeStyle = '#141414';
  g.lineWidth = 3;
  g.strokeRect(26, 26, W - 52, H - 52);
  g.beginPath(); g.moveTo(26, H * 0.385); g.lineTo(W - 26, H * 0.385); g.stroke();
  // bars
  let x = 520;
  for (let i = 0; x < W - 70; i++) { const b = 3 + Math.floor(rnd(i * 5.5) * 4) * 4; if (i % 2 === 0) g.fillRect(x, H * 0.46, b, H * 0.32); x += b; }
  g.font = `400 26px ${MONO}`;
  g.fillText('0001', 520, H - 58);
  // marker over the name
  g.fillStyle = '#0c0c0c';
  for (let i = 0; i < 9; i++) { g.save(); g.translate(56, 104 + i * 11); g.rotate(-0.006 + rnd(i) * 0.012); g.fillRect(-rnd(i + 3) * 10, 0, 760 + rnd(i + 9) * 46, 13); g.restore(); }
  // scuffs through the print
  g.strokeStyle = 'rgba(214,212,206,.9)';
  for (let i = 0; i < 46; i++) { g.lineWidth = 0.8 + rnd(i) * 1.8; const sx = rnd(i * 9.1) * W; const sy = rnd(i * 4.7) * H; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + (rnd(i * 2.2) - 0.3) * 190, sy + (rnd(i * 6.4) - 0.5) * 46); g.stroke(); }
  g.fillStyle = 'rgba(60,58,54,.10)';
  g.fillRect(0, 0, W, 16); g.fillRect(0, H - 16, W, 16); g.fillRect(0, 0, 16, H); g.fillRect(W - 16, 0, 16, H);
  return tex(c, true);
}

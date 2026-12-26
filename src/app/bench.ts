import type { Show } from './show';

/**
 * Open the page with #fps for a live readout, or #bench to play the film once and get frame times for every act.
 * Loaded only on request; nothing of it is in the normal bundle.
 */
export function bench(show: Show, auto: boolean) {
  const out = document.createElement('pre');
  out.id = 'bench';
  out.style.cssText = 'position:fixed;left:0;bottom:0;z-index:40;margin:0;padding:10px 14px;background:var(--carbon);color:var(--white);font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre';
  document.body.append(out);
  const st = show.stage;
  const per = new Map<string, number[]>();
  const recent: number[] = [];
  const pct = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0;
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  let last = performance.now();
  let shown = 0;
  let playing = false;
  let done = false;
  const line = () => `${st.tier.name} ${st.pixelWidth}x${st.pixelHeight} msaa ${st.tier.msaa} scale ${st.scale.toFixed(2)}`;

  const table = () => {
    const rows = [...per].map(([k, a]) => `${k.padEnd(11)}${(1000 / mean(a)).toFixed(0).padStart(5)} fps   mean ${mean(a).toFixed(1).padStart(5)} ms   p95 ${pct(a, 0.95).toFixed(1).padStart(5)}   worst ${Math.max(...a).toFixed(0).padStart(4)}   ${a.length} frames`);
    return `${line()}\n${rows.join('\n')}`;
  };

  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const dt = now - last;
    last = now;
    recent.push(dt);
    if (recent.length > 120) recent.shift();
    if (playing) { const id = document.documentElement.dataset.act ?? '-'; (per.get(id) ?? per.set(id, []).get(id)!).push(dt); }
    if (now - shown > 500) {
      shown = now;
      out.textContent = done ? `DONE\n${table()}` : `${(1000 / mean(recent)).toFixed(0)} fps  p95 ${pct(recent, 0.95).toFixed(1)} ms  ${line()}  ${document.documentElement.dataset.act ?? document.documentElement.dataset.phase}`;
    }
  };
  requestAnimationFrame(tick);

  if (!auto) return;
  const start = setInterval(() => {
    if (document.documentElement.dataset.phase !== 'idle' || !show.ready) return;
    clearInterval(start);
    show.skip();
    setTimeout(() => { playing = true; show.play(60, () => { playing = false; done = true; }); }, 800);
  }, 250);
}

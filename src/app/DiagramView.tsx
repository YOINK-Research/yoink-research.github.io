import type { Diagram } from './data';

/** Block diagram on a 12-column grid. Dashed means: not run on hardware. */
export function DiagramView({ d, title }: { d: Diagram; title: string }) {
  const U = 30;
  const by = Object.fromEntries(d.nodes.map((n) => [n[0], n]));
  const H = Math.max(...d.nodes.map((n) => n[2] + n[4]));
  return (
    <figure className="dg">
      <svg viewBox={`-1 -1 ${12 * U + 2} ${H * U + 2}`} role="img" aria-label={`${title}. ${d.caption}`}>
        {d.edges.map(([a, b, dash], i) => {
          const A = by[a];
          const B = by[b];
          const ax = A[1] + A[3] / 2, ay = A[2] + A[4] / 2, bx = B[1] + B[3] / 2, by_ = B[2] + B[4] / 2;
          let p: number[][];
          if (Math.abs(ay - by_) < 0.1) { const s = Math.sign(bx - ax); p = [[ax + (s * A[3]) / 2, ay], [bx - (s * B[3]) / 2, by_]]; }
          else {
            const s = Math.sign(by_ - ay);
            // leave and arrive inside the overlap when there is one, otherwise dog-leg halfway
            const lo = Math.max(A[1], B[1]) + 0.4, hi = Math.min(A[1] + A[3], B[1] + B[3]) - 0.4;
            const y0 = ay + (s * A[4]) / 2, y1 = by_ - (s * B[4]) / 2;
            if (hi > lo) { const x = (lo + hi) / 2; p = [[x, y0], [x, y1]]; } else { const m = (y0 + y1) / 2; p = [[ax, y0], [ax, m], [bx, m], [bx, y1]]; }
          }
          const e = p[p.length - 1], q = p[p.length - 2];
          const an = Math.atan2(e[1] - q[1], e[0] - q[0]);
          const tip = (t: number) => `${(e[0] * U - Math.cos(an + t) * 7).toFixed(1)},${(e[1] * U - Math.sin(an + t) * 7).toFixed(1)}`;
          return (
            <g key={i} className={dash ? 'dash' : ''}>
              <polyline points={p.map((v) => `${v[0] * U},${v[1] * U}`).join(' ')} />
              <polyline className="tip" points={`${tip(0.42)} ${e[0] * U},${e[1] * U} ${tip(-0.42)}`} />
            </g>
          );
        })}
        {d.nodes.map(([id, x, y, w, h, t, s, dash]) => (
          <g key={id} className={dash ? 'dash' : ''}>
            <rect x={x * U} y={y * U} width={w * U} height={h * U} />
            <text x={x * U + 9} y={y * U + (s ? 25 : 35)}>{t}</text>
            {s && <text className="sub" x={x * U + 9} y={y * U + 44}>{s}</text>}
          </g>
        ))}
      </svg>
      <figcaption>{d.caption}</figcaption>
    </figure>
  );
}

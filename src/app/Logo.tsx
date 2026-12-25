import { WORDS } from '../stage/words';

/** The I has been taken out of line. The blue is what it left behind. */
export function Logo({ full = true }: { full?: boolean }) {
  const a = WORDS.lg1;
  const b = WORDS.lg2;
  const gap = 0.62;
  const i = a.g[2];
  const W = full ? a.x1 + gap + b.x1 : a.x1;
  return (
    <svg className="logo" viewBox={`0 -1.24 ${W} 1.26`} role="img" aria-label={full ? 'YOINK RESEARCH' : 'YOINK'}>
      <g transform="scale(1 -1)">
        {a.g.map((g, k) => <path key={k} d={g.d} transform={k === 2 ? 'translate(0 .22)' : undefined} />)}
        <rect className="left" x={i.x0} y={0} width={i.x1 - i.x0} height={0.13} />
        {full && <g transform={`translate(${a.x1 + gap} 0)`}>{b.g.map((g, k) => <path key={k} d={g.d} />)}</g>}
      </g>
    </svg>
  );
}

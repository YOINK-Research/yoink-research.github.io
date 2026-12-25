import type { CSSProperties } from 'react';
import { WORDS } from '../stage/words';

/** A word as outlines, cap height to cap height. Same drawing the stage uses, so page and film never disagree. */
export function Word({ id, className = '', style, pad = 0 }: { id: string; className?: string; style?: CSSProperties; pad?: number }) {
  const w = WORDS[id];
  const W = w.x1 - w.x0;
  return (
    <svg className={`word ${className}`} style={style} viewBox={`${w.x0 - pad} ${-1 - pad} ${W + pad * 2} ${1 + pad * 2}`} aria-hidden="true" focusable="false">
      <g transform="scale(1 -1)">{w.g.map((g, i) => <path key={i} d={g.d} />)}</g>
    </svg>
  );
}
